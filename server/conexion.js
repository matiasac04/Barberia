// server/conexion.js — gestión de la conexión a SQL Server (pool compartido).
require('dotenv').config();

// Driver de SQL Server; se reexporta para que las rutas usen sus tipos.
const sql = require('mssql');

// Credenciales desde server/.env (base en la nube, Somee).
const config = {
    user: process.env.usuario_bd,
    password: process.env.psw_bd,
    server: process.env.servidor_bd,
    database: process.env.nombre_bd,        
    // TLS obligatorio; Somee no da certificado firmado (baja defensa MITM).
    options: {
        encrypt: true,                // cifra la conexión (obligatorio en la nube)
        trustServerCertificate: true  // confía en el certificado (Somee no da uno firmado)
    },
    port: 1433                        // puerto estándar de SQL Server
};

// ── Pool de conexiones ────────────────────────────────
// Arranca en 0 para forzar el primer ping; se chequea cada 5 segundos.
// El ping evita que el hosting corte la conexión inactiva y pudra el pool.
let pool; 
let lastPoolCheck = 0;
const POOL_PING_INTERVAL = 5000;
// Lock de la conexión en apertura: N requests simultáneos comparten UNA conexión.
// OJO: no baja la latencia del primer request (~2,6 s), solo evita fugas.
let reconociendo = null;

// Devuelve el pool listo para usar; todos los routers lo llaman.
async function getPool() {
    // 1) Pool fresco (<5 s) → devolución directa, sin ping.
    if (pool && Date.now() - lastPoolCheck < POOL_PING_INTERVAL) {
        return pool;
    }

    // 2) Hay que pingear/conectar; si ya hay ciclo en curso, nos enganchamos.
    if (!reconociendo) {
        reconociendo = (async () => {
            // 2a) Ya había pool → ping "SELECT 1" (responde "1", sin datos).
            if (pool) {
                try {
                    await pool.request().query("SELECT 1");
                    lastPoolCheck = Date.now();
                    return pool;
                } catch {
                    // Pool muerto: cerramos igual (puede fallar) y lo descartamos.
                    try { await pool.close(); } catch {}
                    pool = undefined;
                }
            }

            // 2b) Sin pool (o inválido) → conectamos de nuevo.
            try {
                // sql.connect() devuelve el pool compartido, no uno por query.
                pool = await sql.connect(config);
            } catch (err) {
                console.error("Error al conectar a la base de datos: ", err);
                // Sube al try/catch de la ruta o al handler 500 de index.js.
                throw err;  // si no se puede conectar, no hay nada que hacer
            }
            lastPoolCheck = Date.now();
            console.log("¡Conectado exitosamente al SQL Server de la nube!");
            return pool;
        })().finally(() => {
            // Libera el lock incluso si falló, para permitir reintentar.
            reconociendo = null;
        });
    }

    // 3) Devolvemos la conexión existente o la que se está abriendo.
    return reconociendo;
}

// sql para tipos/transacciones; getPool para la conexión lista.
module.exports = { sql, getPool };