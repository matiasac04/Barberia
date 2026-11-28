const router = require("express").Router();

// `sql` aporta los tipos (Int, VarChar, Date, Bit...) y `getPool()` la conexión
// compartida; esta última se usa mucho acá porque hay dos transacciones.
const { sql, getPool } = require("../conexion");
// jwtMiddleware valida el token y requireAdmin el rol admin en las escrituras.
const { jwtMiddleware, requireAdmin } = require("../autenticacion");
// Helpers de formato reutilizados: errorHora valida 'HH:MM' y errorFecha
// 'AAAA-MM-DD' antes de que el dato llegue a la base.
const { errorId, errorFecha, errorHora, errorTelefono, errorTexto, EMAIL_MAX } = require("../validaciones");

const generarEmailProfesional = () => `prof_${Date.now()}_${Math.floor(Math.random() * 1000000)}@barberia.local`;
// normalizarEmailOpcional(): '' / null / undefined → null; si hay valor,
// lo recorta. Evita guardar strings vacíos que ensucian el UNIQUE.
const normalizarEmailOpcional = (email) => (email && String(email).trim() ? String(email).trim() : null);
// El email del profesional es opcional en la UI (se genera uno si falta), pero
// si viene tiene que ser un mail real y caber en VARCHAR(150).
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const errorEmailOpcional = (email) => {
    if (email == null || (typeof email === "string" && !email.trim())) return null;
    if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) return "El mail del profesional no es válido.";
    if (email.trim().length > EMAIL_MAX) return `El mail no puede superar los ${EMAIL_MAX} caracteres.`;
    return null;
};

router.get("/profesionales", jwtMiddleware, async (req, res) => {
  try {
    const db = await getPool();
    // El query param es texto, así que se compara contra "1" exacto:
    // ?incluirInactivos=1 habilita ver también las bajas.
    const incluirInactivos = req.query.incluirInactivos === "1";
    const queryBase = "SELECT idProfesional, LTRIM(RTRIM(nombre + ' ' + ISNULL(apellido, ''))) AS nombre, email, telefono, activo FROM Profesional";
    // Misma consulta, dos variantes: para el turnero solo las activas
    // (activo = 1); para el panel admin, todas.
    const query = incluirInactivos ? `${queryBase} ORDER BY idProfesional` : `${queryBase} WHERE activo = 1 ORDER BY idProfesional`;
    const result = await db.request().query(query);
    res.json(result.recordset);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener profesionales." });
  }
});

// POST /profesionales — alta (solo admin). Solo el nombre es obligatorio;
// apellido/telefono pueden ir vacíos, y el email se genera si no viene.
router.post("/profesionales", jwtMiddleware, requireAdmin, async (req, res) => {
  const { nombre, apellido, email, telefono } = req.body;
  // Solo el nombre es obligatorio; además se exige que no sea solo espacios
  // (trim), porque un "   " pasaría el !nombre y ensuciaría la tabla.
  const errNombre = errorTexto(nombre, 100, "El nombre del profesional");
  if (errNombre) return res.status(400).json({ error: errNombre });
  const errApellido = errorTexto(apellido, 100, "El apellido", { opcional: true });
  if (errApellido) return res.status(400).json({ error: errApellido });
  const errEmail = errorEmailOpcional(email);
  if (errEmail) return res.status(400).json({ error: errEmail });
  // Teléfono opcional, pero si viene solo puede tener dígitos.
  const errTelefono = errorTelefono(telefono);
  if (errTelefono) return res.status(400).json({ error: errTelefono });
  const telefonoFinal = telefono == null ? null : String(telefono).trim() || null;
  try {
    const db = await getPool();
    // Apellido vacío o con espacios → null (mejor null que "" para que el
    // ISNULL del GET lo maneje bien).
    const apellidoFinal = apellido && String(apellido).trim() ? String(apellido).trim() : null;
    // Si no hay email → generado. Si hay → el que cargó el admin.
    const emailFinal = normalizarEmailOpcional(email) || generarEmailProfesional();
    // telefonoFinal: vacío se guarda NULL (no "") y ya viene sin espacios.
    const result = await db.request()
      .input("nombre", sql.VarChar, String(nombre).trim())
      .input("apellido", sql.VarChar, apellidoFinal)
      .input("email", sql.VarChar, emailFinal)
      .input("telefono", sql.VarChar, telefonoFinal)
      .query(`
        INSERT INTO Profesional (nombre, apellido, email, telefono)
        OUTPUT INSERTED.idProfesional
        VALUES (@nombre, @apellido, @email, @telefono)
      `);
    // 201 + id nuevo: el panel admin lo usa para refrescar la lista.
    res.status(201).json({ mensaje: "Profesional registrado.", idProfesional: result.recordset[0].idProfesional });
  } catch (error) {
    // OJO: 2627/2601 = email repetido (UNIQUE) → 409.
    const violacionUnica = error?.number === 2627 || error?.number === 2601;
    if (violacionUnica) {
      return res.status(409).json({ error: "Ya existe un profesional con ese mail. Usá otro o dejá el mail vacío." });
    }
    console.error(error);
    res.status(500).json({ error: "Error al registrar profesional." });
  }
});

// DELETE /profesionales/:id — BAJA LÓGICA (solo admin): activo = 0.
// No borra la fila (ver el punto 1 de la cabecera).
router.delete("/profesionales/:id", jwtMiddleware, requireAdmin, async (req, res) => {
  const errId = errorId(req.params.id);
  if (errId) return res.status(400).json({ error: errId });
  try {
    const db = await getPool();
    // El "DELETE" en realidad es un UPDATE de la bandera activo: nunca se borra
    // la fila (los turnos viejos siguen apuntando a ella por FK).
    const result = await db.request()
      .input("id", sql.Int, req.params.id)
      .query("UPDATE Profesional SET activo = 0 WHERE idProfesional = @id");
    // 0 filas afectadas = el id no existía (o ya estaba de baja): 404.
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Profesional no encontrado." });
    res.json({ mensaje: "Profesional dado de baja." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al dar de baja profesional." });
  }
});

router.patch("/profesionales/:id", jwtMiddleware, requireAdmin, async (req, res) => {
  const errId = errorId(req.params.id);
  if (errId) return res.status(400).json({ error: errId });
  // Mismos topes que en el alta: sin ellos un nombre largo revienta el UPDATE
  // en SQL con un 500 en vez de un 400 entendible.
  if (req.body.nombre !== undefined) {
    const err = errorTexto(req.body.nombre, 100, "El nombre del profesional");
    if (err) return res.status(400).json({ error: err });
  }
  if (req.body.apellido !== undefined) {
    const err = errorTexto(req.body.apellido, 100, "El apellido", { opcional: true });
    if (err) return res.status(400).json({ error: err });
  }
  if (req.body.email !== undefined) {
    const err = errorEmailOpcional(req.body.email);
    if (err) return res.status(400).json({ error: err });
  }
  try {
    const db = await getPool();
    // El id de la URL se convierte a Number y viaja como sql.Int en cada
    // fragmento del SET dinámico.
    const id = req.params.id;
    const set = [];
    const reqPatch = db.request().input("id", sql.Int, id);

    // Mismo patrón que PATCH /servicios: cada campo se agrega al SET solo si
    // llegó definido en el body. Si no, el UPDATE no lo toca.
    if (req.body.nombre !== undefined) {
      set.push("nombre = @nombre");
      reqPatch.input("nombre", sql.VarChar, String(req.body.nombre).trim());
    }
    if (req.body.apellido !== undefined) {
      // Igual que en el POST: apellido vacío/spacios → null, no "".
      set.push("apellido = @apellido");
      reqPatch.input("apellido", sql.VarChar, req.body.apellido && String(req.body.apellido).trim() ? String(req.body.apellido).trim() : null);
    }
    if (req.body.telefono !== undefined) {
      // Teléfono opcional, pero si viene solo puede tener dígitos. Vacío → NULL.
      const errTelefono = errorTelefono(req.body.telefono);
      if (errTelefono) return res.status(400).json({ error: errTelefono });
      set.push("telefono = @telefono");
      reqPatch.input("telefono", sql.VarChar, req.body.telefono == null ? null : String(req.body.telefono).trim() || null);
    }
    if (req.body.email !== undefined) {
      const cur = await db.request()
        .input("id", sql.Int, id)
        .query("SELECT email FROM Profesional WHERE idProfesional = @id");
      // El "||" encadenado prueba en orden: mail nuevo → mail actual → uno
      // generado. Nunca queda null.
      const emailActual = cur.recordset[0]?.email;
      // OJO: el email nunca queda NULL: nuevo → actual → generado.
      const emailFinal = normalizarEmailOpcional(req.body.email) || (emailActual && String(emailActual).trim()) || generarEmailProfesional();
      set.push("email = @email");
      reqPatch.input("email", sql.VarChar, emailFinal);
    }
    // activo llega como boolean (del interruptor del admin) → se guarda como BIT.
    // El typeof filtra valores raros (un string "false" no debería pasar por acá).
    if (typeof req.body.activo === "boolean") {
      set.push("activo = @activo");
      // sql.Bit convierte el boolean a 0/1, que es lo que guarda la columna BIT.
      reqPatch.input("activo", sql.Bit, req.body.activo ? 1 : 0);
    }

    // Si ninguno de los if agregó nada, no hay UPDATE que hacer (evita una
    // query inválida con SET vacío).
    if (set.length === 0) return res.status(400).json({ error: "No hay campos para actualizar." });
    // Igual que en servicios: el único texto interpolado son columnas
    // hardcodeadas; los valores van como parámetros.
    const result = await reqPatch.query(`UPDATE Profesional SET ${set.join(", ")} WHERE idProfesional = @id`);
    if (result.rowsAffected[0] === 0) return res.status(404).json({ error: "Profesional no encontrado." });
    res.json({ mensaje: "Profesional actualizado." });
  } catch (error) {
    // El email es UNIQUE: repetirlo es conflicto, no error interno.
    if (error?.number === 2627 || error?.number === 2601) {
      return res.status(409).json({ error: "Ya existe un profesional con ese mail." });
    }
    console.error(error);
    res.status(500).json({ error: "Error al actualizar profesional." });
  }
});

router.get("/horarios", jwtMiddleware, async (req, res) => {
  try {
    const db = await getPool();
    // El WHERE filtra las franjas incompletas: una fila sin entrada o sin
    // salida no sirve para calcular disponibilidad, así que ni se devuelve.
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
    res.status(500).json({ error: "Error al obtener horarios." });
  }
});

router.put("/profesionales/:id/horarios", jwtMiddleware, requireAdmin, async (req, res) => {
  const errId = errorId(req.params.id);
  if (errId) return res.status(400).json({ error: errId });
  const { horarios } = req.body;
  // Tiene que ser un array: si no, no hay forma de reemplazar nada.
  if (!Array.isArray(horarios)) return res.status(400).json({ error: "Falta la lista de horarios." });
  for (const h of horarios) {
    const valorDia = h && h.diaSemana;
    const dia = typeof valorDia === "number" ? valorDia
      : (typeof valorDia === "string" && /^[0-6]$/.test(valorDia.trim()) ? Number(valorDia.trim()) : NaN);
    if (!Number.isInteger(dia) || dia < 0 || dia > 6) {
      return res.status(400).json({ error: "El día de la semana debe ser un número del 0 (domingo) al 6 (sábado)." });
    }
    // CK_Horario_Rango de la BD exige AMBAS horas: null llegaba al INSERT y
    // terminaba en 500. Una franja incompleta se rechaza antes de borrar.
    if (h.horaEntrada == null || h.horaSalida == null) {
      return res.status(400).json({ error: "Cada franja necesita horaEntrada y horaSalida." });
    }
    const eEntrada = errorHora(h.horaEntrada);
    if (eEntrada) return res.status(400).json({ error: `horaEntrada: ${eEntrada}` });
    const eSalida = errorHora(h.horaSalida);
    if (eSalida) return res.status(400).json({ error: `horaSalida: ${eSalida}` });
    // OJO: franja invertida se guarda invisible; se rechaza antes de borrar.
    if (h.horaSalida <= h.horaEntrada) {
      return res.status(400).json({ error: "La hora de salida tiene que ser posterior a la de entrada." });
    }
  }
  try {
    const db = await getPool();
    // El id llega como string: Number() lo convierte y se reusa (como número)
    // en todas las consultas de la transacción.
    const profesionalId = Number(req.params.id);
    // OJO: verificar existencia antes de abrir la transacción (antes respondía 200).
    const existe = await new sql.Request(db)
      .input("id", sql.Int, profesionalId)
      .query("SELECT idProfesional FROM Profesional WHERE idProfesional = @id");
    if (existe.recordset.length === 0) {
      return res.status(404).json({ error: "Profesional no encontrado." });
    }
    const transaction = new sql.Transaction(db);
    // Arranca la transacción: desde acá los DELETE/INSERT quedan pendientes
    // hasta el commit (o se deshacen con rollback si algo falla).
    await transaction.begin();
    try {
      // Paso 1: borrar el horario anterior de este profesional.
      // El WHERE es por idProfesional, así se limpia todo su horario de una.
      await new sql.Request(transaction)
        .input("id", sql.Int, profesionalId)
        .query("DELETE FROM HorarioLaboral WHERE idProfesional = @id");

      // Paso 2: insertar el nuevo (si viene lista; si viene vacía = "no trabaja").
      // Un array vacío NO es error: significa "borrá todo y no pongas nada".
      if (horarios.length > 0) {
        for (const h of horarios) {
          // Cada insert usa la MISMA transacción (new sql.Request(transaction)),
          // por eso forma parte del mismo bloque atómico.
          await new sql.Request(transaction)
            .input("idProfesional", sql.Int, profesionalId)
            .input("diaSemana", sql.Int, Number(h.diaSemana))
            .input("horaEntrada", sql.VarChar, h.horaEntrada != null ? h.horaEntrada : null)
            .input("horaSalida", sql.VarChar, h.horaSalida != null ? h.horaSalida : null)
            .query(`INSERT INTO HorarioLaboral (idProfesional, diaSemana, horaEntrada, horaSalida) VALUES (@idProfesional, @diaSemana, @horaEntrada, @horaSalida)`);
        }
      }

      await transaction.commit();
      res.json({ mensaje: "Horarios actualizados." });
    } catch (error) {
      try { await transaction.rollback(); } catch {}
      throw error;
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al actualizar horarios." });
  }
});

router.get("/bloqueos", jwtMiddleware, async (req, res) => {
  try {
    const db = await getPool();
    const result = await db.request()
      .query(`
        SELECT idProfesional, CONVERT(varchar(10), fecha, 23) AS fecha, hora
        FROM BloqueoHorario
      `);
    res.json(result.recordset);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al obtener bloqueos." });
  }
});

router.post("/profesionales/:id/bloqueos", jwtMiddleware, requireAdmin, async (req, res) => {
  const errId = errorId(req.params.id);
  if (errId) return res.status(400).json({ error: errId });
  // "|| {}" evita un TypeError si el body llegó vacío: así fecha queda
  // undefined y salta el 400 de la línea de abajo en vez de romper.
  const { fecha, slots } = req.body || {};
  // Solo el boolean true bloquea el día entero. Antes "false" o "0" se
  // tomaban como verdaderos por truthiness y cerraban el día sin querer.
  const diaCompleto = req.body?.diaCompleto === true;
  if (!fecha) return res.status(400).json({ error: "Falta la fecha." });
  // errorFecha exige 'AAAA-MM-DD'; se valida antes de usarla en el DELETE.
  const errFecha = errorFecha(fecha);
  if (errFecha) return res.status(400).json({ error: errFecha });
  if (!diaCompleto && !Array.isArray(slots)) {
    return res.status(400).json({ error: 'Mandá "diaCompleto": true para bloquear el día entero, o "slots": [] para desbloquearlo.' });
  }
  if (Array.isArray(slots)) {
    for (const slot of slots) {
      // Un null NO se valida (continue): se saltea y no se inserta. Si se
      // insertara con hora NULL, se transformaría en "día entero bloqueado".
      if (slot == null) continue; // no bloquear nada (se traducía en "cerrar el día")
      const errHora = errorHora(slot);
      if (errHora) return res.status(400).json({ error: `Horario inválido: ${errHora}` });
    }
  }
  try {
    const db = await getPool();
    // OJO: verificar existencia antes de borrar los bloqueos del día.
    const existe = await new sql.Request(db)
      .input("id", sql.Int, req.params.id)
      .query("SELECT idProfesional FROM Profesional WHERE idProfesional = @id");
    if (existe.recordset.length === 0) {
      return res.status(404).json({ error: "Profesional no encontrado." });
    }
    const transaction = new sql.Transaction(db);
    await transaction.begin();
    try {
      await new sql.Request(transaction)
        .input("id", sql.Int, req.params.id)
        .input("fecha", sql.Date, fecha)
        .query("DELETE FROM BloqueoHorario WHERE idProfesional = @id AND fecha = @fecha");

      // Caso A: día completo → una sola fila con hora NULL ("cerrado todo").
      // Se manda el literal NULL en vez de @hora porque no hay valor de hora.
      if (diaCompleto) {
        await new sql.Request(transaction)
          .input("id", sql.Int, req.params.id)
          .input("fecha", sql.Date, fecha)
          .query("INSERT INTO BloqueoHorario (idProfesional, fecha, hora) VALUES (@id, @fecha, NULL)");
      }
      else if (Array.isArray(slots)) {
        for (const slot of slots) {
          if (slot == null) continue;
          await new sql.Request(transaction)
            .input("id", sql.Int, req.params.id)
            .input("fecha", sql.Date, fecha)
            .input("hora", sql.VarChar, slot)
            .query("INSERT INTO BloqueoHorario (idProfesional, fecha, hora) VALUES (@id, @fecha, @hora)");
        }
      }

      await transaction.commit();
      res.json({ mensaje: "Bloqueos actualizados." });
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al guardar bloqueos." });
  }
});

// Se monta sin prefijo en index.js; los paths de acá son los reales.
module.exports = router;