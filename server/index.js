// server/index.js — punto de entrada del backend (Express).
require('dotenv').config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const rutasSesion = require("./rutas/rutasSesion");
const rutasClientes = require("./rutas/rutasClientes");
const rutasTurnos = require("./rutas/rutasTurnos");
const rutasProfesionales = require("./rutas/rutasProfesionales");
const rutasServicios = require("./rutas/rutasServicios");
const { getPool } = require("./conexion");

// ── Servidor y middleware ─────────────────────────────
// app = la aplicación Express. Acá se le registra todo lo que va a manejar.
const app = express();

// ── trust proxy (OBLIGATORIO antes de los rate limiters) ───────────
// OJO: sin esto, en Vercel todas las IPs comparten un cubo y cualquiera recibe 429.
// El 1 = un solo salto de proxy; con true se podría falsear X-Forwarded-For.
app.set("trust proxy", 1);

// Helmet agrega cabeceras de seguridad; esta API solo devuelve JSON.
app.use(helmet());  // cabeceras de seguridad
// Orígenes permitidos: se pisan con CORS_ORIGINS (separado por comas).
const CORS_POR_DEFECTO = "http://localhost:*,http://127.0.0.1:*,https://*.vercel.app";
const origenesPermitidos = String(process.env.CORS_ORIGINS || CORS_POR_DEFECTO)
  .split(",")
  .map((origen) => origen.trim())
  .filter(Boolean);

// Compara el patrón (admite "*" como comodín) contra el Origin recibido.
const origenPermitido = (origen, patron) => {
  if (patron === "*") return true;
  const regex = new RegExp(`^${patron.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
  return regex.test(origen);
};

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const permitido = origenesPermitidos.some((patron) => origenPermitido(origin, patron));
    // false = no se agregan cabeceras CORS; el navegador bloquea la lectura.
    callback(null, permitido);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204,
  maxAge: 86400,
}));
// Parsea JSON a req.body antes de las rutas; limita el body a 100 kB (413).
app.use(express.json());  // body JSON → req.body
// Sin Content-Type JSON, Express 5 deja req.body undefined y los routers que
// destructuran el body respondían 500. Normalizamos a {} para dar un 400 claro.
app.use((req, _res, next) => {
  if (req.body === undefined || req.body === null) req.body = {};
  next();
});

// Rate limit GLOBAL: 300 requests / 15 min por IP.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  // RateLimit-* vigentes; sin los X-RateLimit-* viejos.
  standardHeaders: true,
  legacyHeaders: false,
  // 429 en JSON: el frontend hace res.json() y necesita un mensaje útil.
  message: { error: "Demasiadas consultas. Esperá un rato y volvé a intentar." },
});
app.use(limiter);

// Rate limit de auth: 20 / 15 min por IP (fuerza bruta y spam de mails).
// /auth/google también verifica un token; sumar acá todo endpoint con contraseñas.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  // Mismos headers RateLimit-* que el global.
  standardHeaders: true,
  legacyHeaders: false,
  // 429 en JSON para que el frontend muestre un mensaje útil.
  message: { error: "Demasiados intentos de acceso. Esperá 15 minutos y volvé a intentar." },
});
// Un middleware para varios paths; /recuperar (spam) y /restablecer (pass nueva) entran.
app.use(["/login", "/auth/google", "/registro", "/recuperar", "/restablecer"], authLimiter);

// ── Rutas ─────────────────────────────────────────────
// Sin prefijo: los paths finales los define cada router.
app.use(rutasSesion);
app.use(rutasClientes);
app.use(rutasTurnos);
app.use(rutasProfesionales);
app.use(rutasServicios);

// ── Manejo de errores ─────────────────────────────────
// 404: ninguna ruta matcheó (catch-all, va después de las rutas reales).
app.use((req, res) => {
  res.status(404).json({ error: "Ruta no encontrada." });
});

// Errores del parser de JSON: el cliente recibe 400/413 en JSON, nunca un 500.
// Express detecta el handler de error por sus 4 args (err, req, res, next).
app.use((err, req, res, _next) => {
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "El JSON del pedido no es válido." });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ error: "El pedido es demasiado grande." });
  }
  console.error(err);
  res.status(500).json({ error: "Error interno del servidor." });
});

// ── Iniciar servidor ──────────────────────────────────
// 3000 para coincidir con src/servicios/api.js; Vercel inyecta su propio PORT.
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Servidor escuchando en el puerto ${PORT}`);

  // Pre-calentamos el pool: abrir la DB cuesta ~2,4 s.
  // OJO: sin await, y getPool() reintenta sola si falla.
  getPool().catch((e) => console.error("No se pudo pre-calentar la conexión a la base:", e.message));
});

// Vercel detecta Express por este export; en local igual corre app.listen.
module.exports = app;