const router = require("express").Router();
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
// `crypto` (módulo nativo de Node) genera el token aleatorio de recuperación
// con randomBytes y calcula su SHA-256 para guardarlo en la base.
const crypto = require("crypto");
const { OAuth2Client } = require("google-auth-library");
const verificadorGoogle = new OAuth2Client();
// MISMO Client ID que usa el frontend (VITE_GOOGLE_CLIENT_ID). Está en .env
// del server y en el dashboard de Vercel; NUNCA en el repo (es público).
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;

const { sql, getPool } = require("../conexion");
const { jwtMiddleware, JWT_SECRET } = require("../autenticacion");
// `errorPassword` aplica las reglas de fortaleza en el registro (mínimo 8
// caracteres y tope de 72 BYTES, que es donde bcrypt.js corta el texto).
const { errorPassword, errorTelefono, EMAIL_MAX } = require("../validaciones");
// `enviarMail` manda el correo por Gmail y `htmlRecuperacionPassword` arma el
// HTML del link de recuperación (ver server/mailer.js).
const { enviarMail, htmlRecuperacionPassword } = require("../mailer");

const verificarPassword = async (passwordPlano, hash) => {
  if (!hash) return { ok: false, hash };
  // OJO: "$2" = bcrypt; texto plano legacy coincide → re-hashear y guardar.
  if (String(hash).startsWith("$2")) return { ok: await bcrypt.compare(passwordPlano, hash), hash };
  const ok = passwordPlano === hash;
  return { ok, hash: ok ? await bcrypt.hash(passwordPlano, 10) : hash };
};

// Regex de email: algo@algo.algo (sin espacios). Validación básica.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// OJO: en la DB solo el SHA-256 del token; 256 bits aleatorios, no hace falta bcrypt.
const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

// buscarClientePorEmail(db, email): helper compartido por /login y /auth/google.
// El email SIEMPRE llega normalizado (trim + minúsculas), igual que al guardar.
const buscarClientePorEmail = (db, email) => db.request()
  .input("email", sql.VarChar, email)
  .query("SELECT idCliente, nombre, apellido, telefono, password FROM Cliente WHERE email = @email")
  .then((resultado) => resultado.recordset[0]);

router.post("/registro", async (req, res) => {
  const { nombre, apellido, email, telefono, password } = req.body;
  // Primera barrera y es barata: los obligatorios se chequean ANTES de tocar
  // la base (regla del proyecto: ningún input del cliente debe provocar un 500).
  if (!nombre || !apellido || !email || !password) {
    return res.status(400).json({ error: "Nombre, apellido, mail y contraseña son obligatorios." });
  }
  try {
    // getPool() resuelve con la conexión lista; el pool es el mismo que usa
    // el resto de los endpoints.
    const db = await getPool();
    // Normaliza email: trim + minúsculas (evita "Juan@Mail.com" ≠ "juan@mail.com")
    const emailFinal = String(email).trim().toLowerCase();

    if (!EMAIL_REGEX.test(emailFinal)) {
      return res.status(400).json({ error: "El mail ingresado no es válido." });
    }
    // La columna es VARCHAR(150): sin este tope un mail bien formado pero
    // larguísimo pasaba la regex y reventaba el INSERT con un 500.
    if (emailFinal.length > EMAIL_MAX) {
      return res.status(400).json({ error: `El mail no puede superar los ${EMAIL_MAX} caracteres.` });
    }

    const errPass = errorPassword(password);
    if (errPass) return res.status(400).json({ error: errPass });

    if (String(nombre).length > 100 || String(apellido).length > 100) {
      return res.status(400).json({ error: "Nombre y apellido no pueden superar los 100 caracteres." });
    }
    // El teléfono se guarda en VARCHAR(20). Además del tope de longitud, se
    // exige que sean solo dígitos: antes "abc" pasaba y quedaba guardado.
    const errTelefono = errorTelefono(telefono);
    if (errTelefono) return res.status(400).json({ error: errTelefono });
    const telefonoFinal = telefono == null ? null : String(telefono).trim() || null;

    const existe = await db.request()
      .input("email", sql.VarChar, emailFinal)
      .query("SELECT idCliente FROM Cliente WHERE email = @email");
    if (existe.recordset.length > 0) {
      return res.status(409).json({ error: "Ya existe una cuenta con ese mail." });
    }

    // Hashea la contraseña (bcrypt, 10 rondas). NUNCA guardamos texto plano.
    const passwordHash = await bcrypt.hash(String(password), 10);
    const result = await db.request()
      .input("nombre", sql.VarChar, nombre)
      .input("apellido", sql.VarChar, apellido)
      .input("email", sql.VarChar, emailFinal)
      .input("telefono", sql.VarChar, telefonoFinal)
      .input("password", sql.VarChar, passwordHash)
      .query(`
        INSERT INTO Cliente (nombre, apellido, email, telefono, password)
        OUTPUT INSERTED.idCliente
        VALUES (@nombre, @apellido, @email, @telefono, @password)
      `);
    res.status(201).json({ mensaje: "Cliente registrado.", idCliente: result.recordset[0].idCliente });
  } catch (error) {
    if (error?.number === 2627 || error?.number === 2601) {
      return res.status(409).json({ error: "Ya existe una cuenta con ese mail." });
    }
    console.error(error);
    res.status(500).json({ error: "Error al registrar cliente." });
  }
});

router.post("/login", async (req, res) => {
  // Header crudo que manda el frontend (src/servicios/api.js). Express no lo
  // parsea: hay que leerlo y decodificarlo a mano.
  const authHeader = req.headers.authorization;

  // Solo acepta Basic Auth (no JSON).
  if (!authHeader || !authHeader.startsWith("Basic ")) {
    return res.status(401).json({ error: "Se requiere autenticación básica (Basic Auth)." });
  }

  // Decodifica base64 → "usuario:password". Separa en user y pass por el ":".
  const base64Credentials = authHeader.split(" ")[1];
  const credentials = Buffer.from(base64Credentials, "base64").toString("utf-8");
  const colonIndex = credentials.indexOf(":");
  // Si el header viniera sin ":" (mal formado), userOrEmail es la cadena
  // entera y password queda vacío: no matchea a nadie y se responde 401.
  const userOrEmail = colonIndex === -1 ? credentials : credentials.slice(0, colonIndex);
  const password = colonIndex === -1 ? "" : credentials.slice(colonIndex + 1);

  try {
    const db = await getPool();

    const adminRes = await db.request()
      .input("usuario", sql.VarChar, userOrEmail)
      .query("SELECT idAdmin, usuario, nombre, apellido, email, password FROM Administrador WHERE usuario = @usuario");

    // recordset[0] es undefined si nadie tiene ese usuario → el bloque de
    // abajo ni se abre y el flujo sigue al paso 2.
    const admin = adminRes.recordset[0];
    if (admin) {
      const verif = await verificarPassword(password, admin.password);
      if (verif.ok) {
        if (verif.hash !== admin.password) {
          await db.request()
            .input("idAdmin", sql.Int, admin.idAdmin)
            .input("hash", sql.VarChar, verif.hash)
            .query("UPDATE Administrador SET password = @hash WHERE idAdmin = @idAdmin");
        }
        const token = jwt.sign(
          { idAdmin: admin.idAdmin, usuario: admin.usuario, nombre: admin.nombre, role: "admin" },
          JWT_SECRET,
          { expiresIn: "1h" }
        );
        return res.json({
          mensaje: "Login de administrador exitoso.",
          role: "admin",
          token,
          admin: { idAdmin: admin.idAdmin, usuario: admin.usuario, nombre: admin.nombre, apellido: admin.apellido, email: admin.email }
        });
      }
      // Si es admin pero la pass no coincide, no probamos como cliente (evita
      // que alguien con el usuario de un admin entre como cliente).
    }

    const result = await db.request()
      .input("email", sql.VarChar, String(userOrEmail).trim().toLowerCase())
      .query("SELECT idCliente, nombre, apellido, telefono, password FROM Cliente WHERE email = @email");

    const clienteLogueado = result.recordset[0];
    if (!clienteLogueado) {
      return res.status(401).json({ error: "Usuario/mail o contraseña incorrectos." });
    }
    const verif = await verificarPassword(password, clienteLogueado.password);
    if (!verif.ok) {
      return res.status(401).json({ error: "Usuario/mail o contraseña incorrectos." });
    }
    if (verif.hash !== clienteLogueado.password) {
      await db.request()
        .input("idCliente", sql.Int, clienteLogueado.idCliente)
        .input("hash", sql.VarChar, verif.hash)
        .query("UPDATE Cliente SET password = @hash WHERE idCliente = @idCliente");
    }

    const token = jwt.sign(
      { idCliente: clienteLogueado.idCliente, nombre: clienteLogueado.nombre, role: "client" },
      JWT_SECRET,
      { expiresIn: "1h" }
    );

    const { idCliente, nombre, apellido, telefono } = clienteLogueado;
    res.json({
      mensaje: "Login exitoso.",
      role: "client",
      token: token,
      // El email se vuelve a normalizar acá porque la fila del SELECT no lo
      // trajo (no hacía falta para comparar): se reusa userOrEmail.
      cliente: { idCliente, nombre, apellido, telefono, email: String(userOrEmail).trim().toLowerCase() }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al iniciar sesión." });
  }
});

router.post("/auth/google", async (req, res) => {
  const credential = String(req.body?.credential ?? "").trim();

  if (!credential) {
    return res.status(400).json({ error: "Faltan los datos de Google. Volvé a intentar." });
  }
  if (!GOOGLE_CLIENT_ID) {
    // Sin Client ID no se puede verificar nada: mejor fallar claro que aceptar
    // un token cualquiera. Se configura en server/.env y en Vercel (backend).
    return res.status(503).json({ error: "El acceso con Google no está configurado en el servidor." });
  }

  let perfil;
  try {
    const ticket = await verificadorGoogle.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
    perfil = ticket.getPayload();
  } catch (error) {
    console.error("Error al verificar el token de Google:", error.message);
    return res.status(401).json({ error: "No se pudo verificar tu cuenta de Google. Volvé a intentar." });
  }

  // Solo vinculamos/creamos cuentas con un mail confirmado por Google. Si no,
  // cualquiera podría registrar una dirección ajena y aparecer como ese usuario.
  if (perfil.email_verified !== true || !perfil.email) {
    return res.status(401).json({ error: "Google no confirmó el mail de la cuenta." });
  }

  const email = String(perfil.email).trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    return res.status(400).json({ error: "El mail de Google no es válido." });
  }
  // Mismo límite que el resto de las rutas (Cliente.email es VARCHAR(150)).
  if (email.length > EMAIL_MAX) {
    return res.status(400).json({ error: `El mail de Google no puede superar los ${EMAIL_MAX} caracteres.` });
  }

  try {
    const db = await getPool();
    let cliente = await buscarClientePorEmail(db, email);

    if (!cliente) {
      const passwordAleatoria = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
      const nombre = String(perfil.given_name ?? "").trim().slice(0, 100) || "Usuario";
      const apellido = String(perfil.family_name ?? "").trim().slice(0, 100) || "Google";
      try {
        const insertado = await db.request()
          .input("nombre", sql.VarChar, nombre)
          .input("apellido", sql.VarChar, apellido)
          .input("email", sql.VarChar, email)
          .input("password", sql.VarChar, passwordAleatoria)
          .query(`
            INSERT INTO Cliente (nombre, apellido, email, telefono, password)
            OUTPUT INSERTED.idCliente
            VALUES (@nombre, @apellido, @email, NULL, @password)
          `);
        cliente = { idCliente: insertado.recordset[0].idCliente, nombre, apellido, telefono: null };
      } catch (errorInsert) {
        // OJO: UNIQUE de email; dos logins simultáneos → se reutiliza la fila ya creada.
        if (errorInsert.number !== 2627 && errorInsert.number !== 2601) throw errorInsert;
        cliente = await buscarClientePorEmail(db, email);
      }
    }
    if (!cliente) {
      return res.status(500).json({ error: "No se pudo crear la cuenta de Google." });
    }

    // Mismo payload que /login: el frontend y las rutas con jwtMiddleware
    // siguen leyendo idCliente y role sin ningún cambio.
    const token = jwt.sign(
      { idCliente: cliente.idCliente, nombre: cliente.nombre, role: "client" },
      JWT_SECRET,
      { expiresIn: "1h" }
    );
    // Nunca se devuelve `password`: la desestructuración la deja afuera.
    const { idCliente, nombre, apellido, telefono } = cliente;
    return res.json({
      mensaje: "Login con Google exitoso.",
      role: "client",
      token,
      cliente: { idCliente, nombre, apellido, telefono, email },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Error al iniciar sesión con Google." });
  }
});

router.get("/verificar", jwtMiddleware, async (req, res) => {
  res.json({ valido: true, role: req.user.role ?? 'client', idCliente: req.user.idCliente ?? null, idAdmin: req.user.idAdmin ?? null });
});

router.post("/recuperar", async (req, res) => {
  const mensaje = "Si el mail está registrado, te enviamos un link para restablecer tu contraseña.";
  try {
    const emailFinal = String(req.body?.email ?? "").trim().toLowerCase();
    // Un mail mal formado se rechaza con 400: no revela si existe una cuenta,
    // solo que el texto no tiene forma de mail.
    if (!EMAIL_REGEX.test(emailFinal)) {
      return res.status(400).json({ error: "El mail ingresado no es válido." });
    }
    if (emailFinal.length > EMAIL_MAX) {
      return res.status(400).json({ error: `El mail no puede superar los ${EMAIL_MAX} caracteres.` });
    }
    const db = await getPool();
    const result = await db.request()
      .input("email", sql.VarChar, emailFinal)
      .query("SELECT idCliente, nombre FROM Cliente WHERE email = @email");
    const cliente = result.recordset[0];
    // Si no existe la cuenta se responde lo mismo y no se manda nada.
    if (!cliente) return res.json({ mensaje });

    // Token aleatorio de 32 bytes (256 bits) → 64 caracteres hex. Es
    // impredecible y de un solo uso; en la DB guardamos su hash (ver hashToken).
    const token = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(token);
    await db.request()
      .input("idCliente", sql.Int, cliente.idCliente)
      .input("token", sql.VarChar, tokenHash)
      .query(`
        UPDATE Cliente
        SET tokenRecuperacion = @token, tokenExpira = DATEADD(minute, 60, GETDATE())
        WHERE idCliente = @idCliente
      `);

    // OJO: el link apunta al front; se sacan barras finales para evitar "//?reset=".
    const base = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");
    const enlace = `${base}/?reset=${token}`;

    try {
      // OJO: esperar el mail antes de responder (Vercel puede congelar la función).
      await enviarMail({
        para: emailFinal,
        asunto: "Recuperá tu contraseña — Barberia",
        html: htmlRecuperacionPassword({ nombre: cliente.nombre, enlace }),
      });
    } catch (error) {
      console.error("No se pudo enviar el mail de recuperación:", error.message);
    }

    return res.json({ mensaje });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al solicitar la recuperación de contraseña." });
  }
});

// POST /restablecer — cambia la contraseña usando el token del link.
// Body: { token, password }.
router.post("/restablecer", async (req, res) => {
  try {
    const token = String(req.body?.token ?? "").trim();
    const password = req.body?.password;
    // El token guardado es un SHA-256 hex: si no son 64 caracteres hexadecimales,
    // ni consultamos la DB (64 caracteres cualquiera solo generaban una query inútil).
    if (!/^[0-9a-f]{64}$/.test(token)) {
      return res.status(400).json({ error: "El link no es válido o venció. Pedí uno nuevo." });
    }
    if (!password) {
      return res.status(400).json({ error: "La nueva contraseña es obligatoria." });
    }
    // Mismas reglas que en el registro (mínimo 8 / máximo 72 bytes).
    const errPass = errorPassword(password);
    if (errPass) return res.status(400).json({ error: errPass });

    const db = await getPool();
    const tokenHash = hashToken(token);
    // Busca SOLO tokens vigentes: tokenExpira se compara contra la hora actual
    // de SQL Server. Un token vencido o ya usado (NULL) no devuelve fila.
    const result = await db.request()
      .input("token", sql.VarChar, tokenHash)
      .query("SELECT idCliente FROM Cliente WHERE tokenRecuperacion = @token AND tokenExpira > GETDATE()");
    const cliente = result.recordset[0];
    if (!cliente) {
      return res.status(400).json({ error: "El link no es válido o venció. Pedí uno nuevo." });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    // Actualiza la clave y limpia el token en la MISMA consulta. El WHERE
    // vuelve a exigir el token vigente: si otro request lo usó primero,
    // rowsAffected = 0 y se responde 400 en vez de cambiar la clave dos veces.
    const actualizacion = await db.request()
      .input("idCliente", sql.Int, cliente.idCliente)
      .input("token", sql.VarChar, tokenHash)
      .input("password", sql.VarChar, passwordHash)
      .query(`
        UPDATE Cliente
        SET password = @password, tokenRecuperacion = NULL, tokenExpira = NULL
        WHERE idCliente = @idCliente AND tokenRecuperacion = @token AND tokenExpira > GETDATE()
      `);
    if (actualizacion.rowsAffected[0] === 0) {
      return res.status(400).json({ error: "El link no es válido o venció. Pedí uno nuevo." });
    }

    res.json({ mensaje: "Contraseña actualizada. Ya podés iniciar sesión." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error al restablecer la contraseña." });
  }
});

module.exports = router;