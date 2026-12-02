const router = require("express").Router();

const { sql, getPool } = require("../conexion");
const { jwtMiddleware, requireAdmin } = require("../autenticacion");
const { errorId, errorFecha, errorHora, errorTelefono, errorNombre, EMAIL_MAX } = require("../validaciones");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;  // exige texto, una arroba y un punto en el dominio
const errorEmail = (email) => {  // devuelve el error del mail del profesional, o null si está bien
    if (email == null || (typeof email === "string" && !email.trim())) return "El mail del profesional es obligatorio.";  // ausente o vacío
    if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) return "El mail del profesional no es válido.";  // no es texto o no tiene formato de mail
    if (email.trim().length > EMAIL_MAX) return `El mail no puede superar los ${EMAIL_MAX} caracteres.`;  // supera el largo permitido
    return null;  // sin errores
};

router.get("/profesionales", jwtMiddleware, async (req, res) => {
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const incluirInactivos = req.query.incluirInactivos === "1";  // toma incluirInactivos de la consulta
    const queryBase = "SELECT idProfesional, LTRIM(RTRIM(nombre + ' ' + ISNULL(apellido, ''))) AS nombre, email, telefono, activo FROM Profesional";
    const query = incluirInactivos ? `${queryBase} ORDER BY idProfesional` : `${queryBase} WHERE activo = 1 ORDER BY idProfesional`;  // sin filtro de activos si se piden los inactivos
    const result = await db.request().query(query);
    res.json(result.recordset);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener profesionales." });  // responde devuelve 500 porque falló la operación
  }
});

router.post("/profesionales", jwtMiddleware, requireAdmin, async (req, res) => {
  const { nombre, apellido, email, telefono } = req.body;
  const errNombre = errorNombre(nombre, 100, "El nombre del profesional");  // valida y guarda el error en errNombre
  if (errNombre) return res.status(400).json({ error: errNombre });
  const errApellido = errorNombre(apellido, 100, "El apellido", { opcional: true });  // valida y guarda el error en errApellido
  if (errApellido) return res.status(400).json({ error: errApellido });
  const errEmail = errorEmail(email);
  if (errEmail) return res.status(400).json({ error: errEmail });
  const errTelefono = errorTelefono(telefono);  // valida y guarda el error en errTelefono
  if (errTelefono) return res.status(400).json({ error: errTelefono });
  const telefonoFinal = telefono == null ? null : String(telefono).trim() || null;  // normaliza el teléfono: texto sin espacios o null
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const apellidoFinal = apellido && String(apellido).trim() ? String(apellido).trim() : null;  // el apellido es opcional: vacío se guarda como null
    const emailFinal = String(email).trim();  // normaliza el mail antes de guardarlo
    const result = await db.request()
      .input("nombre", sql.VarChar, String(nombre).trim())  // pasa el valor como parámetro nombre
      .input("apellido", sql.VarChar, apellidoFinal)  // pasa el valor como parámetro apellido
      .input("email", sql.VarChar, emailFinal)  // pasa el valor como parámetro email
      .input("telefono", sql.VarChar, telefonoFinal)  // pasa el valor como parámetro telefono

      .query(`
        INSERT INTO Profesional (nombre, apellido, email, telefono)
        OUTPUT INSERTED.idProfesional
        VALUES (@nombre, @apellido, @email, @telefono)
      `);
    res.status(201).json({ mensaje: "Profesional registrado.", idProfesional: result.recordset[0].idProfesional });  // responde devuelve 201 con el resultado creado
  } catch (error) {
    const violacionUnica = error?.number === 2627 || error?.number === 2601;  // 2627/2601: la BD rechaza por clave única duplicada (mail repetido)
    if (violacionUnica) {  // si el mail está repetido, devuelve conflicto
      return res.status(409).json({ error: "Ya existe un profesional con ese mail. Usá otro." });
    }
    console.error(error);
    res.status(500).json({ error: "Error al registrar profesional." });  // responde devuelve 500 porque falló la operación
  }
});

router.delete("/profesionales/:id", jwtMiddleware, requireAdmin, async (req, res) => {
  const errId = errorId(req.params.id);  // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId });
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const result = await db.request()
      .input("id", sql.Int, req.params.id)  // pasa el valor como parámetro id
      .query("UPDATE Profesional SET activo = 0 WHERE idProfesional = @id");  // ejecuta la consulta que actualiza los datos
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Profesional no encontrado." });  // si no encontró al profesional, devuelve 404
    res.json({ mensaje: "Profesional dado de baja." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al dar de baja profesional." });  // responde devuelve 500 porque falló la operación
  }
});

router.patch("/profesionales/:id", jwtMiddleware, requireAdmin, async (req, res) => {
  const errId = errorId(req.params.id);  // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId });
  if (req.body.nombre !== undefined) {
    const err = errorNombre(req.body.nombre, 100, "El nombre del profesional");  // valida y guarda el error en err
    if (err) return res.status(400).json({ error: err });
  }
  if (req.body.apellido !== undefined) {
    const err = errorNombre(req.body.apellido, 100, "El apellido", { opcional: true });  // valida y guarda el error en err
    if (err) return res.status(400).json({ error: err });
  }
  if (req.body.email !== undefined) {
    const err = errorEmail(req.body.email);
    if (err) return res.status(400).json({ error: err });
  }
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const id = req.params.id;  // toma id de los parámetros de la URL
    const set = [];
    const reqPatch = db.request().input("id", sql.Int, id);

    if (req.body.nombre !== undefined) {
      set.push("nombre = @nombre");  // agrega el campo a la lista de cambios
      reqPatch.input("nombre", sql.VarChar, String(req.body.nombre).trim());  // pasa el valor como parámetro nombre
    }
    if (req.body.apellido !== undefined) {
      set.push("apellido = @apellido");  // agrega el campo a la lista de cambios
      const apellidoFinal = req.body.apellido && String(req.body.apellido).trim() ? String(req.body.apellido).trim() : null;
      reqPatch.input("apellido", sql.VarChar, apellidoFinal);
    }
    if (req.body.telefono !== undefined) {
      const errTelefono = errorTelefono(req.body.telefono);  // valida y guarda el error en errTelefono
      if (errTelefono) return res.status(400).json({ error: errTelefono });
      set.push("telefono = @telefono");  // agrega el campo a la lista de cambios
      const telefonoFinal = req.body.telefono == null ? null : String(req.body.telefono).trim() || null;
      reqPatch.input("telefono", sql.VarChar, telefonoFinal);
    }
    if (req.body.email !== undefined) {
      set.push("email = @email");  // agrega el campo a la lista de cambios
      reqPatch.input("email", sql.VarChar, String(req.body.email).trim());
    }
    if (typeof req.body.activo === "boolean") {
      set.push("activo = @activo");  // agrega el campo a la lista de cambios
      reqPatch.input("activo", sql.Bit, req.body.activo ? 1 : 0);  // pasa el valor como parámetro activo
    }

    if (set.length === 0) return res.status(400).json({ error: "No hay campos para actualizar." });  // si no hay campos, devuelve 400
    const result = await reqPatch.query(`UPDATE Profesional SET ${set.join(", ")} WHERE idProfesional = @id`);
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Profesional no encontrado." });  // si no encontró al profesional, devuelve 404
    res.json({ mensaje: "Profesional actualizado." });
  } catch (error) {
    if (error?.number === 2627 || error?.number === 2601) {  // si es error de duplicado, el mail ya existe
      return res.status(409).json({ error: "Ya existe un profesional con ese mail." });  // devuelve devuelve 409 por conflicto
    }
    console.error(error);
    res.status(500).json({ error: "Error al actualizar profesional." });  // responde devuelve 500 porque falló la operación
  }
});

router.get("/horarios", jwtMiddleware, async (req, res) => {
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const result = await db.request()

      .query(`
        SELECT idProfesional, diaSemana,
               CONVERT(varchar(5), horaEntrada, 108) AS horaEntrada,
               CONVERT(varchar(5), horaSalida, 108) AS horaSalida
        FROM HorarioLaboral
        WHERE horaEntrada IS NOT NULL AND horaSalida IS NOT NULL
      `);
    res.json(result.recordset);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener horarios." });  // responde devuelve 500 porque falló la operación
  }
});

router.put("/profesionales/:id/horarios", jwtMiddleware, requireAdmin, async (req, res) => {  // actualiza los horarios del profesional
  const errId = errorId(req.params.id);  // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId });  // si el id no sirve, devuelve 400
  const { horarios } = req.body;  // toma la lista de horarios del body
  if (!Array.isArray(horarios)) return res.status(400).json({ error: "Falta la lista de horarios." });  // si no es un array, devuelve 400
  for (const h of horarios) {  // recorre cada franja para validarla
    const valorDia = h && h.diaSemana;  // toma el día de la franja
    const dia = typeof valorDia === "number" ? valorDia  // si el día vino como número, lo usa tal cual
      : (typeof valorDia === "string" && /^[0-6]$/.test(valorDia.trim()) ? Number(valorDia.trim()) : NaN);  // si viene como texto "0" a "6", lo convierte; si no, inválido
    if (!Number.isInteger(dia) || dia < 0 || dia > 6) {  // si el día no es válido
      return res.status(400).json({ error: "El día de la semana debe ser un número del 0 (domingo) al 6 (sábado)." });  // devuelve devuelve 400 con el error de validación
    }
    if (h.horaEntrada == null || h.horaSalida == null) {  // si falta alguna hora
      return res.status(400).json({ error: "Cada franja necesita horaEntrada y horaSalida." });  // devuelve devuelve 400 con el error de validación
    }
    const eEntrada = errorHora(h.horaEntrada);  // valida y guarda el error en eEntrada
    if (eEntrada) return res.status(400).json({ error: `horaEntrada: ${eEntrada}` });  // si la entrada es inválida, devuelve 400
    const eSalida = errorHora(h.horaSalida);  // valida y guarda el error en eSalida
    if (eSalida) return res.status(400).json({ error: `horaSalida: ${eSalida}` });  // si la salida es inválida, devuelve 400
    if (h.horaSalida <= h.horaEntrada) {  // si la salida no es posterior
      return res.status(400).json({ error: "La hora de salida tiene que ser posterior a la de entrada." });  // devuelve devuelve 400 con el error de validación
    }
  }
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const profesionalId = Number(req.params.id);  // pasa el id de la URL a número
    const existe = await new sql.Request(db)  // crea una consulta fuera de la transacción
      .input("id", sql.Int, profesionalId)  // pasa el valor como parámetro id
      .query("SELECT idProfesional FROM Profesional WHERE idProfesional = @id");  // ejecuta la consulta que busca los datos
    if (existe.recordset.length === 0) {  // si no encontró el profesional
      return res.status(404).json({ error: "Profesional no encontrado." });  // devuelve devuelve 404 porque no lo encontró
    }
    const transaction = new sql.Transaction(db);  // crea una transacción en transaction
    await transaction.begin();  // arranca la transacción
    try {
      await new sql.Request(transaction)  // crea una consulta dentro de la transacción
        .input("id", sql.Int, profesionalId)  // pasa el valor como parámetro id
        .query("DELETE FROM HorarioLaboral WHERE idProfesional = @id");  // ejecuta la consulta que borra el registro

      if (horarios.length > 0) {  // si hay horarios para guardar
        for (const h of horarios) {  // recorre cada horario
          const entrada = h.horaEntrada != null ? h.horaEntrada : null;  // toma la hora de entrada o null
          const salida = h.horaSalida != null ? h.horaSalida : null;  // toma la hora de salida o null
          await new sql.Request(transaction)  // crea una consulta dentro de la transacción
            .input("idProfesional", sql.Int, profesionalId)  // pasa el valor como parámetro idProfesional
            .input("diaSemana", sql.Int, Number(h.diaSemana))  // pasa el valor como parámetro diaSemana
            .input("horaEntrada", sql.VarChar, entrada)  // pasa el valor como parámetro horaEntrada
            .input("horaSalida", sql.VarChar, salida)  // pasa el valor como parámetro horaSalida
            .query(`INSERT INTO HorarioLaboral (idProfesional, diaSemana, horaEntrada, horaSalida) VALUES (@idProfesional, @diaSemana, @horaEntrada, @horaSalida)`);  // ejecuta la consulta que inserta el registro
        }
      }

      await transaction.commit();  // confirma los cambios de la transacción
      res.json({ mensaje: "Horarios actualizados." });  // responde que se actualizaron los horarios
    } catch (error) {
      try { await transaction.rollback(); } catch {}  // deshace la transacción si puede
      throw error;  // lanza el error para manejarlo en el bloque superior
    }
  } catch (error) {
    console.error(error);  // muestra el error en consola
    res.status(500).json({ error: "Error al actualizar horarios." });  // responde devuelve 500 porque falló la operación
  }
});

router.get("/bloqueos", jwtMiddleware, async (req, res) => {
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const result = await db.request()

      .query(`
        SELECT idProfesional, CONVERT(varchar(10), fecha, 23) AS fecha, hora
        FROM BloqueoHorario
      `);
    res.json(result.recordset);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener bloqueos." });  // responde devuelve 500 porque falló la operación
  }
});

router.post("/profesionales/:id/bloqueos", jwtMiddleware, requireAdmin, async (req, res) => {
  const errId = errorId(req.params.id);  // valida y guarda el error en errId
  if (errId) return res.status(400).json({ error: errId });
  const { fecha, slots } = req.body || {};
  const diaCompleto = req.body?.diaCompleto === true;  // toma diaCompleto del cuerpo de la request
  if (!fecha) return res.status(400).json({ error: "Falta la fecha." });
  const errFecha = errorFecha(fecha);  // valida y guarda el error en errFecha
  if (errFecha) return res.status(400).json({ error: errFecha });
  if (!diaCompleto && !Array.isArray(slots)) {
    return res.status(400).json({ error: 'Mandá "diaCompleto": true para bloquear el día entero, o "slots": [] para desbloquearlo.' });  // devuelve devuelve 400 con el error de validación
  }
  if (Array.isArray(slots)) {
    for (const slot of slots) {
      if (slot == null) continue;  // si el horario está vacío, lo salta
      const errHora = errorHora(slot);  // valida y guarda el error en errHora
      if (errHora) return res.status(400).json({ error: `Horario inválido: ${errHora}` });
    }
  }
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const existe = await new sql.Request(db)
      .input("id", sql.Int, req.params.id)  // pasa el valor como parámetro id
      .query("SELECT idProfesional FROM Profesional WHERE idProfesional = @id");  // ejecuta la consulta que busca los datos
    if (existe.recordset.length === 0) {
      return res.status(404).json({ error: "Profesional no encontrado." });  // devuelve devuelve 404 porque no lo encontró
    }
    const transaction = new sql.Transaction(db);  // crea una transacción en transaction
    await transaction.begin();  // arranca la transacción
    try {
      await new sql.Request(transaction)  // espera a que termine la operación indicada
        .input("id", sql.Int, req.params.id)  // pasa el valor como parámetro id
        .input("fecha", sql.Date, fecha)  // pasa el valor como parámetro fecha
        .query("DELETE FROM BloqueoHorario WHERE idProfesional = @id AND fecha = @fecha");  // ejecuta la consulta que borra el registro

      if (diaCompleto) {  // si pidieron bloquear el día entero
        await new sql.Request(transaction)  // espera a que termine la operación indicada
          .input("id", sql.Int, req.params.id)  // pasa el valor como parámetro id
          .input("fecha", sql.Date, fecha)  // pasa el valor como parámetro fecha
          .query("INSERT INTO BloqueoHorario (idProfesional, fecha, hora) VALUES (@id, @fecha, NULL)");  // ejecuta la consulta que inserta el registro
      }
      else if (Array.isArray(slots)) {  // si mandaron una lista de horarios
        for (const slot of slots) {
          if (slot == null) continue;  // si el horario está vacío, lo salta
          await new sql.Request(transaction)  // espera a que termine la operación indicada
            .input("id", sql.Int, req.params.id)  // pasa el valor como parámetro id
            .input("fecha", sql.Date, fecha)  // pasa el valor como parámetro fecha
            .input("hora", sql.VarChar, slot)  // pasa el valor como parámetro hora
            .query("INSERT INTO BloqueoHorario (idProfesional, fecha, hora) VALUES (@id, @fecha, @hora)");  // ejecuta la consulta que inserta el registro
        }
      }

      await transaction.commit();  // confirma los cambios de la transacción
      res.json({ mensaje: "Bloqueos actualizados." });
    } catch (error) {
      await transaction.rollback();  // deshace los cambios de la transacción
      throw error;  // lanza el error para manejarlo en el bloque superior
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al guardar bloqueos." });  // responde devuelve 500 porque falló la operación
  }
});

module.exports = router;  // exporta el enrutador con las rutas