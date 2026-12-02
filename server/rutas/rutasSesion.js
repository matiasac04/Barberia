const router = require("express").Router();
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { OAuth2Client } = require("google-auth-library");
const verificadorGoogle = new OAuth2Client();
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;

const { sql, getPool } = require("../conexion");
const { jwtMiddleware, JWT_SECRET } = require("../autenticacion");
const { errorPassword, errorTelefono, errorNombre, EMAIL_MAX } = require("../validaciones");
const { enviarMail, htmlRecuperacionPassword } = require("../mailer");

const verificarPassword = async (passwordPlano, hash) => {  // compara la clave y devuelve si coincide y el hash a guardar
  if (!hash) return { ok: false, hash };  // sin hash guardado no puede coincidir
  if (String(hash).startsWith("$2")) return { ok: await bcrypt.compare(passwordPlano, hash), hash };  // hash bcrypt: compara directo
  const ok = passwordPlano === hash;  // hash viejo en texto plano: compara tal cual
  return { ok, hash: ok ? await bcrypt.hash(passwordPlano, 10) : hash };  // si coincide, migra la clave a bcrypt
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;  // exige texto, una arroba y un punto en el dominio

const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

const buscarClientePorEmail = (db, email) => db.request()
  .input("email", sql.VarChar, email)  // pasa el valor como parámetro email
  .query("SELECT idCliente, nombre, apellido, telefono, password FROM Cliente WHERE email = @email")  // ejecuta la consulta que busca los datos
  .then((resultado) => resultado.recordset[0]);

router.post("/registro", async (req, res) => {
  const { nombre, apellido, email, telefono, password } = req.body;
  if (!nombre || !apellido || !email || !password) {
    return res.status(400).json({ error: "Nombre, apellido, mail y contraseña son obligatorios." });  // devuelve devuelve 400 con el error de validación
  }
  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const emailFinal = String(email).trim().toLowerCase();  // normaliza el mail: sin espacios y en minúsculas

    if (!EMAIL_REGEX.test(emailFinal)) {
      return res.status(400).json({ error: "El mail ingresado no es válido." });  // devuelve devuelve 400 con el error de validación
    }
    if (emailFinal.length > EMAIL_MAX) {
      return res.status(400).json({ error: `El mail no puede superar los ${EMAIL_MAX} caracteres.` });  // devuelve devuelve 400 con el error de validación
    }

    const errPass = errorPassword(password);  // valida y guarda el error en errPass
    if (errPass) return res.status(400).json({ error: errPass });

    const errNombre = errorNombre(nombre, 100, "El nombre");  // valida que el nombre tenga letras y no números
    if (errNombre) return res.status(400).json({ error: errNombre });
    const errApellido = errorNombre(apellido, 100, "El apellido");  // valida que el apellido tenga letras y no números
    if (errApellido) return res.status(400).json({ error: errApellido });
    const errTelefono = errorTelefono(telefono);  // valida y guarda el error en errTelefono
    if (errTelefono) return res.status(400).json({ error: errTelefono });
    const telefonoFinal = telefono == null ? null : String(telefono).trim() || null;

    const existe = await db.request()
      .input("email", sql.VarChar, emailFinal)  // pasa el valor como parámetro email
      .query("SELECT idCliente FROM Cliente WHERE email = @email");  // ejecuta la consulta que busca los datos
    if (existe.recordset.length > 0) {
      return res.status(409).json({ error: "Ya existe una cuenta con ese mail." });  // devuelve devuelve 409 por conflicto
    }

    const passwordHash = await bcrypt.hash(String(password), 10);  // guarda la clave hasheada con bcrypt (10 rondas)
    const result = await db.request()
      .input("nombre", sql.VarChar, nombre)  // pasa el valor como parámetro nombre
      .input("apellido", sql.VarChar, apellido)  // pasa el valor como parámetro apellido
      .input("email", sql.VarChar, emailFinal)  // pasa el valor como parámetro email
      .input("telefono", sql.VarChar, telefonoFinal)  // pasa el valor como parámetro telefono
      .input("password", sql.VarChar, passwordHash)  // pasa el valor como parámetro password

      .query(`
        INSERT INTO Cliente (nombre, apellido, email, telefono, password)
        OUTPUT INSERTED.idCliente
        VALUES (@nombre, @apellido, @email, @telefono, @password)
      `);
    res.status(201).json({ mensaje: "Cliente registrado.", idCliente: result.recordset[0].idCliente });  // responde devuelve 201 con el resultado creado
  } catch (error) {
    if (error?.number === 2627 || error?.number === 2601) {  // si es error de duplicado, el mail ya existe
      return res.status(409).json({ error: "Ya existe una cuenta con ese mail." });  // devuelve devuelve 409 por conflicto
    }
    console.error(error);
    res.status(500).json({ error: "Error al registrar cliente." });  // responde devuelve 500 porque falló la operación
  }
});

router.post("/login", async (req, res) => {
  const authHeader = req.headers.authorization;  // espera "Basic base64(usuario:clave)"

  if (!authHeader || !authHeader.startsWith("Basic ")) {
    return res.status(401).json({ error: "Se requiere autenticación básica (Basic Auth)." });  // devuelve devuelve 401 porque no está autorizado
  }

  const base64Credentials = authHeader.split(" ")[1];  // saca el base64 de "Basic <base64>"
  const credentials = Buffer.from(base64Credentials, "base64").toString("utf-8");  // decodifica a "usuario:clave"
  const colonIndex = credentials.indexOf(":");  // primer ":" que separa usuario y clave
  const userOrEmail = colonIndex === -1 ? credentials : credentials.slice(0, colonIndex);  // usuario o mail antes de los dos puntos
  const password = colonIndex === -1 ? "" : credentials.slice(colonIndex + 1);  // contraseña después de los dos puntos

  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD

    const adminRes = await db.request()
      .input("usuario", sql.VarChar, userOrEmail)  // pasa el valor como parámetro usuario
      .query("SELECT idAdmin, usuario, nombre, apellido, email, password FROM Administrador WHERE usuario = @usuario");  // ejecuta la consulta que busca los datos

    const admin = adminRes.recordset[0];
    if (admin) {
      const verif = await verificarPassword(password, admin.password);
      if (verif.ok) {
        if (verif.hash !== admin.password) {  // si la clave vieja se migró a bcrypt, actualiza el hash guardado
          await db.request()  // espera a que termine la operación indicada
            .input("idAdmin", sql.Int, admin.idAdmin)  // pasa el valor como parámetro idAdmin
            .input("hash", sql.VarChar, verif.hash)  // pasa el valor como parámetro hash
            .query("UPDATE Administrador SET password = @hash WHERE idAdmin = @idAdmin");  // ejecuta la consulta que actualiza los datos
        }
        const token = jwt.sign(  // firma el token JWT en token
          { idAdmin: admin.idAdmin, usuario: admin.usuario, nombre: admin.nombre, role: "admin" },
          JWT_SECRET,  // usa la clave secreta para firmar el token
          { expiresIn: "1h" }
        );
        return res.json({  // empieza la respuesta con JSON
          mensaje: "Login de administrador exitoso.",
          role: "admin",  // indica que el usuario es administrador
          token,  // incluye el token en la respuesta
          admin: { idAdmin: admin.idAdmin, usuario: admin.usuario, nombre: admin.nombre, apellido: admin.apellido, email: admin.email }  // devuelve los datos del administrador
        });
      }
    }

    const result = await db.request()
      .input("email", sql.VarChar, String(userOrEmail).trim().toLowerCase())  // pasa el valor como parámetro email
      .query("SELECT idCliente, nombre, apellido, telefono, password FROM Cliente WHERE email = @email");  // ejecuta la consulta que busca los datos

    const clienteLogueado = result.recordset[0];
    if (!clienteLogueado) {
      return res.status(401).json({ error: "Usuario/mail o contraseña incorrectos." });  // devuelve devuelve 401 porque no está autorizado
    }
    const verif = await verificarPassword(password, clienteLogueado.password);
    if (!verif.ok) {
      return res.status(401).json({ error: "Usuario/mail o contraseña incorrectos." });  // devuelve devuelve 401 porque no está autorizado
    }
    if (verif.hash !== clienteLogueado.password) {  // si la clave vieja se migró a bcrypt, actualiza el hash guardado
      await db.request()  // espera a que termine la operación indicada
        .input("idCliente", sql.Int, clienteLogueado.idCliente)  // pasa el valor como parámetro idCliente
        .input("hash", sql.VarChar, verif.hash)  // pasa el valor como parámetro hash
        .query("UPDATE Cliente SET password = @hash WHERE idCliente = @idCliente");  // ejecuta la consulta que actualiza los datos
    }

    const token = jwt.sign(  // firma el token JWT en token
      { idCliente: clienteLogueado.idCliente, nombre: clienteLogueado.nombre, role: "client" },
      JWT_SECRET,  // usa la clave secreta para firmar el token
      { expiresIn: "1h" }
    );

    const { idCliente, nombre, apellido, telefono } = clienteLogueado;
    res.json({  // empieza la respuesta con JSON
      mensaje: "Login exitoso.",
      role: "client",  // indica que el usuario es cliente
      token: token,  // incluye el token en la respuesta
      cliente: { idCliente, nombre, apellido, telefono, email: String(userOrEmail).trim().toLowerCase() }  // devuelve los datos del cliente
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al iniciar sesión." });  // responde devuelve 500 porque falló la operación
  }
});

router.post("/auth/google", async (req, res) => {
  const credential = String(req.body?.credential ?? "").trim();

  if (!credential) {
    return res.status(400).json({ error: "Faltan los datos de Google. Volvé a intentar." });  // devuelve devuelve 400 con el error de validación
  }
  if (!GOOGLE_CLIENT_ID) {
    return res.status(503).json({ error: "El acceso con Google no está configurado en el servidor." });  // devuelve devuelve 503 porque no está configurado
  }

  let perfil;
  try {
    const ticket = await verificadorGoogle.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });  // valida el token de Google contra nuestro Client ID
    perfil = ticket.getPayload();  // datos de la cuenta de Google
  } catch (error) {
    console.error("Error al verificar el token de Google:", error.message);  // muestra el error de verificación en consola
    return res.status(401).json({ error: "No se pudo verificar tu cuenta de Google. Volvé a intentar." });  // devuelve devuelve 401 porque no está autorizado
  }

  if (perfil.email_verified !== true || !perfil.email) {
    return res.status(401).json({ error: "Google no confirmó el mail de la cuenta." });  // devuelve devuelve 401 porque no está autorizado
  }

  const email = String(perfil.email).trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    return res.status(400).json({ error: "El mail de Google no es válido." });  // devuelve devuelve 400 con el error de validación
  }
  if (email.length > EMAIL_MAX) {
    return res.status(400).json({ error: `El mail de Google no puede superar los ${EMAIL_MAX} caracteres.` });  // devuelve devuelve 400 con el error de validación
  }

  try {
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    let cliente = await buscarClientePorEmail(db, email);

    if (!cliente) {
      const passwordAleatoria = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);  // clave aleatoria para cuentas creadas con Google
      const nombre = String(perfil.given_name ?? "").trim().slice(0, 100) || "Usuario";
      const apellido = String(perfil.family_name ?? "").trim().slice(0, 100) || "Google";
      try {
        const insertado = await db.request()
          .input("nombre", sql.VarChar, nombre)  // pasa el valor como parámetro nombre
          .input("apellido", sql.VarChar, apellido)  // pasa el valor como parámetro apellido
          .input("email", sql.VarChar, email)  // pasa el valor como parámetro email
          .input("password", sql.VarChar, passwordAleatoria)  // pasa el valor como parámetro password

          .query(`
            INSERT INTO Cliente (nombre, apellido, email, telefono, password)
            OUTPUT INSERTED.idCliente
            VALUES (@nombre, @apellido, @email, NULL, @password)
          `);
        cliente = { idCliente: insertado.recordset[0].idCliente, nombre, apellido, telefono: null };
      } catch (errorInsert) {  // si falla el insert, lo revisa acá
        if (errorInsert.number !== 2627 && errorInsert.number !== 2601) throw errorInsert;  // si no es duplicado, lanza el error
        cliente = await buscarClientePorEmail(db, email);
      }
    }
    if (!cliente) {
      return res.status(500).json({ error: "No se pudo crear la cuenta de Google." });  // devuelve devuelve 500 porque falló la operación
    }

    const token = jwt.sign(  // firma el token JWT en token
      { idCliente: cliente.idCliente, nombre: cliente.nombre, role: "client" },
      JWT_SECRET,  // usa la clave secreta para firmar el token
      { expiresIn: "1h" }
    );
    const { idCliente, nombre, apellido, telefono } = cliente;
    return res.json({  // empieza la respuesta con JSON
      mensaje: "Login con Google exitoso.",
      role: "client",  // indica que el usuario es cliente
      token,  // incluye el token en la respuesta
      cliente: { idCliente, nombre, apellido, telefono, email },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Error al iniciar sesión con Google." });  // devuelve devuelve 500 porque falló la operación
  }
});

router.get("/verificar", jwtMiddleware, async (req, res) => {
  res.json({ valido: true, role: req.user.role ?? 'client', idCliente: req.user.idCliente ?? null, idAdmin: req.user.idAdmin ?? null });
});

router.post("/recuperar", async (req, res) => {
  const mensaje = "Si el mail está registrado, te enviamos un link para restablecer tu contraseña.";
  try {
    const emailFinal = String(req.body?.email ?? "").trim().toLowerCase();
    if (!EMAIL_REGEX.test(emailFinal)) {
      return res.status(400).json({ error: "El mail ingresado no es válido." });  // devuelve devuelve 400 con el error de validación
    }
    if (emailFinal.length > EMAIL_MAX) {
      return res.status(400).json({ error: `El mail no puede superar los ${EMAIL_MAX} caracteres.` });  // devuelve devuelve 400 con el error de validación
    }
    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const result = await db.request()
      .input("email", sql.VarChar, emailFinal)  // pasa el valor como parámetro email
      .query("SELECT idCliente, nombre FROM Cliente WHERE email = @email");  // ejecuta la consulta que busca los datos
    const cliente = result.recordset[0];
    if (!cliente) return res.json({ mensaje });

    const token = crypto.randomBytes(32).toString("hex");  // genera bytes aleatorios en token
    const tokenHash = hashToken(token);  // en la BD se guarda solo el hash SHA-256, no el token en claro
    await db.request()  // espera a que termine la operación indicada
      .input("idCliente", sql.Int, cliente.idCliente)  // pasa el valor como parámetro idCliente
      .input("token", sql.VarChar, tokenHash)  // pasa el valor como parámetro token

      .query(`
        UPDATE Cliente
        SET tokenRecuperacion = @token, tokenExpira = DATEADD(minute, 60, GETDATE())
        WHERE idCliente = @idCliente
      `);

    const base = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");  // saca las barras finales de la URL base
    const enlace = `${base}/?reset=${token}`;

    try {
      await enviarMail({  // espera a que termine la operación indicada
        para: emailFinal,
        asunto: "Recuperá tu contraseña — Barberia",
        html: htmlRecuperacionPassword({ nombre: cliente.nombre, enlace }),
      });
    } catch (error) {
      console.error("No se pudo enviar el mail de recuperación:", error.message);  // avisa que no se pudo mandar el mail
    }

    return res.json({ mensaje });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al solicitar la recuperación de contraseña." });  // responde devuelve 500 porque falló la operación
  }
});

router.post("/restablecer", async (req, res) => {
  try {
    const token = String(req.body?.token ?? "").trim();
    const password = req.body?.password;  // toma password del cuerpo de la request
    if (!/^[0-9a-f]{64}$/.test(token)) {  // el token debe ser un SHA-256 en hexadecimal (64 caracteres)
      return res.status(400).json({ error: "El link no es válido o venció. Pedí uno nuevo." });  // devuelve devuelve 400 con el error de validación
    }
    if (!password) {
      return res.status(400).json({ error: "La nueva contraseña es obligatoria." });  // devuelve devuelve 400 con el error de validación
    }
    const errPass = errorPassword(password);  // valida y guarda el error en errPass
    if (errPass) return res.status(400).json({ error: errPass });

    const db = await getPool();  // obtiene el pool de conexiones a la BD
    const tokenHash = hashToken(token);  // se busca por el hash del token, no por el token en claro
    const result = await db.request()
      .input("token", sql.VarChar, tokenHash)  // pasa el valor como parámetro token
      .query("SELECT idCliente FROM Cliente WHERE tokenRecuperacion = @token AND tokenExpira > GETDATE()");  // ejecuta la consulta que busca los datos
    const cliente = result.recordset[0];
    if (!cliente) {
      return res.status(400).json({ error: "El link no es válido o venció. Pedí uno nuevo." });  // devuelve devuelve 400 con el error de validación
    }

    const passwordHash = await bcrypt.hash(String(password), 10);  // guarda la clave hasheada con bcrypt (10 rondas)
    const actualizacion = await db.request()
      .input("idCliente", sql.Int, cliente.idCliente)  // pasa el valor como parámetro idCliente
      .input("token", sql.VarChar, tokenHash)  // pasa el valor como parámetro token
      .input("password", sql.VarChar, passwordHash)  // pasa el valor como parámetro password

      .query(`
        UPDATE Cliente
        SET password = @password, tokenRecuperacion = NULL, tokenExpira = NULL
        WHERE idCliente = @idCliente AND tokenRecuperacion = @token AND tokenExpira > GETDATE()
      `);
    if (actualizacion.rowsAffected[0] === 0) {
      return res.status(400).json({ error: "El link no es válido o venció. Pedí uno nuevo." });  // devuelve devuelve 400 con el error de validación
    }

    res.json({ mensaje: "Contraseña actualizada. Ya podés iniciar sesión." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al restablecer la contraseña." });  // responde devuelve 500 porque falló la operación
  }
});

module.exports = router;  // exporta el enrutador con las rutas