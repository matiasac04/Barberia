const router = require("express").Router();

// Pool de conexiones a SQL Server + tipos (sql.Int, sql.Date, sql.VarChar…)
// que se usan en cada .input() para que los parámetros viajen tipados.
const { sql, getPool } = require("../conexion");
// jwtMiddleware = token obligatorio; requireAdmin = token + rol 'admin'.
const { jwtMiddleware, requireAdmin } = require("../autenticacion");
// Validadores compartidos de fecha e id: cortan el request ANTES de tocar la
// base (una fecha basura haría reventar la query y devolver 500).
const { errorFecha, errorId, errorTelefono, errorTexto } = require("../validaciones");
// Mailing de confirmación (se dispara solo después de reservar) y helpers
// de formato (fecha legible para el asunto del mail).
const { enviarMail, htmlConfirmacionTurno, formatearFecha } = require("../mailer");

const MS_24H = 24 * 60 * 60 * 1000;

// OJO: offset fijo de Argentina (UTC-3, sin DST); Vercel corre en UTC.
const UTC_OFFSET_ARS = -3 * 60 * 60 * 1000;
const fechaArIso = (desplazamientoDias = 0) =>
  new Date(Date.now() + desplazamientoDias * 86400000 + UTC_OFFSET_ARS).toISOString().slice(0, 10);

// OJO: fecha ISO + hora AR → instante real; el DATE crudo corre un día.
const inicioDeTurno = (fechaIso, horaInicio) => {
  const f = new Date(`${String(fechaIso ?? '').trim()}T00:00:00Z`);
  if (Number.isNaN(f.getTime())) return null;
  const hora = normalizarHora(horaInicio);
  if (!hora) return null;
  const [h, m] = hora.split(":").map(Number);
  const inicio = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate(), h, m, 0, 0) - UTC_OFFSET_ARS);
  return Number.isNaN(inicio.getTime()) ? null : inicio;
};

// ¿Al turno le quedan menos de 24 h? Si la fecha/hora viniera corrupta no
// bloqueamos nada (que el resto de las validaciones hablen).
const tieneMenosDe24h = (fechaIso, horaInicio) => {
  const inicio = inicioDeTurno(fechaIso, horaInicio);
  if (!inicio) return false;
  return inicio.getTime() - Date.now() < MS_24H;
};

const horarioYaPaso = (fechaIso, horaInicio) => {
  const inicio = inicioDeTurno(fechaIso, horaInicio);
  if (!inicio) return false;
  return inicio.getTime() <= Date.now();
};

const normalizarHora = (valor) => {
  if (typeof valor !== 'string') return '';
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(valor.trim());
  if (!m) return '';
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
};

// SLOTS_POR_DIA: cada turno dura 30 minutos (el paso entre horarios).
const SLOTS_POR_DIA = 30;
// OJO: mismos 12 horarios de semilla.js; respaldo si no hay HorarioLaboral.
const SLOTS_FALLBACK = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '15:00', '15:30', '16:00', '16:30', '17:00'];

// aMinutos('09:30') -> 570 (minutos desde las 00:00).
// Hora inválida -> NaN (nunca 0: un 'abc:00' no es medianoche).
const aMinutos = (hora) => {
  const normalizada = normalizarHora(hora);
  if (!normalizada) return NaN;
  const [h, m] = normalizada.split(':').map(Number);
  return h * 60 + m;
};
// desdeMinutos(570) -> '09:30'. Siempre con 2 dígitos.
const desdeMinutos = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

const calcularHoraFin = (horaInicio, duracionMinutos) => {
  const duracion = Number(duracionMinutos);
  const inicio = aMinutos(horaInicio);
  if (!Number.isFinite(duracion) || duracion <= 0 || !Number.isFinite(inicio)) return '';
  const fin = inicio + duracion;
  if (fin >= 24 * 60) return '';
  return desdeMinutos(fin);
};

const buscarSolapamiento = async (request, { idProfesional, fecha, horaInicio, horaFin, excluirId }) => {
  const req = request
    .input("idProfesional", sql.Int, idProfesional)
    .input("fecha", sql.Date, fecha)
    .input("horaInicio", sql.VarChar, horaInicio)
    .input("horaFin", sql.VarChar, horaFin);
  let filtroExcluir = "";
  if (excluirId != null) {
    req.input("idExcluir", sql.Int, excluirId);
    filtroExcluir = "AND idTurno <> @idExcluir";
  }
  const r = await req.query(`
    SELECT idTurno
    FROM Turno
    WHERE idProfesional = @idProfesional
      AND fecha = @fecha
      AND (estado IS NULL OR estado <> 'Cancelado')
      ${filtroExcluir}
      AND horaInicio < CONVERT(time(0), @horaFin)
      AND DATEADD(minute, ISNULL(duracionReal, ${SLOTS_POR_DIA}), horaInicio) > CONVERT(time(0), @horaInicio)
  `);
  return r.recordset.length > 0;
};

const slotsAtendiblesDelDia = async (db, idProfesional, diaSemana) => {
  const rows = await db.request()
    .input("idProfesional", sql.Int, idProfesional)
    .input("diaSemana", sql.Int, diaSemana)
    .query(`
      SELECT CONVERT(varchar(5), horaEntrada, 108) AS horaEntrada,
             CONVERT(varchar(5), horaSalida, 108) AS horaSalida
      FROM HorarioLaboral
      WHERE idProfesional = @idProfesional AND diaSemana = @diaSemana
        AND horaEntrada IS NOT NULL AND horaSalida IS NOT NULL
    `);
  if (rows.recordset.length === 0) return SLOTS_FALLBACK;
  const slots = new Set();
  for (const r of rows.recordset) {
    const desde = aMinutos(r.horaEntrada), hasta = aMinutos(r.horaSalida);
    if (hasta < desde) continue;
    for (let m = desde; m <= hasta; m += SLOTS_POR_DIA) slots.add(desdeMinutos(m));
  }
  return [...slots].sort();
};

// estaBloqueado(db, idProfesional, fecha, hora): ¿el admin marcó ese horario
// (o el día entero, que se guarda con hora = NULL) como no disponible?
const estaBloqueado = async (db, idProfesional, fecha, hora) => {
  const r = await db.request()
    .input("idProfesional", sql.Int, idProfesional)
    .input("fecha", sql.Date, fecha)
    .input("hora", sql.VarChar, hora)
    .query("SELECT idBloqueo FROM BloqueoHorario WHERE idProfesional = @idProfesional AND fecha = @fecha AND (hora IS NULL OR hora = @hora)");
  return r.recordset.length > 0;
};

const avisarReservaPorMail = async (db, { idCliente, idProfesional, idServicio, fecha, hora }) => {
  const r = await new sql.Request(db)
    .input("idCliente", sql.Int, idCliente)
    .input("idProfesional", sql.Int, idProfesional)
    .input("idServicio", sql.Int, idServicio)
    .query(`
      SELECT c.email,
             LTRIM(RTRIM(c.nombre + ' ' + ISNULL(c.apellido, ''))) AS cliente,
             LTRIM(RTRIM(p.nombre + ' ' + ISNULL(p.apellido, ''))) AS profesional,
             s.nombre AS servicio, s.precio, s.duracion_minutos
      FROM Cliente c
      CROSS JOIN Profesional p
      CROSS JOIN Servicio s
      WHERE c.idCliente = @idCliente
        AND p.idProfesional = @idProfesional
        AND s.idServicio = @idServicio
    `);
  if (r.recordset.length === 0) return;
  const { email, cliente, profesional, servicio, precio, duracion_minutos } = r.recordset[0];
  if (!email) return;
  await enviarMail({
    para: email,
    asunto: `Turno reservado: ${formatearFecha(fecha)} a las ${hora} hs`,
    html: htmlConfirmacionTurno({ cliente, servicio, profesional, fecha, hora, precio, duracion: duracion_minutos }),
  });
};

router.get("/turnos/disponibles", jwtMiddleware, async (req, res) => {
  const { fecha, idProfesional } = req.query;
  const errFecha = errorFecha(fecha);
  if (errFecha) return res.status(400).json({ error: errFecha });
  const errId = errorId(idProfesional);
  if (errId) return res.status(400).json({ error: errId });
  try {
    // Obtiene pool de conexiones (reutilizable) para esta request.
    const db = await getPool();
    // OJO: CONVERT(varchar(5), hora, 108): el TIME crudo vuelve como Date de 1970.
    const ocupados = await db.request()
      .input("idProfesional", sql.Int, Number(idProfesional))
      .input("fecha", sql.Date, fecha)
      .query("SELECT CONVERT(varchar(5), horaInicio, 108) AS horaInicio, CONVERT(varchar(5), horaFin, 108) AS horaFin FROM Turno WHERE idProfesional = @idProfesional AND fecha = @fecha AND (estado IS NULL OR estado <> 'Cancelado')");
    // Devuelve tal como lo espera el frontend: fecha, idProfesional y lista de ocupados.
    res.json({ fecha, idProfesional: Number(idProfesional), turnosOcupados: ocupados.recordset });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al consultar disponibilidad." });
  }
});

router.get("/turnos/ocupados", jwtMiddleware, async (req, res) => {
  const { inicio, fin } = req.query;
  // Misma validación que en /turnos/disponibles, por el mismo motivo.
  const errInicio = errorFecha(inicio);
  if (errInicio) return res.status(400).json({ error: `Parámetro "inicio": ${errInicio}` });
  const errFin = errorFecha(fin);
  if (errFin) return res.status(400).json({ error: `Parámetro "fin": ${errFin}` });
  // Un rango al revés traería 0 filas y la app dibujaría el mes entero como
  // libre, que es peor que un error: el cliente elige un horario ya tomado.
  if (inicio > fin) {
    return res.status(400).json({ error: 'El rango de fechas está invertido: "inicio" tiene que ser anterior a "fin".' });
  }
  const dias = (new Date(`${fin}T00:00:00`) - new Date(`${inicio}T00:00:00`)) / 86400000;
  if (dias > 93) {
    return res.status(400).json({ error: "El rango es demasiado grande (máximo 30 días)." });
  }
  if (fin < fechaArIso()) {
    return res.status(400).json({ error: "No se pueden consultar fechas pasadas." });
  }
  if (inicio > fechaArIso(30)) {
    return res.status(400).json({ error: "Solo se pueden consultar fechas hasta 30 días desde hoy." });
  }
  try {
    // Pool para consultar el rango.
    const db = await getPool();
    // Trae idProfesional, fecha ISO (YYYY-MM-DD) y horaInicio 'HH:MM'.
    // Solo NO cancelados: los cancelados NO ocupan horario.
    const ocupados = await db.request()
      .input("inicio", sql.Date, inicio)
      .input("fin", sql.Date, fin)
      .query("SELECT idProfesional, CONVERT(varchar(10), fecha, 23) AS fecha, CONVERT(varchar(5), horaInicio, 108) AS horaInicio, CONVERT(varchar(5), horaFin, 108) AS horaFin, duracionReal FROM Turno WHERE fecha BETWEEN @inicio AND @fin AND (estado IS NULL OR estado <> 'Cancelado')");
    res.json(ocupados.recordset);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al consultar turnos ocupados." });
  }
});

router.get("/turnos", jwtMiddleware, requireAdmin, async (req, res) => {
  try {
    // Pool para armar la agenda completa del admin.
    const db = await getPool();
    const result = await db.request()
      .query(`
        SELECT t.idTurno, t.idCliente, t.idProfesional, t.idServicio, CONVERT(varchar(10), t.fecha, 23) AS fecha, CONVERT(varchar(5), t.horaInicio, 108) AS horaInicio, CONVERT(varchar(5), t.horaFin, 108) AS horaFin, t.duracionReal, t.estado, t.precioTotal,
               c.nombre + ' ' + c.apellido AS nombreCliente, c.email, COALESCE(t.telefono, c.telefono) AS telefono,
               p.nombre + ' ' + p.apellido AS profesional,
               s.nombre AS servicio
        FROM Turno t
        JOIN Cliente c ON t.idCliente = c.idCliente
        JOIN Profesional p ON t.idProfesional = p.idProfesional
        JOIN Servicio s ON t.idServicio = s.idServicio
        ORDER BY t.fecha DESC, t.horaInicio ASC
      `);
    res.json(result.recordset);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener turnos." });
  }
});

router.post("/turnos", jwtMiddleware, async (req, res) => {
  // Extrae campos del body.
  const { idCliente, idProfesional, idServicio, fecha, horaInicio, telefono } = req.body;

  // 1) Campos obligatorios.
  if (!idCliente || !idProfesional || !idServicio || !fecha || !horaInicio) {
    return res.status(400).json({ error: "Cliente, profesional, servicio, fecha y horario son obligatorios." });
  }

  // 1.b) Los tres ids tienen que ser enteros positivos. Sin esto, un
  // "idServicio": "3abc" llegaba a sql.Int como NULL y reventaba la FK (500).
  for (const [campo, valor] of Object.entries({ idCliente, idProfesional, idServicio })) {
    if (errorId(valor)) {
      return res.status(400).json({ error: `El campo ${campo} no es un identificador válido.` });
    }
  }

  // 1.c) Teléfono opcional, pero si viene solo puede tener dígitos.
  const errTelefono = errorTelefono(telefono);
  if (errTelefono) return res.status(400).json({ error: errTelefono });
  const telefonoFinal = telefono == null ? null : String(telefono).trim() || null;

  const hora = normalizarHora(horaInicio);
  if (!hora) {
    return res.status(400).json({ error: "El horario no tiene un formato válido (se espera HH:MM)." });
  }

  // 3) Solo puede reservar para sí mismo (el cliente del token debe coincidir).
  if (Number(req.user.idCliente) !== Number(idCliente)) {
    return res.status(403).json({ error: "No podés reservar un turno a nombre de otro cliente." });
  }

  const errFecha = errorFecha(fecha);
  if (errFecha) {
    return res.status(400).json({ error: errFecha });
  }
  // getUTCDay() sobre 'T00:00:00Z' da el día de la semana de la fecha ISO
  // sin depender de la zona del servidor (en UTC, un Date local se corría un día).
  const diaNum = new Date(`${fecha}T00:00:00Z`).getUTCDay();
  // 5) Domingo (0) y lunes (1) cerrados.
  if (diaNum === 0 || diaNum === 1) {
    return res.status(400).json({ error: "No se pueden pedir turnos los domingos ni los lunes (cerrado)." });
  }
  // 6) Fuera de ventana. Comparamos strings ISO en hora argentina: mismo
  // reloj que usa horarioYaPaso y que /turnos/ocupados.
  if (fecha < fechaArIso() || fecha > fechaArIso(30)) {
    return res.status(400).json({ error: "Solo se pueden pedir turnos desde hoy hasta dentro de un mes." });
  }

  // 7) No reservar horario ya pasado (defensa contra POST manual).
  if (horarioYaPaso(fecha, hora)) {
    return res.status(400).json({ error: "Ese horario ya pasó. Elegí uno más adelante." });
  }

  try {
    // Pool para validar servicio/profesional/horarios.
    const db = await getPool();

    const servicio = await db.request()
      .input("idServicio", sql.Int, idServicio)
      .query("SELECT duracion_minutos, precio FROM Servicio WHERE idServicio = @idServicio");

    if (servicio.recordset.length === 0) {
      return res.status(404).json({ error: "El servicio elegido no existe." });
    }
    const { duracion_minutos, precio } = servicio.recordset[0];

    const horaFin = calcularHoraFin(hora, duracion_minutos);
    if (!horaFin) {
      return res.status(400).json({ error: "La duración del servicio no es válida para ese horario." });
    }

    const profesional = await db.request()
      .input("id", sql.Int, idProfesional)
      .query("SELECT activo FROM Profesional WHERE idProfesional = @id");
    if (profesional.recordset.length === 0) {
      return res.status(404).json({ error: "El profesional elegido no existe." });
    }
    if (profesional.recordset[0].activo !== true) {
      return res.status(400).json({ error: "Ese profesional no está disponible para recibir reservas." });
    }

    // 10) Hora debe estar dentro del horario laboral del profesional ese día.
    // La hora tiene que ser una de las que el profesional atiende ese día.
    const slots = await slotsAtendiblesDelDia(db, idProfesional, diaNum);
    if (!slots.includes(hora)) {
      return res.status(400).json({ error: "Ese horario está fuera del horario de atención del profesional." });
    }
    // OJO: alcanza con que arranque adentro no basta: un servicio de 60' a
    // las 17:00 terminaría a las 18:00, fuera del cierre del local.
    if (!slots.includes(horaFin)) {
      return res.status(400).json({ error: "El servicio termina después del cierre de ese día. Elegí otro horario." });
    }

    // 11) No debe estar bloqueado por admin (puntual o día entero con hora NULL).
    // El admin pudo bloquear ese horario puntual o el día entero (hora NULL).
    if (await estaBloqueado(db, idProfesional, fecha, hora)) {
      return res.status(409).json({ error: "Ese horario está bloqueado. Elegí otro horario disponible." });
    }

    // OJO: SERIALIZABLE + chequear solapamiento adentro evita doble reserva.
    const transaction = new sql.Transaction(db);
    // Inicia transacción con nivel SERIALIZABLE para evitar race conditions.
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      // Vuelve a chequear superposición DENTRO de la transacción (con lock).
      const haySolapamiento = await buscarSolapamiento(new sql.Request(transaction), {
        idProfesional,
        fecha,
        horaInicio: hora,
        horaFin,
      });

      // Si el intervalo [hora, horaFin) se cruza con otro turno NO cancelado
      // del mismo profesional, hay doble reserva → 409.
      if (haySolapamiento) {
        await transaction.rollback();
        return res.status(409).json({ error: "Ese horario se superpone con otro turno reservado. Elegí otro horario disponible." });
      }

      const result = await new sql.Request(transaction)
        .input("idProfesional", sql.Int, idProfesional)
        .input("idCliente", sql.Int, idCliente)
        .input("idServicio", sql.Int, idServicio)
        .input("fecha", sql.Date, fecha)
        .input("horaInicio", sql.VarChar, hora)
        .input("duracion", sql.Int, duracion_minutos)
        .input("precio", sql.Decimal(10, 2), precio)
        .input("telefono", sql.VarChar, telefonoFinal)
        .input("estado", sql.VarChar, 'Confirmado')
        .query(`
          INSERT INTO Turno (idProfesional, idCliente, idServicio, fecha, horaInicio, duracionReal, precioTotal, telefono, estado)
          OUTPUT INSERTED.idTurno
          VALUES (@idProfesional, @idCliente, @idServicio, @fecha, @horaInicio, @duracion, @precio, @telefono, @estado)
        `);

      // Confirma transacción: todo ok.
      await transaction.commit();

      try {
        // OJO: mail ANTES de responder; Vercel puede congelar la función y perderlo.
        await avisarReservaPorMail(db, { idCliente, idProfesional, idServicio, fecha, hora });
        console.log("Mail de confirmación enviado.");
      } catch (e) {
        console.error("No se pudo enviar el mail de confirmación:", e.message);
      }

      res.status(201).json({ mensaje: "Turno reservado.", idTurno: result.recordset[0].idTurno });
    } catch (error) {
      // Si algo falla adentro, revierte la transacción.
      try { await transaction.rollback(); } catch {}
      throw error;
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al reservar turno." });
  }
});

router.patch("/turnos/:id/cancelar", jwtMiddleware, async (req, res) => {
  // El id de la URL se valida antes de pasarlo a sql.Int: "abc" terminaba como
  // NULL y la consulta devolvía "no encontrado" (o un 500) en vez de un 400.
  const errId = errorId(req.params.id);
  if (errId) return res.status(400).json({ error: errId });
  try {
    // Pool para leer turno y actualizar estado.
    const db = await getPool();
    const turno = await db.request()
      // idTurno desde params.
      .input("id", sql.Int, req.params.id)
      .query("SELECT idCliente, CONVERT(varchar(10), fecha, 23) AS fecha, CONVERT(varchar(5), horaInicio, 108) AS horaIso FROM Turno WHERE idTurno = @id");
    // Si no existe → 404.
    if (turno.recordset.length === 0) return res.status(404).json({ error: "Turno no encontrado." });
    const { idCliente, fecha, horaIso } = turno.recordset[0];
    // Autorización: dueño del turno, o admin.
    if (req.user.role !== 'admin' && Number(req.user.idCliente) !== Number(idCliente)) {
      return res.status(403).json({ error: "No tenés permiso para cancelar este turno." });
    }
    // Solo al cliente lo traba la antelación: el admin puede tocar cualquier
    // turno incluso sobre la hora (para corregir errores de agenda).
    if (req.user.role !== 'admin' && tieneMenosDe24h(fecha, horaIso)) {
      return res.status(400).json({ error: "No se puede cancelar con menos de 24 horas de antelación. Contactanos al local." });
    }
    // Setea estado a 'Cancelado' (baja lógica).
    await db.request()
      .input("id", sql.Int, req.params.id)
      .query("UPDATE Turno SET estado = 'Cancelado' WHERE idTurno = @id");
    // Responde ok.
    res.json({ mensaje: "Turno cancelado." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al cancelar turno." });
  }
});

router.patch("/turnos/:id", jwtMiddleware, async (req, res) => {
  // Campos que pueden venir en body.
  const { idProfesional, idServicio, fecha, horaInicio, estado, nombreCliente, telefono } = req.body;
  // Validar el id de la URL ANTES de tocar la base.
  const errIdUrl = errorId(req.params.id);
  if (errIdUrl) return res.status(400).json({ error: errIdUrl });
  // Y los ids que vengan en el body (si vienen).
  if (idProfesional !== undefined && errorId(idProfesional)) {
    return res.status(400).json({ error: "El campo idProfesional no es un identificador válido." });
  }
  if (idServicio !== undefined && errorId(idServicio)) {
    return res.status(400).json({ error: "El campo idServicio no es un identificador válido." });
  }
  let telefonoFinal = telefono;
  if (telefono !== undefined) {
    const errTelefono = errorTelefono(telefono);
    if (errTelefono) return res.status(400).json({ error: errTelefono });
    telefonoFinal = telefono == null ? null : String(telefono).trim() || null;
  }
  let nombreFinal;
  if (nombreCliente !== undefined) {
    const errNombre = errorTexto(nombreCliente, 100, "El nombre del cliente");
    if (errNombre) return res.status(400).json({ error: errNombre });
    nombreFinal = nombreCliente.trim();
  }
  try {
    // Pool y lectura del turno actual (con fechas/horas en texto).
    const db = await getPool();
    const turno = await db.request()
      .input("id", sql.Int, req.params.id)
      .query("SELECT idCliente, idProfesional, idServicio, duracionReal, precioTotal, fecha, CONVERT(varchar(10), fecha, 23) AS fechaIso, CONVERT(varchar(5), horaInicio, 108) AS horaIso FROM Turno WHERE idTurno = @id");
    if (turno.recordset.length === 0) return res.status(404).json({ error: "Turno no encontrado." });
    const turnoActual = turno.recordset[0];
    const idCliente = turnoActual.idCliente;
    // Autorización: dueño o admin.
    if (req.user.role !== 'admin' && Number(req.user.idCliente) !== Number(idCliente)) {
      return res.status(403).json({ error: "No tenés permiso para editar este turno." });
    }
    // Solo admin puede cambiar estado.
    if (estado !== undefined && req.user.role !== 'admin') {
      return res.status(403).json({ error: "Solo el administrador puede cambiar el estado de un turno." });
    }
    // Validar estados permitidos (valores en español que usa la DB/frontend).
    if (estado !== undefined) {
      const estadosValidos = ['Confirmado', 'Completado', 'NoSePresento', 'Cancelado'];
      if (!estadosValidos.includes(estado)) {
        return res.status(400).json({ error: "El estado indicado no es válido." });
      }
    }
    // Regla 24h al REPROGRAMAR: mide sobre turno ACTUAL, no sobre fecha nueva.
    if (req.user.role !== 'admin' && (fecha !== undefined || horaInicio !== undefined) && tieneMenosDe24h(turnoActual.fechaIso, turnoActual.horaIso)) {
      return res.status(400).json({ error: "No se puede reprogramar con menos de 24 horas de antelación. Contactanos al local." });
    }

    // Si viene hora nueva, validar el formato antes de tocar la base (también
    // para el admin: evita guardar un valor que después no matchee nunca).
    if (horaInicio !== undefined && !normalizarHora(horaInicio)) {
      return res.status(400).json({ error: "El horario no tiene un formato válido (se espera HH:MM)." });
    }

    // Si viene fecha nueva, revalidar como en reserva (cerrado/domingo+luna y ventana).
    if (fecha !== undefined) {
      // errorFecha rechaza formatos raros y días inexistentes (ej. 2026-02-31).
      const errFecha = errorFecha(fecha);
      if (errFecha) {
        return res.status(400).json({ error: errFecha });
      }
      const diaNum = new Date(`${fecha}T00:00:00Z`).getUTCDay();
      if (diaNum === 0 || diaNum === 1) {
        return res.status(400).json({ error: "La fecha elegida es domingo o lunes: la barbería está cerrada." });
      }
      if (fecha < fechaArIso() || fecha > fechaArIso(30)) {
        return res.status(400).json({ error: "Solo se pueden reprogramar turnos desde hoy hasta dentro de un mes." });
      }
    }

    let servicioCambio = false;
    let duracionFinal = Number(turnoActual.duracionReal) > 0 ? Number(turnoActual.duracionReal) : SLOTS_POR_DIA;
    let precioFinal = turnoActual.precioTotal;
    if (idServicio !== undefined && Number(idServicio) !== Number(turnoActual.idServicio)) {
      const servicio = await db.request()
        .input("idServicio", sql.Int, idServicio)
        .query("SELECT precio, duracion_minutos FROM Servicio WHERE idServicio = @idServicio");
      if (servicio.recordset.length === 0) {
        return res.status(404).json({ error: "El servicio elegido no existe." });
      }
      duracionFinal = Number(servicio.recordset[0].duracion_minutos);
      precioFinal = servicio.recordset[0].precio;
      servicioCambio = true;
    }

    // Si se reasigna el profesional, tiene que existir (la FK lo frenaría con
    // un 500; mejor un 404 explícito).
    if (idProfesional !== undefined) {
      const profesional = await db.request()
        .input("id", sql.Int, idProfesional)
        .query("SELECT idProfesional, activo FROM Profesional WHERE idProfesional = @id");
      if (profesional.recordset.length === 0) {
        return res.status(404).json({ error: "El profesional elegido no existe." });
      }
      // Igual que en la reserva: un profesional dado de baja no acepta turnos.
      if (profesional.recordset[0].activo !== true && req.user.role !== 'admin') {
        return res.status(400).json({ error: "Ese profesional no está disponible para recibir reservas." });
      }
    }

    // Resolver destino final (profesional/fecha/hora).
    const profFinal = idProfesional != null ? idProfesional : turnoActual.idProfesional;
    // Usar fechaIso para evitar ambigüedad con Date crudo.
    const fechaFinal = fecha !== undefined ? fecha : turnoActual.fechaIso;
    // Normalizar hora si viene nueva.
    const horaFinal = horaInicio !== undefined ? normalizarHora(horaInicio) : turnoActual.horaIso;
    // Intervalo final [horaFinal, horaFinFinal) para el chequeo de superposición.
    const horaFinFinal = calcularHoraFin(horaFinal, duracionFinal);
    if (!horaFinFinal) {
      return res.status(400).json({ error: "La duración del servicio no es válida para ese horario." });
    }

    // Revalidar horarios/bloqueos/horarios pasados solo si cliente mueve fecha/hora/profesional.
    // Si solo cambia teléfono/nombre no revalida (turno ya existe).
    if (req.user.role !== 'admin' && (fecha !== undefined || horaInicio !== undefined || idProfesional !== undefined)) {
      // No permitir mover a horario ya pasado.
      if (horarioYaPaso(fechaFinal, horaFinal)) {
        return res.status(400).json({ error: "Ese horario ya pasó. Elegí uno más adelante." });
      }
      // Debe estar dentro de horario laboral del profesional.
      const diaFinal = new Date(`${fechaFinal}T00:00:00Z`).getUTCDay();
      const slotsFinal = await slotsAtendiblesDelDia(db, profFinal, diaFinal);
      if (!slotsFinal.includes(horaFinal)) {
        return res.status(400).json({ error: "Ese horario está fuera del horario de atención del profesional." });
      }
      // Misma defensa que en la reserva: el servicio no puede pasar el cierre.
      if (!slotsFinal.includes(horaFinFinal)) {
        return res.status(400).json({ error: "El servicio termina después del cierre de ese día. Elegí otro horario." });
      }
      // Debe estar libre de bloqueo admin.
      if (await estaBloqueado(db, profFinal, fechaFinal, horaFinal)) {
        return res.status(409).json({ error: "Ese horario está bloqueado. Elegí otro horario disponible." });
      }
    }

    // Transacción SERIALIZABLE para evitar race condition entre reprogramación/reserva.
    // OJO: la transacción cubre también el UPDATE de Cliente.
    const transaction = new sql.Transaction(db);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      // Chequeo de superposición ADENTRO de transacción (excluye este turno).
      const haySolapamiento = await buscarSolapamiento(new sql.Request(transaction), {
        idProfesional: profFinal,
        fecha: fechaFinal,
        horaInicio: horaFinal,
        horaFin: horaFinFinal,
        excluirId: req.params.id,
      });
      if (haySolapamiento) {
        await transaction.rollback();
        return res.status(409).json({ error: "Ese horario se superpone con otro turno de ese profesional. Elegí otro horario disponible." });
      }

      // Parte 1: UPDATE dinámico de Turno.
      const set = [];
      const reqPatch = new sql.Request(transaction).input("id", sql.Int, req.params.id);
      if (idProfesional !== undefined) { set.push("idProfesional = @idProfesional"); reqPatch.input("idProfesional", sql.Int, idProfesional); }
      if (idServicio !== undefined) {
        set.push("idServicio = @idServicio");
        reqPatch.input("idServicio", sql.Int, idServicio);
      }
      // Al cambiar de servicio se actualiza también la foto de duración y
      // precio (horaFin es columna calculada y se recalcula sola).
      if (servicioCambio) {
        set.push("duracionReal = @duracion", "precioTotal = @precio");
        reqPatch.input("duracion", sql.Int, duracionFinal);
        reqPatch.input("precio", sql.Decimal(10, 2), precioFinal);
      }
      if (fecha !== undefined) { set.push("fecha = @fecha"); reqPatch.input("fecha", sql.Date, fecha); }
      // Guardar hora normalizada 'HH:MM' siempre.
      if (horaInicio !== undefined) { set.push("horaInicio = @horaInicio"); reqPatch.input("horaInicio", sql.VarChar, horaFinal); }
      if (estado !== undefined) {
        // Valores en español tal como están en DB.
        set.push("estado = @estado");
        reqPatch.input("estado", sql.VarChar, estado);
      }
      if (set.length > 0) await reqPatch.query(`UPDATE Turno SET ${set.join(", ")} WHERE idTurno = @id`);

      // Parte 2: si admin editó nombre/telefono, propagar a ficha Cliente.
      if (idCliente != null && (nombreCliente !== undefined || telefono !== undefined)) {
        const cs = [];
        const cReq = new sql.Request(transaction).input("idCliente", sql.Int, idCliente);
        if (nombreFinal !== undefined) {
          // "Nombre Apellido..." -> nombre = primera palabra, apellido = resto.
          const partes = nombreFinal.split(/\s+/);
          cs.push("nombre = @nombre", "apellido = @apellido");
          cReq.input("nombre", sql.VarChar, partes[0] ?? '');
          cReq.input("apellido", sql.VarChar, partes.slice(1).join(' ') || '');
        }
        if (telefono !== undefined) { cs.push("telefono = @telefono"); cReq.input("telefono", sql.VarChar, telefonoFinal); }
        if (cs.length > 0) await cReq.query(`UPDATE Cliente SET ${cs.join(", ")} WHERE idCliente = @idCliente`);
      }

      await transaction.commit();
      res.json({ mensaje: "Turno actualizado." });
    } catch (error) {
      // Rollback seguro (si ya fue abortada la transacción, no tapa el error real).
      try { await transaction.rollback(); } catch {}
      throw error;
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al actualizar el turno." });
  }
});

router.delete("/turnos/:id", jwtMiddleware, async (req, res) => {
  try {
    // Solo admin puede borrar físicamente.
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: "Solo el administrador puede eliminar turnos." });
    }
    // Validar el id de la URL antes de usarlo en el WHERE.
    const errId = errorId(req.params.id);
    if (errId) return res.status(400).json({ error: errId });
    // Pool para borrar.
    const db = await getPool();
    // Borra por idTurno.
    const result = await db.request()
      .input("id", sql.Int, req.params.id)
      .query("DELETE FROM Turno WHERE idTurno = @id");
    // Si no borró nada, no existía.
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Turno no encontrado." });
    res.json({ mensaje: "Turno eliminado." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al eliminar el turno." });
  }
});

module.exports = router;