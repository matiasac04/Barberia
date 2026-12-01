require('dotenv').config(); // carga las variables de entorno del .env

const sql = require('mssql'); // importa el driver de SQL Server

const config = { // datos para conectar a la base
    user: process.env.usuario_bd, // usuario desde el .env
    password: process.env.psw_bd, // contraseña desde el .env
    server: process.env.servidor_bd, // servidor desde el .env
    database: process.env.nombre_bd,        // nombre de la base desde el .env
    options: { // opciones de conexión
        encrypt: true,                // cifra la conexión
        trustServerCertificate: true  // acepta el certificado del servidor
    },
    port: 1433                        // puerto de SQL Server
};

let pool; // guarda el pool de conexiones
let lastPoolCheck = 0; // guarda cuándo se chequeó el pool por última vez
const POOL_PING_INTERVAL = 5000; // espera 5 segundos entre chequeos
let reconociendo = null; // evita abrir varias conexiones a la vez

async function getPool() { // devuelve un pool de conexiones listo
    if (pool && Date.now() - lastPoolCheck < POOL_PING_INTERVAL) { // si el pool está recién chequeado
        return pool; // lo reutiliza
    }

    if (!reconociendo) { // si no se está conectando ahora mismo
        reconociendo = (async () => { // inicia una sola conexión
            if (pool) { // si ya existía un pool
                try { // intenta usarlo
                    await pool.request().query("SELECT 1"); // hace una consulta mínima para probarlo
                    lastPoolCheck = Date.now(); // actualiza el chequeo
                    return pool; // devuelve el pool que funciona
                } catch { // si la prueba falló
                    try { await pool.close(); } catch {} // cierra el pool viejo sin romper
                    pool = undefined; // lo marca como inexistente
                } // cierra el catch
            }

            try { // intenta conectar
                pool = await sql.connect(config); // crea el pool con la config
            } catch (err) { // si falla la conexión
                console.error("Error al conectar a la base de datos: ", err); // muestra el error
                throw err;  // lo reenvía para avisar arriba
            }
            lastPoolCheck = Date.now(); // actualiza el chequeo
            console.log("¡Conectado exitosamente al SQL Server de la nube!"); // avisa que conectó
            return pool; // devuelve el pool nuevo
        })().finally(() => { // al terminar, pase lo que pase
            reconociendo = null; // libera el flag de conexión
        });
    }

    return reconociendo; // espera y devuelve la conexión en curso
}

module.exports = { sql, getPool }; // exporta el driver y la función