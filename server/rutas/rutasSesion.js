const router = require("express").Router(); // crea el enrutador de Express
const jwt = require("jsonwebtoken"); // importa la librería indicada
const bcrypt = require("bcryptjs"); // importa la librería indicada
const crypto = require("crypto"); // importa la librería indicada
const { OAuth2Client } = require("google-auth-library"); // importa OAuth2Client desde google-auth-library
const verificadorGoogle = new OAuth2Client(); // define verificadorGoogle
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID; // define GOOGLE_CLIENT_ID

const { sql, getPool } = require("../conexion"); // importa sql y getPool desde ../conexion
const { jwtMiddleware, JWT_SECRET } = require("../autenticacion"); // importa jwtMiddleware y JWT_SECRET desde ../autenticacion
const { errorPassword, errorTelefono, EMAIL_MAX } = require("../validaciones"); // importa errorPassword y errorTelefono y EMAIL_MAX desde ../validaciones
const { enviarMail, htmlRecuperacionPassword } = require("../mailer"); // importa enviarMail y htmlRecuperacionPassword desde ../mailer

const verificarPassword = async (passwordPlano, hash) => { // define la función verificarPassword
  if (!hash) return { ok: false, hash }; // si se cumple la condición, entra al bloque
  if (String(hash).startsWith("$2")) return { ok: await bcrypt.compare(passwordPlano, hash), hash }; // si se cumple la condición, entra al bloque
  const ok = passwordPlano === hash; // define ok
  return { ok, hash: ok ? await bcrypt.hash(passwordPlano, 10) : hash }; // devuelve el valor indicado
}; // cierra la función

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/; // define EMAIL_REGEX

const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex"); // define hashToken

const buscarClientePorEmail = (db, email) => db.request() // define buscarClientePorEmail
  .input("email", sql.VarChar, email) // pasa el valor como parámetro email
  .query("SELECT idCliente, nombre, apellido, telefono, password FROM Cliente WHERE email = @email") // ejecuta la consulta que busca los datos
  .then((resultado) => resultado.recordset[0]); // toma el primer registro del resultado

router.post("/registro", async (req, res) => { // define la ruta POST /registro
  const { nombre, apellido, email, telefono, password } = req.body; // toma los campos indicados del cuerpo
  if (!nombre || !apellido || !email || !password) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "Nombre, apellido, mail y contraseña son obligatorios." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const emailFinal = String(email).trim().toLowerCase(); // convierte el valor a texto en emailFinal

    if (!EMAIL_REGEX.test(emailFinal)) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "El mail ingresado no es válido." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
    if (emailFinal.length > EMAIL_MAX) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: `El mail no puede superar los ${EMAIL_MAX} caracteres.` }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque

    const errPass = errorPassword(password); // valida y guarda el error en errPass
    if (errPass) return res.status(400).json({ error: errPass }); // si se cumple, devuelve 400 con el error de validación

    if (String(nombre).length > 100 || String(apellido).length > 100) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "Nombre y apellido no pueden superar los 100 caracteres." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
    const errTelefono = errorTelefono(telefono); // valida y guarda el error en errTelefono
    if (errTelefono) return res.status(400).json({ error: errTelefono }); // si se cumple, devuelve 400 con el error de validación
    const telefonoFinal = telefono == null ? null : String(telefono).trim() || null; // define telefonoFinal

    const existe = await db.request() // guarda en existe el resultado de la operación
      .input("email", sql.VarChar, emailFinal) // pasa el valor como parámetro email
      .query("SELECT idCliente FROM Cliente WHERE email = @email"); // ejecuta la consulta que busca los datos
    if (existe.recordset.length > 0) { // si se cumple la condición, entra al bloque
      return res.status(409).json({ error: "Ya existe una cuenta con ese mail." }); // devuelve devuelve 409 por conflicto
    } // cierra el bloque

    const passwordHash = await bcrypt.hash(String(password), 10); // guarda en passwordHash el resultado de la operación
    const result = await db.request() // guarda en result el resultado de la operación
      .input("nombre", sql.VarChar, nombre) // pasa el valor como parámetro nombre
      .input("apellido", sql.VarChar, apellido) // pasa el valor como parámetro apellido
      .input("email", sql.VarChar, emailFinal) // pasa el valor como parámetro email
      .input("telefono", sql.VarChar, telefonoFinal) // pasa el valor como parámetro telefono
      .input("password", sql.VarChar, passwordHash) // pasa el valor como parámetro password
      // ejecuta la consulta SQL que inserta el registro
      .query(`
        INSERT INTO Cliente (nombre, apellido, email, telefono, password) -- inserta el cliente nuevo
        OUTPUT INSERTED.idCliente -- devuelve el id del cliente creado
        VALUES (@nombre, @apellido, @email, @telefono, @password) -- carga los datos del cliente
      `); // cierra la consulta SQL
    res.status(201).json({ mensaje: "Cliente registrado.", idCliente: result.recordset[0].idCliente }); // responde devuelve 201 con el resultado creado
  } catch (error) { // si hay un error, lo maneja acá
    if (error?.number === 2627 || error?.number === 2601) { // si es error de duplicado, el mail ya existe
      return res.status(409).json({ error: "Ya existe una cuenta con ese mail." }); // devuelve devuelve 409 por conflicto
    } // cierra el bloque
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al registrar cliente." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.post("/login", async (req, res) => { // define la ruta POST /login
  const authHeader = req.headers.authorization; // define authHeader

  if (!authHeader || !authHeader.startsWith("Basic ")) { // si se cumple la condición, entra al bloque
    return res.status(401).json({ error: "Se requiere autenticación básica (Basic Auth)." }); // devuelve devuelve 401 porque no está autorizado
  } // cierra el bloque

  const base64Credentials = authHeader.split(" ")[1]; // define base64Credentials
  const credentials = Buffer.from(base64Credentials, "base64").toString("utf-8"); // define credentials
  const colonIndex = credentials.indexOf(":"); // define colonIndex
  const userOrEmail = colonIndex === -1 ? credentials : credentials.slice(0, colonIndex); // define userOrEmail
  const password = colonIndex === -1 ? "" : credentials.slice(colonIndex + 1); // define password

  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD

    const adminRes = await db.request() // guarda en adminRes el resultado de la operación
      .input("usuario", sql.VarChar, userOrEmail) // pasa el valor como parámetro usuario
      .query("SELECT idAdmin, usuario, nombre, apellido, email, password FROM Administrador WHERE usuario = @usuario"); // ejecuta la consulta que busca los datos

    const admin = adminRes.recordset[0]; // toma el primer registro y lo guarda en admin
    if (admin) { // si se cumple la condición, entra al bloque
      const verif = await verificarPassword(password, admin.password); // guarda en verif el resultado de la operación
      if (verif.ok) { // si se cumple la condición, entra al bloque
        if (verif.hash !== admin.password) { // si se cumple la condición, entra al bloque
          await db.request() // espera a que termine la operación indicada
            .input("idAdmin", sql.Int, admin.idAdmin) // pasa el valor como parámetro idAdmin
            .input("hash", sql.VarChar, verif.hash) // pasa el valor como parámetro hash
            .query("UPDATE Administrador SET password = @hash WHERE idAdmin = @idAdmin"); // ejecuta la consulta que actualiza los datos
        } // cierra el bloque
        const token = jwt.sign( // firma el token JWT en token
          { idAdmin: admin.idAdmin, usuario: admin.usuario, nombre: admin.nombre, role: "admin" }, // ejecuta esta instrucción
          JWT_SECRET, // usa la clave secreta para firmar el token
          { expiresIn: "1h" } // define que el token vence en 1 hora
        ); // ejecuta esta instrucción
        return res.json({ // empieza la respuesta con JSON
          mensaje: "Login de administrador exitoso.", // define el campo indicado
          role: "admin", // indica que el usuario es administrador
          token, // incluye el token en la respuesta
          admin: { idAdmin: admin.idAdmin, usuario: admin.usuario, nombre: admin.nombre, apellido: admin.apellido, email: admin.email } // devuelve los datos del administrador
        }); // cierra la definición del bloque
      } // cierra el bloque
    } // cierra el bloque

    const result = await db.request() // guarda en result el resultado de la operación
      .input("email", sql.VarChar, String(userOrEmail).trim().toLowerCase()) // pasa el valor como parámetro email
      .query("SELECT idCliente, nombre, apellido, telefono, password FROM Cliente WHERE email = @email"); // ejecuta la consulta que busca los datos

    const clienteLogueado = result.recordset[0]; // toma el primer registro y lo guarda en clienteLogueado
    if (!clienteLogueado) { // si se cumple la condición, entra al bloque
      return res.status(401).json({ error: "Usuario/mail o contraseña incorrectos." }); // devuelve devuelve 401 porque no está autorizado
    } // cierra el bloque
    const verif = await verificarPassword(password, clienteLogueado.password); // guarda en verif el resultado de la operación
    if (!verif.ok) { // si se cumple la condición, entra al bloque
      return res.status(401).json({ error: "Usuario/mail o contraseña incorrectos." }); // devuelve devuelve 401 porque no está autorizado
    } // cierra el bloque
    if (verif.hash !== clienteLogueado.password) { // si se cumple la condición, entra al bloque
      await db.request() // espera a que termine la operación indicada
        .input("idCliente", sql.Int, clienteLogueado.idCliente) // pasa el valor como parámetro idCliente
        .input("hash", sql.VarChar, verif.hash) // pasa el valor como parámetro hash
        .query("UPDATE Cliente SET password = @hash WHERE idCliente = @idCliente"); // ejecuta la consulta que actualiza los datos
    } // cierra el bloque

    const token = jwt.sign( // firma el token JWT en token
      { idCliente: clienteLogueado.idCliente, nombre: clienteLogueado.nombre, role: "client" }, // ejecuta esta instrucción
      JWT_SECRET, // usa la clave secreta para firmar el token
      { expiresIn: "1h" } // define que el token vence en 1 hora
    ); // ejecuta esta instrucción

    const { idCliente, nombre, apellido, telefono } = clienteLogueado; // toma los campos indicados de clienteLogueado
    res.json({ // empieza la respuesta con JSON
      mensaje: "Login exitoso.", // define el campo indicado
      role: "client", // indica que el usuario es cliente
      token: token, // incluye el token en la respuesta
      cliente: { idCliente, nombre, apellido, telefono, email: String(userOrEmail).trim().toLowerCase() } // devuelve los datos del cliente
    }); // cierra la definición del bloque
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al iniciar sesión." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.post("/auth/google", async (req, res) => { // define la ruta POST /auth/google
  const credential = String(req.body?.credential ?? "").trim(); // convierte el valor a texto en credential

  if (!credential) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "Faltan los datos de Google. Volvé a intentar." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  if (!GOOGLE_CLIENT_ID) { // si se cumple la condición, entra al bloque
    return res.status(503).json({ error: "El acceso con Google no está configurado en el servidor." }); // devuelve devuelve 503 porque no está configurado
  } // cierra el bloque

  let perfil; // declara perfil para usarlo después
  try { // intenta ejecutar este bloque
    const ticket = await verificadorGoogle.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID }); // guarda en ticket el resultado de la operación
    perfil = ticket.getPayload(); // actualiza la variable indicada
  } catch (error) { // si hay un error, lo maneja acá
    console.error("Error al verificar el token de Google:", error.message); // muestra el error de verificación en consola
    return res.status(401).json({ error: "No se pudo verificar tu cuenta de Google. Volvé a intentar." }); // devuelve devuelve 401 porque no está autorizado
  } // cierra el bloque

  if (perfil.email_verified !== true || !perfil.email) { // si se cumple la condición, entra al bloque
    return res.status(401).json({ error: "Google no confirmó el mail de la cuenta." }); // devuelve devuelve 401 porque no está autorizado
  } // cierra el bloque

  const email = String(perfil.email).trim().toLowerCase(); // convierte el valor a texto en email
  if (!EMAIL_REGEX.test(email)) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: "El mail de Google no es válido." }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque
  if (email.length > EMAIL_MAX) { // si se cumple la condición, entra al bloque
    return res.status(400).json({ error: `El mail de Google no puede superar los ${EMAIL_MAX} caracteres.` }); // devuelve devuelve 400 con el error de validación
  } // cierra el bloque

  try { // intenta ejecutar este bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    let cliente = await buscarClientePorEmail(db, email); // declara cliente para usarlo después

    if (!cliente) { // si se cumple la condición, entra al bloque
      const passwordAleatoria = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10); // guarda en passwordAleatoria el resultado de la operación
      const nombre = String(perfil.given_name ?? "").trim().slice(0, 100) || "Usuario"; // convierte el valor a texto en nombre
      const apellido = String(perfil.family_name ?? "").trim().slice(0, 100) || "Google"; // convierte el valor a texto en apellido
      try { // intenta ejecutar este bloque
        const insertado = await db.request() // guarda en insertado el resultado de la operación
          .input("nombre", sql.VarChar, nombre) // pasa el valor como parámetro nombre
          .input("apellido", sql.VarChar, apellido) // pasa el valor como parámetro apellido
          .input("email", sql.VarChar, email) // pasa el valor como parámetro email
          .input("password", sql.VarChar, passwordAleatoria) // pasa el valor como parámetro password
          // ejecuta la consulta SQL que inserta el registro
          .query(`
            INSERT INTO Cliente (nombre, apellido, email, telefono, password) -- inserta el cliente nuevo
            OUTPUT INSERTED.idCliente -- devuelve el id del cliente creado
            VALUES (@nombre, @apellido, @email, NULL, @password) -- carga los datos del cliente de Google
          `); // cierra la consulta SQL
        cliente = { idCliente: insertado.recordset[0].idCliente, nombre, apellido, telefono: null }; // actualiza la variable indicada
      } catch (errorInsert) { // si falla el insert, lo revisa acá
        if (errorInsert.number !== 2627 && errorInsert.number !== 2601) throw errorInsert; // si no es duplicado, lanza el error
        cliente = await buscarClientePorEmail(db, email); // actualiza la variable indicada
      } // cierra el bloque
    } // cierra el bloque
    if (!cliente) { // si se cumple la condición, entra al bloque
      return res.status(500).json({ error: "No se pudo crear la cuenta de Google." }); // devuelve devuelve 500 porque falló la operación
    } // cierra el bloque

    const token = jwt.sign( // firma el token JWT en token
      { idCliente: cliente.idCliente, nombre: cliente.nombre, role: "client" }, // ejecuta esta instrucción
      JWT_SECRET, // usa la clave secreta para firmar el token
      { expiresIn: "1h" } // define que el token vence en 1 hora
    ); // ejecuta esta instrucción
    const { idCliente, nombre, apellido, telefono } = cliente; // toma los campos indicados de cliente
    return res.json({ // empieza la respuesta con JSON
      mensaje: "Login con Google exitoso.", // define el campo indicado
      role: "client", // indica que el usuario es cliente
      token, // incluye el token en la respuesta
      cliente: { idCliente, nombre, apellido, telefono, email }, // define el campo indicado
    }); // cierra la definición del bloque
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    return res.status(500).json({ error: "Error al iniciar sesión con Google." }); // devuelve devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.get("/verificar", jwtMiddleware, async (req, res) => { // define la ruta GET /verificar (con token)
  res.json({ valido: true, role: req.user.role ?? 'client', idCliente: req.user.idCliente ?? null, idAdmin: req.user.idAdmin ?? null }); // responde con JSON
}); // cierra la definición del bloque

router.post("/recuperar", async (req, res) => { // define la ruta POST /recuperar
  const mensaje = "Si el mail está registrado, te enviamos un link para restablecer tu contraseña."; // define mensaje
  try { // intenta ejecutar este bloque
    const emailFinal = String(req.body?.email ?? "").trim().toLowerCase(); // convierte el valor a texto en emailFinal
    if (!EMAIL_REGEX.test(emailFinal)) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "El mail ingresado no es válido." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
    if (emailFinal.length > EMAIL_MAX) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: `El mail no puede superar los ${EMAIL_MAX} caracteres.` }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const result = await db.request() // guarda en result el resultado de la operación
      .input("email", sql.VarChar, emailFinal) // pasa el valor como parámetro email
      .query("SELECT idCliente, nombre FROM Cliente WHERE email = @email"); // ejecuta la consulta que busca los datos
    const cliente = result.recordset[0]; // toma el primer registro y lo guarda en cliente
    if (!cliente) return res.json({ mensaje }); // si se cumple la condición, entra al bloque

    const token = crypto.randomBytes(32).toString("hex"); // genera bytes aleatorios en token
    const tokenHash = hashToken(token); // define tokenHash
    await db.request() // espera a que termine la operación indicada
      .input("idCliente", sql.Int, cliente.idCliente) // pasa el valor como parámetro idCliente
      .input("token", sql.VarChar, tokenHash) // pasa el valor como parámetro token
      // ejecuta la consulta SQL que actualiza los datos
      .query(`
        UPDATE Cliente -- empieza a actualizar el cliente
        SET tokenRecuperacion = @token, tokenExpira = DATEADD(minute, 60, GETDATE()) -- guarda el token y lo vence en 60 minutos
        WHERE idCliente = @idCliente -- filtra los resultados
      `); // cierra la consulta SQL

    const base = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, ""); // define base
    const enlace = `${base}/?reset=${token}`; // define enlace

    try { // intenta ejecutar este bloque
      await enviarMail({ // espera a que termine la operación indicada
        para: emailFinal, // define el destinatario del mail
        asunto: "Recuperá tu contraseña — Barberia", // define el asunto del mail
        html: htmlRecuperacionPassword({ nombre: cliente.nombre, enlace }), // define el cuerpo HTML del mail
      }); // cierra la definición del bloque
    } catch (error) { // si hay un error, lo maneja acá
      console.error("No se pudo enviar el mail de recuperación:", error.message); // avisa que no se pudo mandar el mail
    } // cierra el bloque

    return res.json({ mensaje }); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al solicitar la recuperación de contraseña." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

router.post("/restablecer", async (req, res) => { // define la ruta POST /restablecer
  try { // intenta ejecutar este bloque
    const token = String(req.body?.token ?? "").trim(); // convierte el valor a texto en token
    const password = req.body?.password; // toma password del cuerpo de la request
    if (!/^[0-9a-f]{64}$/.test(token)) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "El link no es válido o venció. Pedí uno nuevo." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
    if (!password) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "La nueva contraseña es obligatoria." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque
    const errPass = errorPassword(password); // valida y guarda el error en errPass
    if (errPass) return res.status(400).json({ error: errPass }); // si se cumple, devuelve 400 con el error de validación

    const db = await getPool(); // obtiene el pool de conexiones a la BD
    const tokenHash = hashToken(token); // define tokenHash
    const result = await db.request() // guarda en result el resultado de la operación
      .input("token", sql.VarChar, tokenHash) // pasa el valor como parámetro token
      .query("SELECT idCliente FROM Cliente WHERE tokenRecuperacion = @token AND tokenExpira > GETDATE()"); // ejecuta la consulta que busca los datos
    const cliente = result.recordset[0]; // toma el primer registro y lo guarda en cliente
    if (!cliente) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "El link no es válido o venció. Pedí uno nuevo." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque

    const passwordHash = await bcrypt.hash(String(password), 10); // guarda en passwordHash el resultado de la operación
    const actualizacion = await db.request() // guarda en actualizacion el resultado de la operación
      .input("idCliente", sql.Int, cliente.idCliente) // pasa el valor como parámetro idCliente
      .input("token", sql.VarChar, tokenHash) // pasa el valor como parámetro token
      .input("password", sql.VarChar, passwordHash) // pasa el valor como parámetro password
      // ejecuta la consulta SQL que actualiza los datos
      .query(`
        UPDATE Cliente -- empieza a actualizar el cliente
        SET password = @password, tokenRecuperacion = NULL, tokenExpira = NULL -- cambia la contraseña y limpia el token
        WHERE idCliente = @idCliente AND tokenRecuperacion = @token AND tokenExpira > GETDATE() -- solo si el token todavía es válido
      `); // cierra la consulta SQL
    if (actualizacion.rowsAffected[0] === 0) { // si se cumple la condición, entra al bloque
      return res.status(400).json({ error: "El link no es válido o venció. Pedí uno nuevo." }); // devuelve devuelve 400 con el error de validación
    } // cierra el bloque

    res.json({ mensaje: "Contraseña actualizada. Ya podés iniciar sesión." }); // responde con JSON
  } catch (error) { // si hay un error, lo maneja acá
    console.error(error); // muestra el error en la consola
    res.status(500).json({ error: "Error al restablecer la contraseña." }); // responde devuelve 500 porque falló la operación
  } // cierra el bloque
}); // cierra la definición del bloque

module.exports = router; // exporta el enrutador con las rutas