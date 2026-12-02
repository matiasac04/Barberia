const router = require("express").Router();  // importa el módulo

const { sql, getPool } = require("../conexion");  // importa el módulo
const { jwtMiddleware, requireAdmin } = require("../autenticacion");  // importa el módulo
const { errorFecha, errorId, errorTelefono, errorNombre } = require("../validaciones");  // importa el módulo
const { enviarMail, htmlConfirmacionTurno, formatearFecha } = require("../mailer");  // importa el módulo

const MS_24H = 24 * 60 * 60 * 1000;  // 24 horas en milisegundos

const UTC_OFFSET_ARS = -3 * 60 * 60 * 1000;  // Argentina es UTC-3 fijo (sin horario de verano), en milisegundos
const fechaArIso = (desplazamientoDias = 0) =>  // define fechaArIso
  new Date(Date.now() + desplazamientoDias * 86400000 + UTC_OFFSET_ARS).toISOString().slice(0, 10);  // devuelve la fecha argentina en formato YYYY-MM-DD

const inicioDeTurno = (fechaIso, horaInicio) => {  // define inicioDeTurno
  const f = new Date(`${String(fechaIso ?? '').trim()}T00:00:00Z`);  // arma la fecha en UTC desde el texto
  if (Number.isNaN(f.getTime())) return null;  // si la fecha no es válida
  const hora = normalizarHora(horaInicio);  // normaliza la hora
  if (!hora) return null;  // si la hora no es válida
  const [h, m] = hora.split(":").map(Number);  // separa la hora y los minutos como números
  const inicio = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate(), h, m, 0, 0) - UTC_OFFSET_ARS);  // arma el inicio del turno en hora argentina
  return Number.isNaN(inicio.getTime()) ? null : inicio;  // devuelve el resultado
};

const tieneMenosDe24h = (fechaIso, horaInicio) => {  // define tieneMenosDe24h
  const inicio = inicioDeTurno(fechaIso, horaInicio);  // arma el instante del turno
  if (!inicio) return false;  // si la fecha u hora no es válida
  return inicio.getTime() - Date.now() < MS_24H;  // devuelve el resultado
};

const horarioYaPaso = (fechaIso, horaInicio) => {  // define horarioYaPaso
  const inicio = inicioDeTurno(fechaIso, horaInicio);  // arma el instante del turno
  if (!inicio) return false;  // si la fecha u hora no es válida
  return inicio.getTime() <= Date.now();  // devuelve el resultado
};

const normalizarHora = (valor) => {  // define normalizarHora
  if (typeof valor !== 'string') return '';  // si se cumple la condición
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(valor.trim());  // chequea el formato de hora HH:MM
  if (!m) return '';  // si el formato no coincide
  const h = Number(m[1]);  // convierte la hora a número
  const min = Number(m[2]);  // convierte los minutos a número
  if (h > 23 || min > 59) return '';  // si la hora está fuera de rango
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;  // devuelve el resultado
};

const SLOTS_POR_DIA = 30;  // define SLOTS_POR_DIA
const SLOTS_FALLBACK = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '15:00', '15:30', '16:00', '16:30', '17:00'];  // define SLOTS_FALLBACK

const aMinutos = (hora) => {  // define aMinutos
  const normalizada = normalizarHora(hora);  // normaliza la hora
  if (!normalizada) return NaN;  // si la hora no es válida
  const [h, m] = normalizada.split(':').map(Number);  // separa la hora normalizada en números
  return h * 60 + m;  // devuelve el resultado
};
const desdeMinutos = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;  // define desdeMinutos

const calcularHoraFin = (horaInicio, duracionMinutos) => {  // define calcularHoraFin
  const duracion = Number(duracionMinutos);  // define duracion
  const inicio = aMinutos(horaInicio);  // define inicio
  if (!Number.isFinite(duracion) || duracion <= 0 || !Number.isFinite(inicio)) return '';  // si la duración no es válida
  const fin = inicio + duracion;  // define fin
  if (fin >= 24 * 60) return '';  // si el turno se pasa del día
  return desdeMinutos(fin);  // devuelve el resultado
};

const buscarSolapamiento = async (request, { idProfesional, fecha, horaInicio, horaFin, excluirId }) => {  // define buscarSolapamiento
  const req = request  // define req
    .input("idProfesional", sql.Int, idProfesional)  // pasa el valor como parámetro idProfesional
    .input("fecha", sql.Date, fecha)  // pasa el valor como parámetro fecha
    .input("horaInicio", sql.VarChar, horaInicio)  // pasa el valor como parámetro horaInicio
    .input("horaFin", sql.VarChar, horaFin);  // pasa el valor como parámetro horaFin
  let filtroExcluir = "";  // define filtroExcluir
  if (excluirId != null) {  // si hay un turno a excluir
    req.input("idExcluir", sql.Int, excluirId);  // pasa el valor como parámetro idExcluir
    filtroExcluir = "AND idTurno <> @idExcluir";  // asigna el valor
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
  return r.recordset.length > 0;  // devuelve el resultado
};

const slotsAtendiblesDelDia = async (db, idProfesional, diaSemana) => {  // define slotsAtendiblesDelDia
  const rows = await db.request()  // define rows
    .input("idProfesional", sql.Int, idProfesional)  // pasa el valor como parámetro idProfesional

    .query(`
      SELECT diaSemana, CONVERT(varchar(5), horaEntrada, 108) AS horaEntrada,
             CONVERT(varchar(5), horaSalida, 108) AS horaSalida
      FROM HorarioLaboral
      WHERE idProfesional = @idProfesional AND horaEntrada IS NOT NULL AND horaSalida IS NOT NULL
    `);
  if (rows.recordset.length === 0) return SLOTS_FALLBACK;  // si el profesional no tiene horario semanal configurado
  const rowsDelDia = rows.recordset.filter((r) => Number(r.diaSemana) === Number(diaSemana));  // filtra el día solicitado
  const slots = new Set();  // define slots
  for (const r of rowsDelDia) {  // recorre las franjas del día
    const desde = aMinutos(r.horaEntrada), hasta = aMinutos(r.horaSalida);  // convierte entrada y salida a minutos
    if (hasta < desde) continue;  // si la franja está al revés
    for (let m = desde; m <= hasta; m += SLOTS_POR_DIA) slots.add(desdeMinutos(m));  // agrega los horarios de la franja cada 30 minutos
  }
  return [...slots].sort();  // devuelve el resultado
};

const estaBloqueado = async (db, idProfesional, fecha, hora) => {  // define estaBloqueado
  const r = await db.request()  // define r
    .input("idProfesional", sql.Int, idProfesional)  // pasa el valor como parámetro idProfesional
    .input("fecha", sql.Date, fecha)  // pasa el valor como parámetro fecha
    .input("hora", sql.VarChar, hora)  // pasa el valor como parámetro hora
    .query("SELECT idBloqueo FROM BloqueoHorario WHERE idProfesional = @idProfesional AND fecha = @fecha AND (hora IS NULL OR hora = @hora)");  // ejecuta la consulta que busca los datos
  return r.recordset.length > 0;  // devuelve el resultado
};

const avisarReservaPorMail = async (db, { idCliente, idProfesional, idServicio, fecha, hora }) => {  // define avisarReservaPorMail
  const r = await new sql.Request(db)  // define r
    .input("idCliente", sql.Int, idCliente)  // pasa el valor como parámetro idCliente
    .input("idProfesional", sql.Int, idProfesional)  // pasa el valor como parámetro idProfesional
    .input("idServicio", sql.Int, idServicio)  // pasa el valor como parámetro idServicio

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
  if (r.recordset.length === 0) return;  // si no encontró resultados
  const { email, cliente, profesional, servicio, precio, duracion_minutos } = r.recordset[0];  // saca el primer registro
  if (!email) return;  // si no tiene mail, no manda nada
  await enviarMail({  // espera a que termine la operación indicada
    para: email,
    asunto: `Turno reservado: ${formatearFecha(fecha)} a las ${hora} hs`,
    html: htmlConfirmacionTurno({ cliente, servicio, profesional, fecha, hora, precio, duracion: duracion_minutos }),
  });
};

router.get("/turnos/disponibles", jwtMiddleware, async (req, res) => {  // ruta GET
  const { fecha, idProfesional } = req.query;  // saca los datos de la URL
  const errFecha = errorFecha(fecha);  // valida y guarda el error en errFecha
  if (errFecha) return res.status(400).json({ error: errFecha });  // si hay error de validación, responde 400
  const errId = errorId(idProfesional);  // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId });  // si hay error de validación, responde 400
  try {  // intenta ejecutar
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const ocupados = await db.request()  // define ocupados
      .input("idProfesional", sql.Int, Number(idProfesional))  // pasa el valor como parámetro idProfesional
      .input("fecha", sql.Date, fecha)  // pasa el valor como parámetro fecha
      .query("SELECT CONVERT(varchar(5), horaInicio, 108) AS horaInicio, CONVERT(varchar(5), horaFin, 108) AS horaFin FROM Turno WHERE idProfesional = @idProfesional AND fecha = @fecha AND (estado IS NULL OR estado <> 'Cancelado')");  // ejecuta la consulta que busca los datos
    res.json({ fecha, idProfesional: Number(idProfesional), turnosOcupados: ocupados.recordset });  // responde con JSON
  } catch (error) {  // si hay un error, lo maneja
    console.error(error);  // muestra el error en consola
    res.status(500).json({ error: "Error al consultar disponibilidad." });  // responde devuelve 500 porque falló la operación
  }
});

router.get("/turnos/ocupados", jwtMiddleware, async (req, res) => {  // ruta GET
  const { inicio, fin } = req.query;  // saca los datos de la URL
  const errInicio = errorFecha(inicio);  // valida y guarda el error en errInicio
  if (errInicio) return res.status(400).json({ error: `Parámetro "inicio": ${errInicio}` });  // si hay error de validación, responde 400
  const errFin = errorFecha(fin);  // valida y guarda el error en errFin
  if (errFin) return res.status(400).json({ error: `Parámetro "fin": ${errFin}` });  // si hay error de validación, responde 400
  if (inicio > fin) {  // si el rango está invertido
    return res.status(400).json({ error: 'El rango de fechas está invertido: "inicio" tiene que ser anterior a "fin".' });  // devuelve devuelve 400 con el error de validación
  }
  const dias = (new Date(`${fin}T00:00:00`) - new Date(`${inicio}T00:00:00`)) / 86400000;  // calcula cuántos días dura el rango
  if (dias > 30) {  // si el rango supera 30 días
    return res.status(400).json({ error: "El rango es demasiado grande (máximo 30 días)." });  // devuelve devuelve 400 con el error de validación
  }
  if (fin < fechaArIso()) {  // calcula la fecha de Argentina
    return res.status(400).json({ error: "No se pueden consultar fechas pasadas." });  // devuelve devuelve 400 con el error de validación
  }
  if (inicio > fechaArIso(30)) {  // calcula la fecha de Argentina
    return res.status(400).json({ error: "Solo se pueden consultar fechas hasta 30 días desde hoy." });  // devuelve devuelve 400 con el error de validación
  }
  try {  // intenta ejecutar
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const ocupados = await db.request()  // define ocupados
      .input("inicio", sql.Date, inicio)  // pasa el valor como parámetro inicio
      .input("fin", sql.Date, fin)  // pasa el valor como parámetro fin
      .query("SELECT idProfesional, CONVERT(varchar(10), fecha, 23) AS fecha, CONVERT(varchar(5), horaInicio, 108) AS horaInicio, CONVERT(varchar(5), horaFin, 108) AS horaFin, duracionReal FROM Turno WHERE fecha BETWEEN @inicio AND @fin AND (estado IS NULL OR estado <> 'Cancelado')");  // ejecuta la consulta que busca los datos
    res.json(ocupados.recordset);  // responde con JSON
  } catch (error) {  // si hay un error, lo maneja
    console.error(error);  // muestra el error en consola
    res.status(500).json({ error: "Error al consultar turnos ocupados." });  // responde devuelve 500 porque falló la operación
  }
});

router.get("/turnos", jwtMiddleware, requireAdmin, async (req, res) => {  // ruta GET
  try {  // intenta ejecutar
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const result = await db.request()  // define result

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
    res.json(result.recordset);  // responde con JSON
  } catch (error) {  // si hay un error, lo maneja
    console.error(error);  // muestra el error en consola
    res.status(500).json({ error: "Error al obtener turnos." });  // responde devuelve 500 porque falló la operación
  }
});

router.post("/turnos", jwtMiddleware, async (req, res) => {  // ruta POST
  const { idCliente, idProfesional, idServicio, fecha, horaInicio, telefono } = req.body;  // saca los datos del body

  if (!idCliente || !idProfesional || !idServicio || !fecha || !horaInicio) {  // si se cumple la condición
    return res.status(400).json({ error: "Cliente, profesional, servicio, fecha y horario son obligatorios." });  // devuelve devuelve 400 con el error de validación
  }

  for (const [campo, valor] of Object.entries({ idCliente, idProfesional, idServicio })) {  // recorre cada par
    if (errorId(valor)) {  // valida el dato
      return res.status(400).json({ error: `El campo ${campo} no es un identificador válido.` });  // devuelve devuelve 400 con el error de validación
    }
  }

  const errTelefono = errorTelefono(telefono);  // valida y guarda el error en errTelefono
  if (errTelefono) return res.status(400).json({ error: errTelefono });  // si hay error de validación, responde 400
  const telefonoFinal = telefono == null ? null : String(telefono).trim() || null;  // define telefonoFinal

  const hora = normalizarHora(horaInicio);  // normaliza la hora
  if (!hora) {  // si la hora no es válida
    return res.status(400).json({ error: "El horario no tiene un formato válido (se espera HH:MM)." });  // devuelve devuelve 400 con el error de validación
  }

  if (Number(req.user.idCliente) !== Number(idCliente)) {  // si el turno es de otro cliente
    return res.status(403).json({ error: "No podés reservar un turno a nombre de otro cliente." });  // devuelve devuelve 403 porque no tiene permiso
  }

  const errFecha = errorFecha(fecha);  // valida y guarda el error en errFecha
  if (errFecha) {  // si hay error de validación, responde 400
    return res.status(400).json({ error: errFecha });  // devuelve devuelve 400 con el error de validación
  }
  const diaNum = new Date(`${fecha}T00:00:00Z`).getUTCDay();  // saca el número de día de la semana
  if (diaNum === 0 || diaNum === 1) {  // si es domingo o lunes (cerrado)
    return res.status(400).json({ error: "No se pueden pedir turnos los domingos ni los lunes (cerrado)." });  // devuelve devuelve 400 con el error de validación
  }
  if (fecha < fechaArIso() || fecha > fechaArIso(30)) {  // calcula la fecha de Argentina
    return res.status(400).json({ error: "Solo se pueden pedir turnos desde hoy hasta dentro de un mes." });  // devuelve devuelve 400 con el error de validación
  }

  if (horarioYaPaso(fecha, hora)) {  // si el horario ya pasó
    return res.status(400).json({ error: "Ese horario ya pasó. Elegí uno más adelante." });  // devuelve devuelve 400 con el error de validación
  }

  try {  // intenta ejecutar
    const db = await getPool();  // obtiene el pool de conexiones a la BD

    const servicio = await db.request()  // define servicio
      .input("idServicio", sql.Int, idServicio)  // pasa el valor como parámetro idServicio
      .query("SELECT duracion_minutos, precio FROM Servicio WHERE idServicio = @idServicio");  // ejecuta la consulta que busca los datos

    if (servicio.recordset.length === 0) {  // si no encontró resultados
      return res.status(404).json({ error: "El servicio elegido no existe." });  // devuelve devuelve 404 porque no lo encontró
    }
    const { duracion_minutos, precio } = servicio.recordset[0];  // saca el primer registro

    const horaFin = calcularHoraFin(hora, duracion_minutos);  // calcula la hora de fin
    if (!horaFin) {  // si la hora de fin no es válida
      return res.status(400).json({ error: "La duración del servicio no es válida para ese horario." });  // devuelve devuelve 400 con el error de validación
    }

    const profesional = await db.request()  // define profesional
      .input("id", sql.Int, idProfesional)  // pasa el valor como parámetro id
      .query("SELECT activo FROM Profesional WHERE idProfesional = @id");  // ejecuta la consulta que busca los datos
    if (profesional.recordset.length === 0) {  // si no encontró resultados
      return res.status(404).json({ error: "El profesional elegido no existe." });  // devuelve devuelve 404 porque no lo encontró
    }
    if (profesional.recordset[0].activo !== true) {  // si se cumple la condición
      return res.status(400).json({ error: "Ese profesional no está disponible para recibir reservas." });  // devuelve devuelve 400 con el error de validación
    }

    const slots = await slotsAtendiblesDelDia(db, idProfesional, diaNum);  // busca los horarios disponibles
    if (!slots.includes(hora)) {  // si el horario no está permitido
      return res.status(400).json({ error: "Ese horario está fuera del horario de atención del profesional." });  // devuelve devuelve 400 con el error de validación
    }
    if (!slots.includes(horaFin)) {  // si el horario no está permitido
      return res.status(400).json({ error: "El servicio termina después del cierre de ese día. Elegí otro horario." });  // devuelve devuelve 400 con el error de validación
    }

    if (await estaBloqueado(db, idProfesional, fecha, hora)) {  // revisa si está bloqueado
      return res.status(409).json({ error: "Ese horario está bloqueado. Elegí otro horario disponible." });  // devuelve devuelve 409 por conflicto
    }

    const transaction = new sql.Transaction(db);  // crea una transacción en transaction
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);  // arranca la transacción sin solapamientos
    try {  // intenta ejecutar
      const haySolapamiento = await buscarSolapamiento(new sql.Request(transaction), {  // busca si se pisa con otro turno
        idProfesional,  // usa idProfesional
        fecha,  // usa fecha
        horaInicio: hora,
        horaFin,  // usa horaFin
      });

      if (haySolapamiento) {  // si se pisa con otro turno
        await transaction.rollback();  // deshace los cambios de la transacción
        return res.status(409).json({ error: "Ese horario se superpone con otro turno reservado. Elegí otro horario disponible." });  // devuelve devuelve 409 por conflicto
      }

      const result = await new sql.Request(transaction)  // define result
        .input("idProfesional", sql.Int, idProfesional)  // pasa el valor como parámetro idProfesional
        .input("idCliente", sql.Int, idCliente)  // pasa el valor como parámetro idCliente
        .input("idServicio", sql.Int, idServicio)  // pasa el valor como parámetro idServicio
        .input("fecha", sql.Date, fecha)  // pasa el valor como parámetro fecha
        .input("horaInicio", sql.VarChar, hora)  // pasa el valor como parámetro horaInicio
        .input("duracion", sql.Int, duracion_minutos)  // pasa el valor como parámetro duracion
        .input("precio", sql.Decimal(10, 2), precio)  // pasa el valor como parámetro precio
        .input("telefono", sql.VarChar, telefonoFinal)  // pasa el valor como parámetro telefono
        .input("estado", sql.VarChar, 'Confirmado')  // pasa el valor como parámetro estado

        .query(`
          INSERT INTO Turno (idProfesional, idCliente, idServicio, fecha, horaInicio, duracionReal, precioTotal, telefono, estado)
          OUTPUT INSERTED.idTurno
          VALUES (@idProfesional, @idCliente, @idServicio, @fecha, @horaInicio, @duracion, @precio, @telefono, @estado)
        `);

      await transaction.commit();  // confirma los cambios de la transacción

      try {  // intenta ejecutar
        await avisarReservaPorMail(db, { idCliente, idProfesional, idServicio, fecha, hora });  // espera a que termine la operación indicada
        console.log("Mail de confirmación enviado.");  // confirma por consola que se envió el mail
      } catch (e) {  // si falla el mail, lo maneja acá
        console.error("No se pudo enviar el mail de confirmación:", e.message);  // avisa que no se pudo mandar el mail
      }

      res.status(201).json({ mensaje: "Turno reservado.", idTurno: result.recordset[0].idTurno });  // responde devuelve 201 con el resultado creado
    } catch (error) {  // si hay un error, lo maneja
      try { await transaction.rollback(); } catch {}  // deshace la transacción si puede
      throw error;  // lanza el error para manejarlo en el bloque superior
    }
  } catch (error) {  // si hay un error, lo maneja
    console.error(error);  // muestra el error en consola
    res.status(500).json({ error: "Error al reservar turno." });  // responde devuelve 500 porque falló la operación
  }
});

router.patch("/turnos/:id/cancelar", jwtMiddleware, async (req, res) => {  // ruta PATCH
  const errId = errorId(req.params.id);  // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId });  // si hay error de validación, responde 400
  try {  // intenta ejecutar
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const turno = await db.request()  // define turno
      .input("id", sql.Int, req.params.id)  // pasa el valor como parámetro id
      .query("SELECT idCliente, CONVERT(varchar(10), fecha, 23) AS fecha, CONVERT(varchar(5), horaInicio, 108) AS horaIso FROM Turno WHERE idTurno = @id");  // ejecuta la consulta que busca los datos
    if (turno.recordset.length === 0) return res.status(404).json({ error: "Turno no encontrado." });  // si no encontró el turno, devuelve 404
    const { idCliente, fecha, horaIso } = turno.recordset[0];  // saca el primer registro
    if (req.user.role !== 'admin' && Number(req.user.idCliente) !== Number(idCliente)) {  // si el turno es de otro cliente
      return res.status(403).json({ error: "No tenés permiso para cancelar este turno." });  // devuelve devuelve 403 porque no tiene permiso
    }
    if (req.user.role !== 'admin' && tieneMenosDe24h(fecha, horaIso)) {  // si no es admin
      return res.status(400).json({ error: "No se puede cancelar con menos de 24 horas de antelación. Contactanos al local." });  // devuelve devuelve 400 con el error de validación
    }
    await db.request()  // espera a que termine la operación indicada
      .input("id", sql.Int, req.params.id)  // pasa el valor como parámetro id
      .query("UPDATE Turno SET estado = 'Cancelado' WHERE idTurno = @id");  // ejecuta la consulta que actualiza los datos
    res.json({ mensaje: "Turno cancelado." });  // responde con JSON
  } catch (error) {  // si hay un error, lo maneja
    console.error(error);  // muestra el error en consola
    res.status(500).json({ error: "Error al cancelar turno." });  // responde devuelve 500 porque falló la operación
  }
});

router.patch("/turnos/:id", jwtMiddleware, async (req, res) => {  // ruta PATCH
  const { idProfesional, idServicio, fecha, horaInicio, estado, nombreCliente, telefono } = req.body;  // saca los datos del body
  const errIdUrl = errorId(req.params.id);  // valida y guarda el error en errIdUrl
  if (errIdUrl) return res.status(400).json({ error: errIdUrl });  // si hay error de validación, responde 400
  if (idProfesional !== undefined && errorId(idProfesional)) {  // valida el dato
    return res.status(400).json({ error: "El campo idProfesional no es un identificador válido." });  // devuelve devuelve 400 con el error de validación
  }
  if (idServicio !== undefined && errorId(idServicio)) {  // valida el dato
    return res.status(400).json({ error: "El campo idServicio no es un identificador válido." });  // devuelve devuelve 400 con el error de validación
  }
  let telefonoFinal = telefono;  // define telefonoFinal
  if (telefono !== undefined) {  // si viene un teléfono
    const errTelefono = errorTelefono(telefono);  // valida y guarda el error en errTelefono
    if (errTelefono) return res.status(400).json({ error: errTelefono });  // si hay error de validación, responde 400
    telefonoFinal = telefono == null ? null : String(telefono).trim() || null;  // asigna el valor
  }
  let nombreFinal;  // define nombreFinal
  if (nombreCliente !== undefined) {  // si viene un nombre de cliente
    const errNombre = errorNombre(nombreCliente, 100, "El nombre del cliente");  // valida y guarda el error en errNombre
    if (errNombre) return res.status(400).json({ error: errNombre });  // si hay error de validación, responde 400
    nombreFinal = nombreCliente.trim();  // asigna el valor
  }
  try {  // intenta ejecutar
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const turno = await db.request()  // define turno
      .input("id", sql.Int, req.params.id)  // pasa el valor como parámetro id
      .query("SELECT idCliente, idProfesional, idServicio, duracionReal, precioTotal, fecha, CONVERT(varchar(10), fecha, 23) AS fechaIso, CONVERT(varchar(5), horaInicio, 108) AS horaIso FROM Turno WHERE idTurno = @id");  // ejecuta la consulta que busca los datos
    if (turno.recordset.length === 0) return res.status(404).json({ error: "Turno no encontrado." });  // si no encontró el turno, devuelve 404
    const turnoActual = turno.recordset[0];  // define turnoActual
    const idCliente = turnoActual.idCliente;  // define idCliente
    if (req.user.role !== 'admin' && Number(req.user.idCliente) !== Number(idCliente)) {  // si el turno es de otro cliente
      return res.status(403).json({ error: "No tenés permiso para editar este turno." });  // devuelve devuelve 403 porque no tiene permiso
    }
    if (estado !== undefined && req.user.role !== 'admin') {  // si no es admin
      return res.status(403).json({ error: "Solo el administrador puede cambiar el estado de un turno." });  // devuelve devuelve 403 porque no tiene permiso
    }
    if (estado !== undefined) {  // si viene un estado
      const estadosValidos = ['Confirmado', 'Completado', 'NoSePresento', 'Cancelado'];  // define estadosValidos
      if (!estadosValidos.includes(estado)) {  // si se cumple la condición
        return res.status(400).json({ error: "El estado indicado no es válido." });  // devuelve devuelve 400 con el error de validación
      }
    }
    if (req.user.role !== 'admin' && (fecha !== undefined || horaInicio !== undefined) && tieneMenosDe24h(turnoActual.fechaIso, turnoActual.horaIso)) {  // si no es admin
      return res.status(400).json({ error: "No se puede reprogramar con menos de 24 horas de antelación. Contactanos al local." });  // devuelve devuelve 400 con el error de validación
    }

    if (horaInicio !== undefined && !normalizarHora(horaInicio)) {  // normaliza la hora
      return res.status(400).json({ error: "El horario no tiene un formato válido (se espera HH:MM)." });  // devuelve devuelve 400 con el error de validación
    }

    if (fecha !== undefined) {  // si viene una fecha
      const errFecha = errorFecha(fecha);  // valida y guarda el error en errFecha
      if (errFecha) {  // si hay error de validación, responde 400
        return res.status(400).json({ error: errFecha });  // devuelve devuelve 400 con el error de validación
      }
      const diaNum = new Date(`${fecha}T00:00:00Z`).getUTCDay();  // saca el número de día de la semana
      if (diaNum === 0 || diaNum === 1) {  // si es domingo o lunes (cerrado)
        return res.status(400).json({ error: "La fecha elegida es domingo o lunes: la barbería está cerrada." });  // devuelve devuelve 400 con el error de validación
      }
      if (fecha < fechaArIso() || fecha > fechaArIso(30)) {  // calcula la fecha de Argentina
        return res.status(400).json({ error: "Solo se pueden reprogramar turnos desde hoy hasta dentro de un mes." });  // devuelve devuelve 400 con el error de validación
      }
    }

    let servicioCambio = false;  // define servicioCambio
    let duracionFinal = Number(turnoActual.duracionReal) > 0 ? Number(turnoActual.duracionReal) : SLOTS_POR_DIA;  // usa la duración real o el slot por defecto
    let precioFinal = turnoActual.precioTotal;  // define precioFinal
    if (idServicio !== undefined && Number(idServicio) !== Number(turnoActual.idServicio)) {  // si se cumple la condición
      const servicio = await db.request()  // define servicio
        .input("idServicio", sql.Int, idServicio)  // pasa el valor como parámetro idServicio
        .query("SELECT precio, duracion_minutos FROM Servicio WHERE idServicio = @idServicio");  // ejecuta la consulta que busca los datos
      if (servicio.recordset.length === 0) {  // si no encontró resultados
        return res.status(404).json({ error: "El servicio elegido no existe." });  // devuelve devuelve 404 porque no lo encontró
      }
      duracionFinal = Number(servicio.recordset[0].duracion_minutos);  // asigna el valor
      precioFinal = servicio.recordset[0].precio;  // asigna el valor
      servicioCambio = true;  // asigna el valor
    }

    if (idProfesional !== undefined) {  // si viene un profesional
      const profesional = await db.request()  // define profesional
        .input("id", sql.Int, idProfesional)  // pasa el valor como parámetro id
        .query("SELECT idProfesional, activo FROM Profesional WHERE idProfesional = @id");  // ejecuta la consulta que busca los datos
      if (profesional.recordset.length === 0) {  // si no encontró resultados
        return res.status(404).json({ error: "El profesional elegido no existe." });  // devuelve devuelve 404 porque no lo encontró
      }
      if (profesional.recordset[0].activo !== true && req.user.role !== 'admin') {  // si no es admin
        return res.status(400).json({ error: "Ese profesional no está disponible para recibir reservas." });  // devuelve devuelve 400 con el error de validación
      }
    }

    const profFinal = idProfesional != null ? idProfesional : turnoActual.idProfesional;  // define profFinal
    const fechaFinal = fecha !== undefined ? fecha : turnoActual.fechaIso;  // define fechaFinal
    const horaFinal = horaInicio !== undefined ? normalizarHora(horaInicio) : turnoActual.horaIso;  // normaliza la hora
    const horaFinFinal = calcularHoraFin(horaFinal, duracionFinal);  // calcula la hora de fin
    if (!horaFinFinal) {  // si la hora de fin no es válida
      return res.status(400).json({ error: "La duración del servicio no es válida para ese horario." });  // devuelve devuelve 400 con el error de validación
    }

    if (req.user.role !== 'admin' && (fecha !== undefined || horaInicio !== undefined || idProfesional !== undefined)) {  // si no es admin
      if (horarioYaPaso(fechaFinal, horaFinal)) {  // si el horario ya pasó
        return res.status(400).json({ error: "Ese horario ya pasó. Elegí uno más adelante." });  // devuelve devuelve 400 con el error de validación
      }
      const diaFinal = new Date(`${fechaFinal}T00:00:00Z`).getUTCDay();  // saca el día final de la semana
      const slotsFinal = await slotsAtendiblesDelDia(db, profFinal, diaFinal);  // busca los horarios disponibles
      if (!slotsFinal.includes(horaFinal)) {  // si el horario no está permitido
        return res.status(400).json({ error: "Ese horario está fuera del horario de atención del profesional." });  // devuelve devuelve 400 con el error de validación
      }
      if (!slotsFinal.includes(horaFinFinal)) {  // si el horario no está permitido
        return res.status(400).json({ error: "El servicio termina después del cierre de ese día. Elegí otro horario." });  // devuelve devuelve 400 con el error de validación
      }
      if (await estaBloqueado(db, profFinal, fechaFinal, horaFinal)) {  // revisa si está bloqueado
        return res.status(409).json({ error: "Ese horario está bloqueado. Elegí otro horario disponible." });  // devuelve devuelve 409 por conflicto
      }
    }

    const transaction = new sql.Transaction(db);  // crea una transacción en transaction
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);  // arranca la transacción sin solapamientos
    try {  // intenta ejecutar
      const haySolapamiento = await buscarSolapamiento(new sql.Request(transaction), {  // busca si se pisa con otro turno
        idProfesional: profFinal,
        fecha: fechaFinal,
        horaInicio: horaFinal,
        horaFin: horaFinFinal,
        excluirId: req.params.id,
      });
      if (haySolapamiento) {  // si se pisa con otro turno
        await transaction.rollback();  // deshace los cambios de la transacción
        return res.status(409).json({ error: "Ese horario se superpone con otro turno de ese profesional. Elegí otro horario disponible." });  // devuelve devuelve 409 por conflicto
      }

      const set = [];  // define set
      const reqPatch = new sql.Request(transaction).input("id", sql.Int, req.params.id);  // prepara una consulta en reqPatch
      if (idProfesional !== undefined) { set.push("idProfesional = @idProfesional"); reqPatch.input("idProfesional", sql.Int, idProfesional); }  // si viene un profesional
      if (idServicio !== undefined) {  // si viene un servicio
        set.push("idServicio = @idServicio");  // agrega el campo a la lista de cambios
        reqPatch.input("idServicio", sql.Int, idServicio);  // pasa el valor como parámetro idServicio
      }
      if (servicioCambio) {  // si cambió el servicio
        set.push("duracionReal = @duracion", "precioTotal = @precio");  // agrega el campo a la lista de cambios
        reqPatch.input("duracion", sql.Int, duracionFinal);  // pasa el valor como parámetro duracion
        reqPatch.input("precio", sql.Decimal(10, 2), precioFinal);  // pasa el valor como parámetro precio
      }
      if (fecha !== undefined) { set.push("fecha = @fecha"); reqPatch.input("fecha", sql.Date, fecha); }  // si viene una fecha
      if (horaInicio !== undefined) { set.push("horaInicio = @horaInicio"); reqPatch.input("horaInicio", sql.VarChar, horaFinal); }  // si viene un horario
      if (estado !== undefined) {  // si viene un estado
        set.push("estado = @estado");  // agrega el campo a la lista de cambios
        reqPatch.input("estado", sql.VarChar, estado);  // pasa el valor como parámetro estado
      }
      if (set.length > 0) await reqPatch.query(`UPDATE Turno SET ${set.join(", ")} WHERE idTurno = @id`);  // si hay campos, actualiza el turno

      if (idCliente != null && (nombreCliente !== undefined || telefono !== undefined)) {  // si hay que actualizar datos del cliente
        const cs = [];  // define cs
        const cReq = new sql.Request(transaction).input("idCliente", sql.Int, idCliente);  // prepara una consulta en cReq
        if (nombreFinal !== undefined) {  // si se cumple la condición
          const partes = nombreFinal.split(/\s+/);  // define partes
          cs.push("nombre = @nombre", "apellido = @apellido");  // agrega el campo del cliente a la lista de cambios
          cReq.input("nombre", sql.VarChar, partes[0] ?? '');  // pasa el valor como parámetro nombre
          cReq.input("apellido", sql.VarChar, partes.slice(1).join(' ') || '');  // pasa el valor como parámetro apellido
        }
        if (telefono !== undefined) { cs.push("telefono = @telefono"); cReq.input("telefono", sql.VarChar, telefonoFinal); }  // si viene un teléfono
        if (cs.length > 0) await cReq.query(`UPDATE Cliente SET ${cs.join(", ")} WHERE idCliente = @idCliente`);  // si hay campos, actualiza el cliente
      }

      await transaction.commit();  // confirma los cambios de la transacción
      res.json({ mensaje: "Turno actualizado." });  // responde con JSON
    } catch (error) {  // si hay un error, lo maneja
      try { await transaction.rollback(); } catch {}  // deshace la transacción si puede
      throw error;  // lanza el error para manejarlo en el bloque superior
    }
  } catch (error) {  // si hay un error, lo maneja
    console.error(error);  // muestra el error en consola
    res.status(500).json({ error: "Error al actualizar el turno." });  // responde devuelve 500 porque falló la operación
  }
});

router.delete("/turnos/:id", jwtMiddleware, async (req, res) => {  // ruta DELETE
  try {  // intenta ejecutar
    if (req.user.role !== 'admin') {  // si no es admin
      return res.status(403).json({ error: "Solo el administrador puede eliminar turnos." });  // devuelve devuelve 403 porque no tiene permiso
    }
    const errId = errorId(req.params.id);  // valida y guarda el error en errId
    if (errId) return res.status(400).json({ error: errId });  // si hay error de validación, responde 400
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const result = await db.request()  // define result
      .input("id", sql.Int, req.params.id)  // pasa el valor como parámetro id
      .query("DELETE FROM Turno WHERE idTurno = @id");  // ejecuta la consulta que borra el registro
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Turno no encontrado." });  // si no encontró el turno, devuelve 404
    res.json({ mensaje: "Turno eliminado." });  // responde con JSON
  } catch (error) {  // si hay un error, lo maneja
    console.error(error);  // muestra el error en consola
    res.status(500).json({ error: "Error al eliminar el turno." });  // responde devuelve 500 porque falló la operación
  }
});

module.exports = router;  // exporta el enrutador con las rutas