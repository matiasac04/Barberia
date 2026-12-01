const router = require("express").Router(); // crea el enrutador de Express

const { sql, getPool } = require("../conexion"); // importa sql y getPool desde ../conexion
const { jwtMiddleware, requireAdmin } = require("../autenticacion"); // importa jwtMiddleware y requireAdmin desde ../autenticacion
const { errorId, errorFecha, errorHora, errorTelefono, errorTexto, EMAIL_MAX } = require("../validaciones"); // importa errorId y errorFecha y errorHora y errorTelefono y errorTexto y EMAIL_MAX desde ../validaciones

const generarEmailProfesional = () => `prof_${Date.now()}_${Math.floor(Math.random() * 1000000)}@barberia.local`; // define generarEmailProfesional
const normalizarEmailOpcional = (email) => (email && String(email).trim() ? String(email).trim() : null); // define normalizarEmailOpcional
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/; // define EMAIL_REGEX
const errorEmailOpcional = (email) => { // define la función errorEmailOpcional
    if (email == null || (typeof email === "string" && !email.trim())) return null; // si se cumple la condición, devuelve el valor indicado
    if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) return "El mail del profesional no es válido."; // si se cumple la condición, entra al bloque
    if (email.trim().length > EMAIL_MAX) return `El mail no puede superar los ${EMAIL_MAX} caracteres.`; // si se cumple la condición, entra al bloque
    return null; // devuelve el valor indicado
}; // cierra la función

router.get("/profesionales", jwtMiddleware, async (req, res) => { // define la ruta GET /profesionales (con token)
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const incluirInactivos = req.query.incluirInactivos === "1"; // toma incluirInactivos de la consulta
    const queryBase = "SELECT idProfesional, LTRIM(RTRIM(nombre + ' ' + ISNULL(apellido, ''))) AS nombre, email, telefono, activo FROM Profesional"; // define queryBase
    const query = incluirInactivos ? `${queryBase} ORDER BY idProfesional` : `${queryBase} WHERE activo = 1 ORDER BY idProfesional`; // define query
    const result = await db.request().query(query); // guarda en result el resultado de la operación
    res.json(result.recordset); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al obtener profesionales." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.post("/profesionales", jwtMiddleware, requireAdmin, async (req, res) => { // define la ruta POST /profesionales (solo admin)
  const { nombre, apellido, email, telefono } = req.body; // toma los campos indicados del cuerpo
  const errNombre = errorTexto(nombre, 100, "El nombre del profesional"); // valida y guarda el error en errNombre
  if (errNombre) return res.status(400).json({ error: errNombre }); // si se cumple, devuelve 400 con el error de validación
  const errApellido = errorTexto(apellido, 100, "El apellido", { opcional: true }); // valida y guarda el error en errApellido
  if (errApellido) return res.status(400).json({ error: errApellido }); // si se cumple, devuelve 400 con el error de validación
  const errEmail = errorEmailOpcional(email); // valida y guarda el error en errEmail
  if (errEmail) return res.status(400).json({ error: errEmail }); // si se cumple, devuelve 400 con el error de validación
  const errTelefono = errorTelefono(telefono); // valida y guarda el error en errTelefono
  if (errTelefono) return res.status(400).json({ error: errTelefono }); // si se cumple, devuelve 400 con el error de validación
  const telefonoFinal = telefono == null ? null : String(telefono).trim() || null; // define telefonoFinal
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const apellidoFinal = apellido && String(apellido).trim() ? String(apellido).trim() : null; // define apellidoFinal
    const emailFinal = normalizarEmailOpcional(email) || generarEmailProfesional(); // define emailFinal
    const result = await db.request() // guarda en result el resultado de la operación
      .input("nombre", sql.VarChar, String(nombre).trim()) // pasa el valor como parámetro nombre
      .input("apellido", sql.VarChar, apellidoFinal) // pasa el valor como parámetro apellido
      .input("email", sql.VarChar, emailFinal) // pasa el valor como parámetro email
      .input("telefono", sql.VarChar, telefonoFinal) // pasa el valor como parámetro telefono
      // ejecuta la consulta SQL que inserta el registro
      .query(`
        INSERT INTO Profesional (nombre, apellido, email, telefono) -- inserta el profesional nuevo
        OUTPUT INSERTED.idProfesional -- devuelve el id del profesional creado
        VALUES (@nombre, @apellido, @email, @telefono) -- carga los datos del profesional
      `); // cierra la consulta SQL
    res.status(201).json({ mensaje: "Profesional registrado.", idProfesional: result.recordset[0].idProfesional }); // responde devuelve 201 con el resultado creado
  } catch (error) { // si hay un error, lo maneja acá
    const violacionUnica = error?.number === 2627 || error?.number === 2601; // define violacionUnica
    if (violacionUnica) { // si el mail está repetido, devuelve conflicto
      return res.status(409).json({ error: "Ya existe un profesional con ese mail. Usá otro o dejá el mail vacío." }); // devuelve devuelve 409 por conflicto
    } // cierra el bloque
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al registrar profesional." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.delete("/profesionales/:id", jwtMiddleware, requireAdmin, async (req, res) => { // define la ruta DELETE /profesionales/:id (solo admin)
  const errId = errorId(req.params.id); // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId }); // si se cumple, devuelve 400 con el error de validación
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const result = await db.request() // guarda en result el resultado de la operación
      .input("id", sql.Int, req.params.id) // pasa el valor como parámetro id
      .query("UPDATE Profesional SET activo = 0 WHERE idProfesional = @id"); // ejecuta la consulta que actualiza los datos
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Profesional no encontrado." }); // si no encontró al profesional, devuelve 404
    res.json({ mensaje: "Profesional dado de baja." }); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al dar de baja profesional." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.patch("/profesionales/:id", jwtMiddleware, requireAdmin, async (req, res) => { // define la ruta PATCH /profesionales/:id (solo admin)
  const errId = errorId(req.params.id); // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId }); // si se cumple, devuelve 400 con el error de validación
  if (req.body.nombre !== undefined) { // si se cumple la condición, entra al bloque
    const err = errorTexto(req.body.nombre, 100, "El nombre del profesional"); // valida y guarda el error en err
    if (err) return res.status(400).json({ error: err }); // si se cumple, devuelve 400 con el error de validación
  } // cierra el bloque
  if (req.body.apellido !== undefined) { // si se cumple la condición, entra al bloque
    const err = errorTexto(req.body.apellido, 100, "El apellido", { opcional: true }); // valida y guarda el error en err
    if (err) return res.status(400).json({ error: err }); // si se cumple, devuelve 400 con el error de validación
  } // cierra el bloque
  if (req.body.email !== undefined) { // si se cumple la condición, entra al bloque
    const err = errorEmailOpcional(req.body.email); // valida y guarda el error en err
    if (err) return res.status(400).json({ error: err }); // si se cumple, devuelve 400 con el error de validación
  } // cierra el bloque
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const id = req.params.id; // toma id de los parámetros de la URL
    const set = []; // define set
    const reqPatch = db.request().input("id", sql.Int, id); // define reqPatch

    if (req.body.nombre !== undefined) { // si se cumple la condición, entra al bloque
      set.push("nombre = @nombre"); // agrega el campo a la lista de cambios
      reqPatch.input("nombre", sql.VarChar, String(req.body.nombre).trim()); // pasa el valor como parámetro nombre
    } // cierra el bloque
    if (req.body.apellido !== undefined) { // si se cumple la condición, entra al bloque
      set.push("apellido = @apellido"); // agrega el campo a la lista de cambios
      reqPatch.input("apellido", sql.VarChar, req.body.apellido && String(req.body.apellido).trim() ? String(req.body.apellido).trim() : null); // pasa el valor como parámetro apellido
    } // cierra el bloque
    if (req.body.telefono !== undefined) { // si se cumple la condición, entra al bloque
      const errTelefono = errorTelefono(req.body.telefono); // valida y guarda el error en errTelefono
      if (errTelefono) return res.status(400).json({ error: errTelefono }); // si se cumple, devuelve 400 con el error de validación
      set.push("telefono = @telefono"); // agrega el campo a la lista de cambios
      reqPatch.input("telefono", sql.VarChar, req.body.telefono == null ? null : String(req.body.telefono).trim() || null); // pasa el valor como parámetro telefono
    } // cierra el bloque
    if (req.body.email !== undefined) { // si se cumple la condición, entra al bloque
      const cur = await db.request() // guarda en cur el resultado de la operación
        .input("id", sql.Int, id) // pasa el valor como parámetro id
        .query("SELECT email FROM Profesional WHERE idProfesional = @id"); // ejecuta la consulta que busca los datos
      const emailActual = cur.recordset[0]?.email; // toma el primer registro y lo guarda en emailActual
      const emailFinal = normalizarEmailOpcional(req.body.email) || (emailActual && String(emailActual).trim()) || generarEmailProfesional(); // toma emailFinal del cuerpo de la request
      set.push("email = @email"); // agrega el campo a la lista de cambios
      reqPatch.input("email", sql.VarChar, emailFinal); // pasa el valor como parámetro email
    } // cierra el bloque
    if (typeof req.body.activo === "boolean") { // si se cumple la condición, entra al bloque
      set.push("activo = @activo"); // agrega el campo a la lista de cambios
      reqPatch.input("activo", sql.Bit, req.body.activo ? 1 : 0); // pasa el valor como parámetro activo
    } // cierra el bloque

    if (set.length === 0) return res.status(400).json({ error: "No hay campos para actualizar." }); // si no hay campos, devuelve 400
    const result = await reqPatch.query(`UPDATE Profesional SET ${set.join(", ")} WHERE idProfesional = @id`); // guarda en result el resultado de la operación
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Profesional no encontrado." }); // si no encontró al profesional, devuelve 404
    res.json({ mensaje: "Profesional actualizado." }); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    if (error?.number === 2627 || error?.number === 2601) { // si es error de duplicado, el mail ya existe
      return res.status(409).json({ error: "Ya existe un profesional con ese mail." }); // devuelve devuelve 409 por conflicto
    } // cierra el bloque
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al actualizar profesional." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.get("/horarios", jwtMiddleware, async (req, res) => { // define la ruta GET /horarios (con token)
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const result = await db.request() // guarda en result el resultado de la operación
      // ejecuta la consulta SQL que busca los datos
      .query(`
        SELECT idProfesional, diaSemana, -- trae el profesional y el día de la semana
               CONVERT(varchar(5), horaEntrada, 108) AS horaEntrada, -- formatea la hora de entrada
               CONVERT(varchar(5), horaSalida, 108) AS horaSalida -- formatea la hora de salida
        FROM HorarioLaboral -- lee de la tabla HorarioLaboral
        WHERE horaEntrada IS NOT NULL AND horaSalida IS NOT NULL -- solo las franjas que tienen horas cargadas
      `); // cierra la consulta SQL
    res.json(result.recordset); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al obtener horarios." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.put("/profesionales/:id/horarios", jwtMiddleware, requireAdmin, async (req, res) => { // define la ruta PUT /profesionales/:id/horarios (solo admin)
  const errId = errorId(req.params.id); // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId }); // si se cumple, devuelve 400 con el error de validación
  const { horarios } = req.body; // toma los campos indicados del cuerpo
  if (!Array.isArray(horarios)) return res.status(400).json({ error: "Falta la lista de horarios." }); // si se cumple, devuelve 400 con el error de validación
  for (const h of horarios) { // recorre los elementos indicados
    const valorDia = h && h.diaSemana; // define valorDia
    const dia = typeof valorDia === "number" ? valorDia // toma el día si ya viene como número
      : (typeof valorDia === "string" && /^[0-6]$/.test(valorDia.trim()) ? Number(valorDia.trim()) : NaN); // si viene como texto, lo convierte a número del 0 al 6
    if (!Number.isInteger(dia) || dia < 0 || dia > 6) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "El día de la semana debe ser un número del 0 (domingo) al 6 (sábado)." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
    if (h.horaEntrada == null || h.horaSalida == null) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "Cada franja necesita horaEntrada y horaSalida." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
    const eEntrada = errorHora(h.horaEntrada); // valida y guarda el error en eEntrada
    if (eEntrada) return res.status(400).json({ error: `horaEntrada: ${eEntrada}` }); // si se cumple, devuelve 400 con el error de validación
    const eSalida = errorHora(h.horaSalida); // valida y guarda el error en eSalida
    if (eSalida) return res.status(400).json({ error: `horaSalida: ${eSalida}` }); // si se cumple, devuelve 400 con el error de validación
    if (h.horaSalida <= h.horaEntrada) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "La hora de salida tiene que ser posterior a la de entrada." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
  } // cierra el bloque
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const profesionalId = Number(req.params.id); // convierte el valor a número en profesionalId
    const existe = await new sql.Request(db) // guarda en existe el resultado de la operación
      .input("id", sql.Int, profesionalId) // pasa el valor como parámetro id
      .query("SELECT idProfesional FROM Profesional WHERE idProfesional = @id"); // ejecuta la consulta que busca los datos
    if (existe.recordset.length === 0) { // si se cumple la condición, entra al bloque
      return res.status(404).json({ error: "Profesional no encontrado." }); // devuelve devuelve 404 porque no lo encontró
    } // cierra el bloque
    const transaction = new sql.Transaction(db); // crea una transacción en transaction
    await transaction.begin(); // arranca la transacción
    try { // intenta ejecutar este bloque
      await new sql.Request(transaction) // espera a que termine la operación indicada
        .input("id", sql.Int, profesionalId) // pasa el valor como parámetro id
        .query("DELETE FROM HorarioLaboral WHERE idProfesional = @id"); // ejecuta la consulta que borra el registro

      if (horarios.length > 0) { // si hay horarios para guardar
        for (const h of horarios) { // recorre los elementos indicados
          await new sql.Request(transaction) // espera a que termine la operación indicada
            .input("idProfesional", sql.Int, profesionalId) // pasa el valor como parámetro idProfesional
            .input("diaSemana", sql.Int, Number(h.diaSemana)) // pasa el valor como parámetro diaSemana
            .input("horaEntrada", sql.VarChar, h.horaEntrada != null ? h.horaEntrada : null) // pasa el valor como parámetro horaEntrada
            .input("horaSalida", sql.VarChar, h.horaSalida != null ? h.horaSalida : null) // pasa el valor como parámetro horaSalida
            .query(`INSERT INTO HorarioLaboral (idProfesional, diaSemana, horaEntrada, horaSalida) VALUES (@idProfesional, @diaSemana, @horaEntrada, @horaSalida)`); // ejecuta la consulta que inserta el registro
        } // cierra el bloque
      } // cierra el bloque

      await transaction.commit(); // confirma los cambios de la transacción
      res.json({ mensaje: "Horarios actualizados." }); // responde con JSON
    } catch (error) { // si hay un error, lo maneja acá
      try { await transaction.rollback(); } catch {} // deshace la transacción si puede
      throw error; // lanza el error para manejarlo en el bloque superior
    } // cierra el bloque
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al actualizar horarios." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.get("/bloqueos", jwtMiddleware, async (req, res) => { // define la ruta GET /bloqueos (con token)
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const result = await db.request() // guarda en result el resultado de la operación
      // ejecuta la consulta SQL que busca los datos
      .query(`
        SELECT idProfesional, CONVERT(varchar(10), fecha, 23) AS fecha, hora -- trae los bloqueos con la fecha formateada
        FROM BloqueoHorario -- lee de la tabla BloqueoHorario
      `); // cierra la consulta SQL
    res.json(result.recordset); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al obtener bloqueos." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.post("/profesionales/:id/bloqueos", jwtMiddleware, requireAdmin, async (req, res) => { // define la ruta POST /profesionales/:id/bloqueos (solo admin)
  const errId = errorId(req.params.id); // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId }); // si se cumple, devuelve 400 con el error de validación
  const { fecha, slots } = req.body || {}; // toma los campos indicados del cuerpo
  const diaCompleto = req.body?.diaCompleto === true; // toma diaCompleto del cuerpo de la request
  if (!fecha) return res.status(400).json({ error: "Falta la fecha." }); // si se cumple, devuelve 400 con el error de validación
  const errFecha = errorFecha(fecha); // valida y guarda el error en errFecha
  if (errFecha) return res.status(400).json({ error: errFecha }); // si se cumple, devuelve 400 con el error de validación
  if (!diaCompleto && !Array.isArray(slots)) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: 'Mandá "diaCompleto": true para bloquear el día entero, o "slots": [] para desbloquearlo.' }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  if (Array.isArray(slots)) { // si se cumple la condición, entra al bloque
    for (const slot of slots) { // recorre los elementos indicados
      if (slot == null) continue;  // si el horario está vacío, lo salta
      const errHora = errorHora(slot); // valida y guarda el error en errHora
      if (errHora) return res.status(400).json({ error: `Horario inválido: ${errHora}` }); // si se cumple, devuelve 400 con el error de validación
    } // cierra el bloque
  } // cierra el bloque
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const existe = await new sql.Request(db) // guarda en existe el resultado de la operación
      .input("id", sql.Int, req.params.id) // pasa el valor como parámetro id
      .query("SELECT idProfesional FROM Profesional WHERE idProfesional = @id"); // ejecuta la consulta que busca los datos
    if (existe.recordset.length === 0) { // si se cumple la condición, entra al bloque
      return res.status(404).json({ error: "Profesional no encontrado." }); // devuelve devuelve 404 porque no lo encontró
    } // cierra el bloque
    const transaction = new sql.Transaction(db); // crea una transacción en transaction
    await transaction.begin(); // arranca la transacción
    try { // intenta ejecutar este bloque
      await new sql.Request(transaction) // espera a que termine la operación indicada
        .input("id", sql.Int, req.params.id) // pasa el valor como parámetro id
        .input("fecha", sql.Date, fecha) // pasa el valor como parámetro fecha
        .query("DELETE FROM BloqueoHorario WHERE idProfesional = @id AND fecha = @fecha"); // ejecuta la consulta que borra el registro

      if (diaCompleto) { // si pidieron bloquear el día entero
        await new sql.Request(transaction) // espera a que termine la operación indicada
          .input("id", sql.Int, req.params.id) // pasa el valor como parámetro id
          .input("fecha", sql.Date, fecha) // pasa el valor como parámetro fecha
          .query("INSERT INTO BloqueoHorario (idProfesional, fecha, hora) VALUES (@id, @fecha, NULL)"); // ejecuta la consulta que inserta el registro
      } // cierra el bloque
      else if (Array.isArray(slots)) { // si mandaron una lista de horarios
        for (const slot of slots) { // recorre los elementos indicados
          if (slot == null) continue; // si el horario está vacío, lo salta
          await new sql.Request(transaction) // espera a que termine la operación indicada
            .input("id", sql.Int, req.params.id) // pasa el valor como parámetro id
            .input("fecha", sql.Date, fecha) // pasa el valor como parámetro fecha
            .input("hora", sql.VarChar, slot) // pasa el valor como parámetro hora
            .query("INSERT INTO BloqueoHorario (idProfesional, fecha, hora) VALUES (@id, @fecha, @hora)"); // ejecuta la consulta que inserta el registro
        } // cierra el bloque
      } // cierra el bloque

      await transaction.commit(); // confirma los cambios de la transacción
      res.json({ mensaje: "Bloqueos actualizados." }); // responde con JSON
    } catch (error) { // si hay un error, lo maneja acá
      await transaction.rollback(); // deshace los cambios de la transacción
      throw error; // lanza el error para manejarlo en el bloque superior
    } // cierra el bloque
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al guardar bloqueos." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

module.exports = router; // exporta el enrutador con las rutas