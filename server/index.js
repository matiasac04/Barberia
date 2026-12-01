require('dotenv').config(); // carga las variables de entorno del .env

const express = require("express"); // importa express para armar el servidor
const cors = require("cors"); // importa cors para permitir otros orígenes
const helmet = require("helmet"); // importa helmet para las cabeceras de seguridad
const rateLimit = require("express-rate-limit"); // importa el limitador de pedidos

const rutasSesion = require("./rutas/rutasSesion"); // importa las rutas de sesión
const rutasClientes = require("./rutas/rutasClientes"); // importa las rutas de clientes
const rutasTurnos = require("./rutas/rutasTurnos"); // importa las rutas de turnos
const rutasProfesionales = require("./rutas/rutasProfesionales"); // importa las rutas de profesionales
const rutasServicios = require("./rutas/rutasServicios"); // importa las rutas de servicios
const { getPool } = require("./conexion"); // importa la función que da la conexión a la BD

const app = express(); // crea la app de express

app.set("trust proxy", 1); // confía en un proxy (necesario en Vercel)

app.use(helmet());  // activa las cabeceras de seguridad
const CORS_POR_DEFECTO = "http://localhost:*,http://127.0.0.1:*,https://*.vercel.app"; // orígenes permitidos por defecto
const origenesPermitidos = String(process.env.CORS_ORIGINS || CORS_POR_DEFECTO) // toma los orígenes del entorno o los default
  .split(",") // separa los orígenes por coma
  .map((origen) => origen.trim()) // les saca los espacios a cada origen
  .filter(Boolean); // descarta los orígenes vacíos

const origenPermitido = (origen, patron) => { // chequea si un origen matchea un patrón
  if (patron === "*") return true; // el patrón * permite todo
  const regex = new RegExp(`^${patron.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`); // arma una regex con el patrón
  return regex.test(origen); // dice si el origen coincide
};

app.use(cors({ // configura CORS
  origin(origin, callback) { // decide si se permite el origen
    if (!origin) return callback(null, true); // permite pedidos sin origen
    const permitido = origenesPermitidos.some((patron) => origenPermitido(origin, patron)); // busca un patrón que permita el origen
    callback(null, permitido); // devuelve la decisión a cors
  }, // cierra la función origin
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"], // métodos HTTP permitidos
  allowedHeaders: ["Content-Type", "Authorization"], // cabeceras permitidas
  optionsSuccessStatus: 204, // código de respuesta para OPTIONS
  maxAge: 86400, // guarda el preflight 24 horas en caché
})); // cierra la configuración de CORS
app.use(express.json());  // lee el cuerpo JSON de los pedidos
app.use((req, _res, next) => { // middleware que asegura un body
  if (req.body === undefined || req.body === null) req.body = {}; // si no hay body, lo deja vacío
  next(); // pasa al siguiente middleware
});

const limiter = rateLimit({ // limitador general de pedidos
  windowMs: 15 * 60 * 1000, // ventana de 15 minutos
  max: 300, // hasta 300 pedidos por ventana
  standardHeaders: true, // manda las cabeceras estándar de límite
  legacyHeaders: false, // no manda las cabeceras viejas
  message: { error: "Demasiadas consultas. Esperá un rato y volvé a intentar." }, // mensaje al pasar el límite
}); // cierra el limitador general
app.use(limiter); // aplica el límite a todas las rutas

const authLimiter = rateLimit({ // limitador de intentos de acceso
  windowMs: 15 * 60 * 1000, // ventana de 15 minutos
  max: 20, // hasta 20 intentos por ventana
  standardHeaders: true, // manda las cabeceras estándar de límite
  legacyHeaders: false, // no manda las cabeceras viejas
  message: { error: "Demasiados intentos de acceso. Esperá 15 minutos y volvé a intentar." }, // mensaje al pasar el límite
}); // cierra el limitador de acceso
app.use(["/login", "/auth/google", "/registro", "/recuperar", "/restablecer"], authLimiter); // aplica el límite a las rutas de ingreso

app.use(rutasSesion); // monta las rutas de sesión
app.use(rutasClientes); // monta las rutas de clientes
app.use(rutasTurnos); // monta las rutas de turnos
app.use(rutasProfesionales); // monta las rutas de profesionales
app.use(rutasServicios); // monta las rutas de servicios

app.use((req, res) => { // middleware para rutas no encontradas
  res.status(404).json({ error: "Ruta no encontrada." }); // responde 404 con error
}); // cierra el middleware 404

app.use((err, req, res, _next) => { // middleware de errores
  if (err?.type === "entity.parse.failed") { // si el JSON no se pudo leer
    return res.status(400).json({ error: "El JSON del pedido no es válido." }); // responde 400
  } // cierra el if de JSON inválido
  if (err?.type === "entity.too.large") { // si el pedido es demasiado grande
    return res.status(413).json({ error: "El pedido es demasiado grande." }); // responde 413
  } // cierra el if de pedido grande
  console.error(err); // muestra el error en consola
  res.status(500).json({ error: "Error interno del servidor." }); // responde 500 genérico
}); // cierra el middleware de errores

const PORT = process.env.PORT || 3000; // toma el puerto del entorno o usa el 3000

app.listen(PORT, () => { // arranca el servidor en ese puerto
  console.log(`Servidor escuchando en el puerto ${PORT}`); // avisa que ya está escuchando

  getPool().catch((e) => console.error("No se pudo pre-calentar la conexión a la base:", e.message)); // precalienta la BD y avisa si falla
}); // cierra el listen

module.exports = app; // exporta la app