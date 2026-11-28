// server/autenticacion.js — middlewares de JWT y rol admin.
const jwt = require("jsonwebtoken");

// Fail-fast: sin JWT_SECRET no se puede firmar ni verificar tokens.
if (!process.env.JWT_SECRET) {
  console.error("Falta JWT_SECRET en el entorno (server/.env). El servicio no se puede iniciar sin él.");
  process.exit(1);
}

// JWT_SECRET vive en .env (repo público): exportar el nombre no filtra el valor.
// Cambiarlo invalida todos los tokens ya emitidos.
const JWT_SECRET = process.env.JWT_SECRET;

// ── Middleware de autenticación ───────────────────────
// Valida el token y deja el payload decodificado en req.user.
function jwtMiddleware(req, res, next) {
    // Express guarda los headers en minúsculas: req.headers.authorization.
    const authHeader = req.headers.authorization;

    // 401 si no viene header, o no tiene el prefijo "Bearer ".
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: "Acceso denegado. Token requerido." });
    }

    const token = authHeader.split(' ')[1];  // saca la parte después de "Bearer "

    try {
        // verify comprueba firma y expiración; decode NO valida (role 'admin' falso).
        const decoded = jwt.verify(token, JWT_SECRET);

        // Token válido → los claims quedan disponibles para la ruta siguiente.
        req.user = decoded;
        next();  // sigue al siguiente handler
    } catch {
        // Token inválido o expirado → 401.
        return res.status(401).json({ error: "Token inválido o expirado." });
    }
}

// ── Middleware de rol admin ───────────────────────────
// Autorización: exige role 'admin' (jwtMiddleware ya corrió).
function requireAdmin(req, res, next) {
  // 403 y no 401: el 401 expulsa al usuario en App.jsx; acá el token es válido.
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: "Solo el administrador puede realizar esta acción." });
  }
  next();
}

// Mismo secreto para firmar (/login, /registro, /auth/google) y verificar.
module.exports = { jwtMiddleware, requireAdmin, JWT_SECRET };