const router = require("express").Router(); // crea el enrutador de Express

const { sql, getPool } = require("../conexion"); // importa sql y getPool desde ../conexion
const { jwtMiddleware, requireAdmin } = require("../autenticacion"); // importa jwtMiddleware y requireAdmin desde ../autenticacion
const { errorFecha, errorId, errorTelefono, errorTexto } = require("../validaciones"); // importa errorFecha y errorId y errorTelefono y errorTexto desde ../validaciones
const { enviarMail, htmlConfirmacionTurno, formatearFecha } = require("../mailer"); // importa enviarMail y htmlConfirmacionTurno y formatearFecha desde ../mailer

const MS_24H = 24 * 60 * 60 * 1000; // define MS_24H

const UTC_OFFSET_ARS = -3 * 60 * 60 * 1000; // define UTC_OFFSET_ARS
const fechaArIso = (desplazamientoDias = 0) => // define fechaArIso
  new Date(Date.now() + desplazamientoDias * 86400000 + UTC_OFFSET_ARS).toISOString().slice(0, 10); // devuelve la fecha argentina en formato YYYY-MM-DD

const inicioDeTurno = (fechaIso, horaInicio) => { // define la función inicioDeTurno
  const f = new Date(`${String(fechaIso ?? '').trim()}T00:00:00Z`); // arma la fecha en UTC desde el texto
  if (Number.isNaN(f.getTime())) return null; // si se cumple la condición, devuelve el valor indicado
  const hora = normalizarHora(horaInicio); // define hora
  if (!hora) return null; // si se cumple la condición, devuelve el valor indicado
  const [h, m] = hora.split(":").map(Number); // separa la hora y los minutos como números
  const inicio = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate(), h, m, 0, 0) - UTC_OFFSET_ARS); // arma el inicio del turno en hora argentina
  return Number.isNaN(inicio.getTime()) ? null : inicio; // devuelve el valor indicado
}; // cierra la función

const tieneMenosDe24h = (fechaIso, horaInicio) => { // define la función tieneMenosDe24h
  const inicio = inicioDeTurno(fechaIso, horaInicio); // define inicio
  if (!inicio) return false; // si se cumple la condición, devuelve el valor indicado
  return inicio.getTime() - Date.now() < MS_24H; // devuelve el valor indicado
}; // cierra la función

const horarioYaPaso = (fechaIso, horaInicio) => { // define la función horarioYaPaso
  const inicio = inicioDeTurno(fechaIso, horaInicio); // define inicio
  if (!inicio) return false; // si se cumple la condición, devuelve el valor indicado
  return inicio.getTime() <= Date.now(); // devuelve el valor indicado
}; // cierra la función

const normalizarHora = (valor) => { // define la función normalizarHora
  if (typeof valor !== 'string') return ''; // si se cumple la condición, devuelve el valor indicado
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(valor.trim()); // chequea el formato de hora HH:MM
  if (!m) return ''; // si se cumple la condición, devuelve el valor indicado
  const h = Number(m[1]); // convierte la hora a número
  const min = Number(m[2]); // convierte los minutos a número
  if (h > 23 || min > 59) return ''; // si se cumple la condición, devuelve el valor indicado
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`; // devuelve el valor indicado
}; // cierra la función

const SLOTS_POR_DIA = 30; // define SLOTS_POR_DIA
const SLOTS_FALLBACK = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '15:00', '15:30', '16:00', '16:30', '17:00']; // define SLOTS_FALLBACK

const aMinutos = (hora) => { // define la función aMinutos
  const normalizada = normalizarHora(hora); // define normalizada
  if (!normalizada) return NaN; // si se cumple la condición, devuelve el valor indicado
  const [h, m] = normalizada.split(':').map(Number); // separa la hora normalizada en números
  return h * 60 + m; // devuelve el valor indicado
}; // cierra la función
const desdeMinutos = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`; // define desdeMinutos

const calcularHoraFin = (horaInicio, duracionMinutos) => { // define la función calcularHoraFin
  const duracion = Number(duracionMinutos); // convierte el valor a número en duracion
  const inicio = aMinutos(horaInicio); // define inicio
  if (!Number.isFinite(duracion) || duracion <= 0 || !Number.isFinite(inicio)) return ''; // si se cumple la condición, devuelve el valor indicado
  const fin = inicio + duracion; // define fin
  if (fin >= 24 * 60) return ''; // si se cumple la condición, devuelve el valor indicado
  return desdeMinutos(fin); // devuelve el valor indicado
}; // cierra la función

const buscarSolapamiento = async (request, { idProfesional, fecha, horaInicio, horaFin, excluirId }) => { // define la función buscarSolapamiento
  const req = request // define req
    .input("idProfesional", sql.Int, idProfesional) // pasa el valor como parámetro idProfesional
    .input("fecha", sql.Date, fecha) // pasa el valor como parámetro fecha
    .input("horaInicio", sql.VarChar, horaInicio) // pasa el valor como parámetro horaInicio
    .input("horaFin", sql.VarChar, horaFin); // pasa el valor como parámetro horaFin
  let filtroExcluir = ""; // declara filtroExcluir para usarlo después
  if (excluirId != null) { // si se cumple la condición, entra al bloque
    req.input("idExcluir", sql.Int, excluirId); // pasa el valor como parámetro idExcluir
    filtroExcluir = "AND idTurno <> @idExcluir"; // actualiza la variable indicada
  } // cierra el bloque
  // ejecuta la consulta SQL que busca los datos
  const r = await req.query(`
    SELECT idTurno -- busca turnos para detectar solapamientos
    FROM Turno -- indica la tabla de origen
    WHERE idProfesional = @idProfesional -- filtra por el profesional indicado
      AND fecha = @fecha -- filtra por la fecha indicada
      AND (estado IS NULL OR estado <> 'Cancelado') -- ignora los turnos cancelados
      ${filtroExcluir} -- mete el filtro para excluir el turno actual
      AND horaInicio < CONVERT(time(0), @horaFin) -- chequea que empiece antes del fin del otro turno
      AND DATEADD(minute, ISNULL(duracionReal, ${SLOTS_POR_DIA}), horaInicio) > CONVERT(time(0), @horaInicio) -- chequea que termine después del inicio del otro turno
  `); // cierra la consulta SQL
  return r.recordset.length > 0; // devuelve el valor indicado
}; // cierra la función

const slotsAtendiblesDelDia = async (db, idProfesional, diaSemana) => { // define la función slotsAtendiblesDelDia
  const rows = await db.request() // guarda en rows el resultado de la operación
    .input("idProfesional", sql.Int, idProfesional) // pasa el valor como parámetro idProfesional
    .input("diaSemana", sql.Int, diaSemana) // pasa el valor como parámetro diaSemana
    // ejecuta la consulta SQL que busca los datos
    .query(`
      SELECT CONVERT(varchar(5), horaEntrada, 108) AS horaEntrada, -- trae la hora de entrada formateada
             CONVERT(varchar(5), horaSalida, 108) AS horaSalida -- formatea la hora de salida
      FROM HorarioLaboral -- lee de la tabla HorarioLaboral
      WHERE idProfesional = @idProfesional AND diaSemana = @diaSemana -- filtra por profesional y día de la semana
        AND horaEntrada IS NOT NULL AND horaSalida IS NOT NULL -- solo franjas con horas completas
    `); // cierra la consulta SQL
  if (rows.recordset.length === 0) return SLOTS_FALLBACK; // si se cumple la condición, entra al bloque
  const slots = new Set(); // define slots
  for (const r of rows.recordset) { // recorre los elementos indicados
    const desde = aMinutos(r.horaEntrada), hasta = aMinutos(r.horaSalida); // convierte entrada y salida a minutos
    if (hasta < desde) continue; // si se cumple, salta al siguiente
    for (let m = desde; m <= hasta; m += SLOTS_POR_DIA) slots.add(desdeMinutos(m)); // agrega los horarios de la franja cada 30 minutos
  } // cierra el bloque
  return [...slots].sort(); // devuelve el valor indicado
}; // cierra la función

const estaBloqueado = async (db, idProfesional, fecha, hora) => { // define la función estaBloqueado
  const r = await db.request() // guarda en r el resultado de la operación
    .input("idProfesional", sql.Int, idProfesional) // pasa el valor como parámetro idProfesional
    .input("fecha", sql.Date, fecha) // pasa el valor como parámetro fecha
    .input("hora", sql.VarChar, hora) // pasa el valor como parámetro hora
    .query("SELECT idBloqueo FROM BloqueoHorario WHERE idProfesional = @idProfesional AND fecha = @fecha AND (hora IS NULL OR hora = @hora)"); // ejecuta la consulta que busca los datos
  return r.recordset.length > 0; // devuelve el valor indicado
}; // cierra la función

const avisarReservaPorMail = async (db, { idCliente, idProfesional, idServicio, fecha, hora }) => { // define la función avisarReservaPorMail
  const r = await new sql.Request(db) // guarda en r el resultado de la operación
    .input("idCliente", sql.Int, idCliente) // pasa el valor como parámetro idCliente
    .input("idProfesional", sql.Int, idProfesional) // pasa el valor como parámetro idProfesional
    .input("idServicio", sql.Int, idServicio) // pasa el valor como parámetro idServicio
    // ejecuta la consulta SQL que busca los datos
    .query(`
      SELECT c.email, -- trae el mail para avisar por correo
             LTRIM(RTRIM(c.nombre + ' ' + ISNULL(c.apellido, ''))) AS cliente, -- arma el nombre del cliente
             LTRIM(RTRIM(p.nombre + ' ' + ISNULL(p.apellido, ''))) AS profesional, -- arma el nombre del profesional
             s.nombre AS servicio, s.precio, s.duracion_minutos -- trae servicio, precio y duración
      FROM Cliente c -- toma los datos del cliente
      CROSS JOIN Profesional p -- combina con el profesional elegido
      CROSS JOIN Servicio s -- combina con el servicio elegido
      WHERE c.idCliente = @idCliente -- filtra por el cliente de la reserva
        AND p.idProfesional = @idProfesional -- filtra por el profesional de la reserva
        AND s.idServicio = @idServicio -- filtra por el servicio de la reserva
    `); // cierra la consulta SQL
  if (r.recordset.length === 0) return; // si se cumple la condición, entra al bloque
  const { email, cliente, profesional, servicio, precio, duracion_minutos } = r.recordset[0]; // toma los campos indicados de r.recordset[0]
  if (!email) return; // si se cumple la condición, entra al bloque
  await enviarMail({ // espera a que termine la operación indicada
    para: email, // define el destinatario del mail
    asunto: `Turno reservado: ${formatearFecha(fecha)} a las ${hora} hs`, // define el campo indicado
    html: htmlConfirmacionTurno({ cliente, servicio, profesional, fecha, hora, precio, duracion: duracion_minutos }), // define el campo indicado
  }); // cierra la definición del bloque
}; // cierra la función

router.get("/turnos/disponibles", jwtMiddleware, async (req, res) => { // define la ruta GET /turnos/disponibles (con token)
  const { fecha, idProfesional } = req.query; // toma los campos indicados de la consulta
  const errFecha = errorFecha(fecha); // valida y guarda el error en errFecha
  if (errFecha) return res.status(400).json({ error: errFecha }); // si se cumple, devuelve 400 con el error de validación
  const errId = errorId(idProfesional); // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId }); // si se cumple, devuelve 400 con el error de validación
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const ocupados = await db.request() // guarda en ocupados el resultado de la operación
      .input("idProfesional", sql.Int, Number(idProfesional)) // pasa el valor como parámetro idProfesional
      .input("fecha", sql.Date, fecha) // pasa el valor como parámetro fecha
      .query("SELECT CONVERT(varchar(5), horaInicio, 108) AS horaInicio, CONVERT(varchar(5), horaFin, 108) AS horaFin FROM Turno WHERE idProfesional = @idProfesional AND fecha = @fecha AND (estado IS NULL OR estado <> 'Cancelado')"); // ejecuta la consulta que busca los datos
    res.json({ fecha, idProfesional: Number(idProfesional), turnosOcupados: ocupados.recordset }); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al consultar disponibilidad." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.get("/turnos/ocupados", jwtMiddleware, async (req, res) => { // define la ruta GET /turnos/ocupados (con token)
  const { inicio, fin } = req.query; // toma los campos indicados de la consulta
  const errInicio = errorFecha(inicio); // valida y guarda el error en errInicio
  if (errInicio) return res.status(400).json({ error: `Parámetro "inicio": ${errInicio}` }); // si se cumple, devuelve 400 con el error de validación
  const errFin = errorFecha(fin); // valida y guarda el error en errFin
  if (errFin) return res.status(400).json({ error: `Parámetro "fin": ${errFin}` }); // si se cumple, devuelve 400 con el error de validación
  if (inicio > fin) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: 'El rango de fechas está invertido: "inicio" tiene que ser anterior a "fin".' }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  const dias = (new Date(`${fin}T00:00:00`) - new Date(`${inicio}T00:00:00`)) / 86400000; // calcula cuántos días dura el rango
  if (dias > 93) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "El rango es demasiado grande (máximo 30 días)." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  if (fin < fechaArIso()) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "No se pueden consultar fechas pasadas." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  if (inicio > fechaArIso(30)) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "Solo se pueden consultar fechas hasta 30 días desde hoy." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const ocupados = await db.request() // guarda en ocupados el resultado de la operación
      .input("inicio", sql.Date, inicio) // pasa el valor como parámetro inicio
      .input("fin", sql.Date, fin) // pasa el valor como parámetro fin
      .query("SELECT idProfesional, CONVERT(varchar(10), fecha, 23) AS fecha, CONVERT(varchar(5), horaInicio, 108) AS horaInicio, CONVERT(varchar(5), horaFin, 108) AS horaFin, duracionReal FROM Turno WHERE fecha BETWEEN @inicio AND @fin AND (estado IS NULL OR estado <> 'Cancelado')"); // ejecuta la consulta que busca los datos
    res.json(ocupados.recordset); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al consultar turnos ocupados." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.get("/turnos", jwtMiddleware, requireAdmin, async (req, res) => { // define la ruta GET /turnos (solo admin)
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const result = await db.request() // guarda en result el resultado de la operación
      // ejecuta la consulta SQL que busca los datos
      .query(`
        SELECT t.idTurno, t.idCliente, t.idProfesional, t.idServicio, CONVERT(varchar(10), t.fecha, 23) AS fecha, CONVERT(varchar(5), t.horaInicio, 108) AS horaInicio, CONVERT(varchar(5), t.horaFin, 108) AS horaFin, t.duracionReal, t.estado, t.precioTotal, -- trae los datos de todos los turnos
               c.nombre + ' ' + c.apellido AS nombreCliente, c.email, COALESCE(t.telefono, c.telefono) AS telefono, -- arma el nombre y el teléfono del cliente
               p.nombre + ' ' + p.apellido AS profesional, -- arma el nombre del profesional
               s.nombre AS servicio -- trae el nombre del servicio
        FROM Turno t -- lee de la tabla Turno
        JOIN Cliente c ON t.idCliente = c.idCliente -- junta los datos del cliente
        JOIN Profesional p ON t.idProfesional = p.idProfesional -- junta el profesional de cada turno
        JOIN Servicio s ON t.idServicio = s.idServicio -- junta el servicio de cada turno
        ORDER BY t.fecha DESC, t.horaInicio ASC -- ordena por fecha y hora
      `); // cierra la consulta SQL
    res.json(result.recordset); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al obtener turnos." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.post("/turnos", jwtMiddleware, async (req, res) => { // define la ruta POST /turnos (con token)
  const { idCliente, idProfesional, idServicio, fecha, horaInicio, telefono } = req.body; // toma los campos indicados del cuerpo

  if (!idCliente || !idProfesional || !idServicio || !fecha || !horaInicio) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "Cliente, profesional, servicio, fecha y horario son obligatorios." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque

  for (const [campo, valor] of Object.entries({ idCliente, idProfesional, idServicio })) { // recorre los elementos indicados
    if (errorId(valor)) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: `El campo ${campo} no es un identificador válido.` }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
  } // cierra el bloque

  const errTelefono = errorTelefono(telefono); // valida y guarda el error en errTelefono
  if (errTelefono) return res.status(400).json({ error: errTelefono }); // si se cumple, devuelve 400 con el error de validación
  const telefonoFinal = telefono == null ? null : String(telefono).trim() || null; // define telefonoFinal

  const hora = normalizarHora(horaInicio); // define hora
  if (!hora) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "El horario no tiene un formato válido (se espera HH:MM)." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque

  if (Number(req.user.idCliente) !== Number(idCliente)) { // si se cumple la condición, entra al bloque
    return res.status(403).json({ error: "No podés reservar un turno a nombre de otro cliente." }); // devuelve devuelve 403 porque no tiene permiso
  } // cierra el bloque

  const errFecha = errorFecha(fecha); // valida y guarda el error en errFecha
  if (errFecha) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: errFecha }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  const diaNum = new Date(`${fecha}T00:00:00Z`).getUTCDay(); // saca el número de día de la semana
  if (diaNum === 0 || diaNum === 1) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "No se pueden pedir turnos los domingos ni los lunes (cerrado)." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  if (fecha < fechaArIso() || fecha > fechaArIso(30)) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "Solo se pueden pedir turnos desde hoy hasta dentro de un mes." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque

  if (horarioYaPaso(fecha, hora)) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "Ese horario ya pasó. Elegí uno más adelante." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque

  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD

    const servicio = await db.request() // guarda en servicio el resultado de la operación
      .input("idServicio", sql.Int, idServicio) // pasa el valor como parámetro idServicio
      .query("SELECT duracion_minutos, precio FROM Servicio WHERE idServicio = @idServicio"); // ejecuta la consulta que busca los datos

    if (servicio.recordset.length === 0) { // si se cumple la condición, entra al bloque
      return res.status(404).json({ error: "El servicio elegido no existe." }); // devuelve devuelve 404 porque no lo encontró
    } // cierra el bloque
    const { duracion_minutos, precio } = servicio.recordset[0]; // toma los campos indicados de servicio.recordset[0]

    const horaFin = calcularHoraFin(hora, duracion_minutos); // define horaFin
    if (!horaFin) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "La duración del servicio no es válida para ese horario." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque

    const profesional = await db.request() // guarda en profesional el resultado de la operación
      .input("id", sql.Int, idProfesional) // pasa el valor como parámetro id
      .query("SELECT activo FROM Profesional WHERE idProfesional = @id"); // ejecuta la consulta que busca los datos
    if (profesional.recordset.length === 0) { // si se cumple la condición, entra al bloque
      return res.status(404).json({ error: "El profesional elegido no existe." }); // devuelve devuelve 404 porque no lo encontró
    } // cierra el bloque
    if (profesional.recordset[0].activo !== true) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "Ese profesional no está disponible para recibir reservas." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque

    const slots = await slotsAtendiblesDelDia(db, idProfesional, diaNum); // guarda en slots el resultado de la operación
    if (!slots.includes(hora)) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "Ese horario está fuera del horario de atención del profesional." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
    if (!slots.includes(horaFin)) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "El servicio termina después del cierre de ese día. Elegí otro horario." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque

    if (await estaBloqueado(db, idProfesional, fecha, hora)) { // si se cumple la condición, entra al bloque
      return res.status(409).json({ error: "Ese horario está bloqueado. Elegí otro horario disponible." }); // devuelve devuelve 409 por conflicto
    } // cierra el bloque

    const transaction = new sql.Transaction(db); // crea una transacción en transaction
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE); // arranca la transacción sin solapamientos
    try { // intenta ejecutar este bloque
      const haySolapamiento = await buscarSolapamiento(new sql.Request(transaction), { // guarda en haySolapamiento el resultado de la operación
        idProfesional, // ejecuta esta instrucción
        fecha, // ejecuta esta instrucción
        horaInicio: hora, // define el campo indicado
        horaFin, // ejecuta esta instrucción
      }); // cierra la definición del bloque

      if (haySolapamiento) { // si se cumple la condición, entra al bloque
        await transaction.rollback(); // deshace los cambios de la transacción
        return res.status(409).json({ error: "Ese horario se superpone con otro turno reservado. Elegí otro horario disponible." }); // devuelve devuelve 409 por conflicto
      } // cierra el bloque

      const result = await new sql.Request(transaction) // guarda en result el resultado de la operación
        .input("idProfesional", sql.Int, idProfesional) // pasa el valor como parámetro idProfesional
        .input("idCliente", sql.Int, idCliente) // pasa el valor como parámetro idCliente
        .input("idServicio", sql.Int, idServicio) // pasa el valor como parámetro idServicio
        .input("fecha", sql.Date, fecha) // pasa el valor como parámetro fecha
        .input("horaInicio", sql.VarChar, hora) // pasa el valor como parámetro horaInicio
        .input("duracion", sql.Int, duracion_minutos) // pasa el valor como parámetro duracion
        .input("precio", sql.Decimal(10, 2), precio) // pasa el valor como parámetro precio
        .input("telefono", sql.VarChar, telefonoFinal) // pasa el valor como parámetro telefono
        .input("estado", sql.VarChar, 'Confirmado') // pasa el valor como parámetro estado
        // ejecuta la consulta SQL que inserta el registro
        .query(`
          INSERT INTO Turno (idProfesional, idCliente, idServicio, fecha, horaInicio, duracionReal, precioTotal, telefono, estado) -- inserta el turno reservado
          OUTPUT INSERTED.idTurno -- devuelve el id del turno creado
          VALUES (@idProfesional, @idCliente, @idServicio, @fecha, @horaInicio, @duracion, @precio, @telefono, @estado) -- carga los datos del turno
        `); // cierra la consulta SQL

      await transaction.commit(); // confirma los cambios de la transacción

      try { // intenta ejecutar este bloque
        await avisarReservaPorMail(db, { idCliente, idProfesional, idServicio, fecha, hora }); // espera a que termine la operación indicada
        console.log("Mail de confirmación enviado."); // confirma por consola que se envió el mail
      } catch (e) { // si falla el mail, lo maneja acá
        console.error("No se pudo enviar el mail de confirmación:", e.message); // avisa que no se pudo mandar el mail
      } // cierra el bloque

      res.status(201).json({ mensaje: "Turno reservado.", idTurno: result.recordset[0].idTurno }); // responde devuelve 201 con el resultado creado
    } catch (error) { // si hay un error, lo maneja acá
      try { await transaction.rollback(); } catch {} // deshace la transacción si puede
      throw error; // lanza el error para manejarlo en el bloque superior
    } // cierra el bloque
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al reservar turno." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.patch("/turnos/:id/cancelar", jwtMiddleware, async (req, res) => { // define la ruta PATCH /turnos/:id/cancelar (con token)
  const errId = errorId(req.params.id); // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId }); // si se cumple, devuelve 400 con el error de validación
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const turno = await db.request() // guarda en turno el resultado de la operación
      .input("id", sql.Int, req.params.id) // pasa el valor como parámetro id
      .query("SELECT idCliente, CONVERT(varchar(10), fecha, 23) AS fecha, CONVERT(varchar(5), horaInicio, 108) AS horaIso FROM Turno WHERE idTurno = @id"); // ejecuta la consulta que busca los datos
    if (turno.recordset.length === 0) return res.status(404).json({ error: "Turno no encontrado." }); // si no encontró el turno, devuelve 404
    const { idCliente, fecha, horaIso } = turno.recordset[0]; // toma los campos indicados de turno.recordset[0]
    if (req.user.role !== 'admin' && Number(req.user.idCliente) !== Number(idCliente)) { // si se cumple la condición, entra al bloque
      return res.status(403).json({ error: "No tenés permiso para cancelar este turno." }); // devuelve devuelve 403 porque no tiene permiso
    } // cierra el bloque
    if (req.user.role !== 'admin' && tieneMenosDe24h(fecha, horaIso)) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "No se puede cancelar con menos de 24 horas de antelación. Contactanos al local." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
    await db.request() // espera a que termine la operación indicada
      .input("id", sql.Int, req.params.id) // pasa el valor como parámetro id
      .query("UPDATE Turno SET estado = 'Cancelado' WHERE idTurno = @id"); // ejecuta la consulta que actualiza los datos
    res.json({ mensaje: "Turno cancelado." }); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al cancelar turno." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.patch("/turnos/:id", jwtMiddleware, async (req, res) => { // define la ruta PATCH /turnos/:id (con token)
  const { idProfesional, idServicio, fecha, horaInicio, estado, nombreCliente, telefono } = req.body; // toma los campos indicados del cuerpo
  const errIdUrl = errorId(req.params.id); // valida y guarda el error en errIdUrl
  if (errIdUrl) return res.status(400).json({ error: errIdUrl }); // si se cumple, devuelve 400 con el error de validación
  if (idProfesional !== undefined && errorId(idProfesional)) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "El campo idProfesional no es un identificador válido." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  if (idServicio !== undefined && errorId(idServicio)) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "El campo idServicio no es un identificador válido." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  let telefonoFinal = telefono; // declara telefonoFinal para usarlo después
  if (telefono !== undefined) { // si se cumple la condición, entra al bloque
    const errTelefono = errorTelefono(telefono); // valida y guarda el error en errTelefono
    if (errTelefono) return res.status(400).json({ error: errTelefono }); // si se cumple, devuelve 400 con el error de validación
    telefonoFinal = telefono == null ? null : String(telefono).trim() || null; // actualiza la variable indicada
  } // cierra el bloque
  let nombreFinal; // declara nombreFinal para usarlo después
  if (nombreCliente !== undefined) { // si se cumple la condición, entra al bloque
    const errNombre = errorTexto(nombreCliente, 100, "El nombre del cliente"); // valida y guarda el error en errNombre
    if (errNombre) return res.status(400).json({ error: errNombre }); // si se cumple, devuelve 400 con el error de validación
    nombreFinal = nombreCliente.trim(); // actualiza la variable indicada
  } // cierra el bloque
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const turno = await db.request() // guarda en turno el resultado de la operación
      .input("id", sql.Int, req.params.id) // pasa el valor como parámetro id
      .query("SELECT idCliente, idProfesional, idServicio, duracionReal, precioTotal, fecha, CONVERT(varchar(10), fecha, 23) AS fechaIso, CONVERT(varchar(5), horaInicio, 108) AS horaIso FROM Turno WHERE idTurno = @id"); // ejecuta la consulta que busca los datos
    if (turno.recordset.length === 0) return res.status(404).json({ error: "Turno no encontrado." }); // si no encontró el turno, devuelve 404
    const turnoActual = turno.recordset[0]; // toma el primer registro y lo guarda en turnoActual
    const idCliente = turnoActual.idCliente; // define idCliente
    if (req.user.role !== 'admin' && Number(req.user.idCliente) !== Number(idCliente)) { // si se cumple la condición, entra al bloque
      return res.status(403).json({ error: "No tenés permiso para editar este turno." }); // devuelve devuelve 403 porque no tiene permiso
    } // cierra el bloque
    if (estado !== undefined && req.user.role !== 'admin') { // si se cumple la condición, entra al bloque
      return res.status(403).json({ error: "Solo el administrador puede cambiar el estado de un turno." }); // devuelve devuelve 403 porque no tiene permiso
    } // cierra el bloque
    if (estado !== undefined) { // si se cumple la condición, entra al bloque
      const estadosValidos = ['Confirmado', 'Completado', 'NoSePresento', 'Cancelado']; // define estadosValidos
      if (!estadosValidos.includes(estado)) { // si se cumple la condición, entra al bloque
        return res.status(400).json({ error: "El estado indicado no es válido." }); // devuelve devuelve 400 con el error de validación
      } // cierra el bloque
    } // cierra el bloque
    if (req.user.role !== 'admin' && (fecha !== undefined || horaInicio !== undefined) && tieneMenosDe24h(turnoActual.fechaIso, turnoActual.horaIso)) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "No se puede reprogramar con menos de 24 horas de antelación. Contactanos al local." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque

    if (horaInicio !== undefined && !normalizarHora(horaInicio)) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "El horario no tiene un formato válido (se espera HH:MM)." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque

    if (fecha !== undefined) { // si se cumple la condición, entra al bloque
      const errFecha = errorFecha(fecha); // valida y guarda el error en errFecha
      if (errFecha) { // si se cumple la condición, entra al bloque
        return res.status(400).json({ error: errFecha }); // devuelve devuelve 400 con el error de validación
      } // cierra el bloque
      const diaNum = new Date(`${fecha}T00:00:00Z`).getUTCDay(); // saca el número de día de la semana
      if (diaNum === 0 || diaNum === 1) { // si se cumple la condición, entra al bloque
        return res.status(400).json({ error: "La fecha elegida es domingo o lunes: la barbería está cerrada." }); // devuelve devuelve 400 con el error de validación
      } // cierra el bloque
      if (fecha < fechaArIso() || fecha > fechaArIso(30)) { // si se cumple la condición, entra al bloque
        return res.status(400).json({ error: "Solo se pueden reprogramar turnos desde hoy hasta dentro de un mes." }); // devuelve devuelve 400 con el error de validación
      } // cierra el bloque
    } // cierra el bloque

    let servicioCambio = false; // declara servicioCambio para usarlo después
    let duracionFinal = Number(turnoActual.duracionReal) > 0 ? Number(turnoActual.duracionReal) : SLOTS_POR_DIA; // declara duracionFinal para usarlo después
    let precioFinal = turnoActual.precioTotal; // declara precioFinal para usarlo después
    if (idServicio !== undefined && Number(idServicio) !== Number(turnoActual.idServicio)) { // si se cumple la condición, entra al bloque
      const servicio = await db.request() // guarda en servicio el resultado de la operación
        .input("idServicio", sql.Int, idServicio) // pasa el valor como parámetro idServicio
        .query("SELECT precio, duracion_minutos FROM Servicio WHERE idServicio = @idServicio"); // ejecuta la consulta que busca los datos
      if (servicio.recordset.length === 0) { // si se cumple la condición, entra al bloque
        return res.status(404).json({ error: "El servicio elegido no existe." }); // devuelve devuelve 404 porque no lo encontró
      } // cierra el bloque
      duracionFinal = Number(servicio.recordset[0].duracion_minutos); // actualiza la variable indicada
      precioFinal = servicio.recordset[0].precio; // actualiza la variable indicada
      servicioCambio = true; // actualiza la variable indicada
    } // cierra el bloque

    if (idProfesional !== undefined) { // si se cumple la condición, entra al bloque
      const profesional = await db.request() // guarda en profesional el resultado de la operación
        .input("id", sql.Int, idProfesional) // pasa el valor como parámetro id
        .query("SELECT idProfesional, activo FROM Profesional WHERE idProfesional = @id"); // ejecuta la consulta que busca los datos
      if (profesional.recordset.length === 0) { // si se cumple la condición, entra al bloque
        return res.status(404).json({ error: "El profesional elegido no existe." }); // devuelve devuelve 404 porque no lo encontró
      } // cierra el bloque
      if (profesional.recordset[0].activo !== true && req.user.role !== 'admin') { // si se cumple la condición, entra al bloque
        return res.status(400).json({ error: "Ese profesional no está disponible para recibir reservas." }); // devuelve devuelve 400 con el error de validación
      } // cierra el bloque
    } // cierra el bloque

    const profFinal = idProfesional != null ? idProfesional : turnoActual.idProfesional; // define profFinal
    const fechaFinal = fecha !== undefined ? fecha : turnoActual.fechaIso; // define fechaFinal
    const horaFinal = horaInicio !== undefined ? normalizarHora(horaInicio) : turnoActual.horaIso; // define horaFinal
    const horaFinFinal = calcularHoraFin(horaFinal, duracionFinal); // define horaFinFinal
    if (!horaFinFinal) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "La duración del servicio no es válida para ese horario." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque

    if (req.user.role !== 'admin' && (fecha !== undefined || horaInicio !== undefined || idProfesional !== undefined)) { // si se cumple la condición, entra al bloque
      if (horarioYaPaso(fechaFinal, horaFinal)) { // si se cumple la condición, entra al bloque
        return res.status(400).json({ error: "Ese horario ya pasó. Elegí uno más adelante." }); // devuelve devuelve 400 con el error de validación
      } // cierra el bloque
      const diaFinal = new Date(`${fechaFinal}T00:00:00Z`).getUTCDay(); // saca el día final de la semana
      const slotsFinal = await slotsAtendiblesDelDia(db, profFinal, diaFinal); // guarda en slotsFinal el resultado de la operación
      if (!slotsFinal.includes(horaFinal)) { // si se cumple la condición, entra al bloque
        return res.status(400).json({ error: "Ese horario está fuera del horario de atención del profesional." }); // devuelve devuelve 400 con el error de validación
      } // cierra el bloque
      if (!slotsFinal.includes(horaFinFinal)) { // si se cumple la condición, entra al bloque
        return res.status(400).json({ error: "El servicio termina después del cierre de ese día. Elegí otro horario." }); // devuelve devuelve 400 con el error de validación
      } // cierra el bloque
      if (await estaBloqueado(db, profFinal, fechaFinal, horaFinal)) { // si se cumple la condición, entra al bloque
        return res.status(409).json({ error: "Ese horario está bloqueado. Elegí otro horario disponible." }); // devuelve devuelve 409 por conflicto
      } // cierra el bloque
    } // cierra el bloque

    const transaction = new sql.Transaction(db); // crea una transacción en transaction
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE); // arranca la transacción sin solapamientos
    try { // intenta ejecutar este bloque
      const haySolapamiento = await buscarSolapamiento(new sql.Request(transaction), { // guarda en haySolapamiento el resultado de la operación
        idProfesional: profFinal, // define el campo indicado
        fecha: fechaFinal, // define el campo indicado
        horaInicio: horaFinal, // define el campo indicado
        horaFin: horaFinFinal, // define el campo indicado
        excluirId: req.params.id, // define el campo indicado
      }); // cierra la definición del bloque
      if (haySolapamiento) { // si se cumple la condición, entra al bloque
        await transaction.rollback(); // deshace los cambios de la transacción
        return res.status(409).json({ error: "Ese horario se superpone con otro turno de ese profesional. Elegí otro horario disponible." }); // devuelve devuelve 409 por conflicto
      } // cierra el bloque

      const set = []; // define set
      const reqPatch = new sql.Request(transaction).input("id", sql.Int, req.params.id); // prepara una consulta en reqPatch
      if (idProfesional !== undefined) { set.push("idProfesional = @idProfesional"); reqPatch.input("idProfesional", sql.Int, idProfesional); } // si se cumple la condición, entra al bloque
      if (idServicio !== undefined) { // si se cumple la condición, entra al bloque
        set.push("idServicio = @idServicio"); // agrega el campo a la lista de cambios
        reqPatch.input("idServicio", sql.Int, idServicio); // pasa el valor como parámetro idServicio
      } // cierra el bloque
      if (servicioCambio) { // si se cumple la condición, entra al bloque
        set.push("duracionReal = @duracion", "precioTotal = @precio"); // agrega el campo a la lista de cambios
        reqPatch.input("duracion", sql.Int, duracionFinal); // pasa el valor como parámetro duracion
        reqPatch.input("precio", sql.Decimal(10, 2), precioFinal); // pasa el valor como parámetro precio
      } // cierra el bloque
      if (fecha !== undefined) { set.push("fecha = @fecha"); reqPatch.input("fecha", sql.Date, fecha); } // si se cumple la condición, entra al bloque
      if (horaInicio !== undefined) { set.push("horaInicio = @horaInicio"); reqPatch.input("horaInicio", sql.VarChar, horaFinal); } // si se cumple la condición, entra al bloque
      if (estado !== undefined) { // si se cumple la condición, entra al bloque
        set.push("estado = @estado"); // agrega el campo a la lista de cambios
        reqPatch.input("estado", sql.VarChar, estado); // pasa el valor como parámetro estado
      } // cierra el bloque
      if (set.length > 0) await reqPatch.query(`UPDATE Turno SET ${set.join(", ")} WHERE idTurno = @id`); // si hay campos, actualiza el turno

      if (idCliente != null && (nombreCliente !== undefined || telefono !== undefined)) { // si se cumple la condición, entra al bloque
        const cs = []; // define cs
        const cReq = new sql.Request(transaction).input("idCliente", sql.Int, idCliente); // prepara una consulta en cReq
        if (nombreFinal !== undefined) { // si se cumple la condición, entra al bloque
          const partes = nombreFinal.split(/\s+/); // define partes
          cs.push("nombre = @nombre", "apellido = @apellido"); // agrega el campo del cliente a la lista de cambios
          cReq.input("nombre", sql.VarChar, partes[0] ?? ''); // pasa el valor como parámetro nombre
          cReq.input("apellido", sql.VarChar, partes.slice(1).join(' ') || ''); // pasa el valor como parámetro apellido
        } // cierra el bloque
        if (telefono !== undefined) { cs.push("telefono = @telefono"); cReq.input("telefono", sql.VarChar, telefonoFinal); } // si se cumple la condición, entra al bloque
        if (cs.length > 0) await cReq.query(`UPDATE Cliente SET ${cs.join(", ")} WHERE idCliente = @idCliente`); // si hay campos, actualiza el cliente
      } // cierra el bloque

      await transaction.commit(); // confirma los cambios de la transacción
      res.json({ mensaje: "Turno actualizado." }); // responde con JSON
    } catch (error) { // si hay un error, lo maneja acá
      try { await transaction.rollback(); } catch {} // deshace la transacción si puede
      throw error; // lanza el error para manejarlo en el bloque superior
    } // cierra el bloque
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al actualizar el turno." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.delete("/turnos/:id", jwtMiddleware, async (req, res) => { // define la ruta DELETE /turnos/:id (con token)
  try { // intenta ejecutar este bloque
    if (req.user.role !== 'admin') { // si se cumple la condición, entra al bloque
      return res.status(403).json({ error: "Solo el administrador puede eliminar turnos." }); // devuelve devuelve 403 porque no tiene permiso
    } // cierra el bloque
    const errId = errorId(req.params.id); // valida y guarda el error en errId
    if (errId) return res.status(400).json({ error: errId }); // si se cumple, devuelve 400 con el error de validación
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const result = await db.request() // guarda en result el resultado de la operación
      .input("id", sql.Int, req.params.id) // pasa el valor como parámetro id
      .query("DELETE FROM Turno WHERE idTurno = @id"); // ejecuta la consulta que borra el registro
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Turno no encontrado." }); // si no encontró el turno, devuelve 404
    res.json({ mensaje: "Turno eliminado." }); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al eliminar el turno." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

module.exports = router; // exporta el enrutador con las rutas