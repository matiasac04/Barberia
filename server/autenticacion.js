const jwt = require("jsonwebtoken"); // importa jwt para firmar y verificar tokens

if (!process.env.JWT_SECRET) { // si no está la clave secreta en el entorno
  console.error("Falta JWT_SECRET en el entorno (server/.env). El servicio no se puede iniciar sin él."); // avisa que falta la clave
  process.exit(1); // corta el servidor con error
} // cierra el if

const JWT_SECRET = process.env.JWT_SECRET; // guarda la clave para firmar los tokens

function jwtMiddleware(req, res, next) { // middleware que valida el token
    const authHeader = req.headers.authorization; // lee la cabecera de autorización

    if (!authHeader || !authHeader.startsWith('Bearer ')) { // si no hay token con formato Bearer
        return res.status(401).json({ error: "Acceso denegado. Token requerido." }); // responde 401
    } // cierra el if

    const token = authHeader.split(' ')[1];  // saca el token de la cabecera

    try { // intenta verificar el token
        const decoded = jwt.verify(token, JWT_SECRET); // valida la firma y decodifica el token

        req.user = decoded; // guarda los datos del usuario en la request
        next();  // pasa al siguiente middleware
    } catch { // si el token es inválido o venció
        return res.status(401).json({ error: "Token inválido o expirado." }); // responde 401
    } // cierra el catch
} // cierra jwtMiddleware

function requireAdmin(req, res, next) { // middleware que exige rol de administrador
  if (req.user.role !== 'admin') { // si el usuario no es admin
    return res.status(403).json({ error: "Solo el administrador puede realizar esta acción." }); // responde 403
  } // cierra el if
  next(); // pasa al siguiente middleware
} // cierra requireAdmin

module.exports = { jwtMiddleware, requireAdmin, JWT_SECRET }; // exporta los middlewares y la clave