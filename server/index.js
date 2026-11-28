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

const app = express();

app.set("trust proxy", 1);

app.use(helmet());  
const CORS_POR_DEFECTO = "http://localhost:*,http://127.0.0.1:*,https://*.vercel.app";
const origenesPermitidos = String(process.env.CORS_ORIGINS || CORS_POR_DEFECTO)
  .split(",")
  .map((origen) => origen.trim())
  .filter(Boolean);

const origenPermitido = (origen, patron) => {
  if (patron === "*") return true;
  const regex = new RegExp(`^${patron.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
  return regex.test(origen);
};

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const permitido = origenesPermitidos.some((patron) => origenPermitido(origin, patron));
    callback(null, permitido);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204,
  maxAge: 86400,
}));
app.use(express.json());  
app.use((req, _res, next) => {
  if (req.body === undefined || req.body === null) req.body = {};
  next();
});

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Demasiadas consultas. Esperá un rato y volvé a intentar." },
});
app.use(limiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Demasiados intentos de acceso. Esperá 15 minutos y volvé a intentar." },
});
app.use(["/login", "/auth/google", "/registro", "/recuperar", "/restablecer"], authLimiter);

app.use(rutasSesion);
app.use(rutasClientes);
app.use(rutasTurnos);
app.use(rutasProfesionales);
app.use(rutasServicios);

app.use((req, res) => {
  res.status(404).json({ error: "Ruta no encontrada." });
});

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

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Servidor escuchando en el puerto ${PORT}`);

  getPool().catch((e) => console.error("No se pudo pre-calentar la conexión a la base:", e.message));
});

module.exports = app;