// ═══════════════════════════════════════════════════════════════════
// ÍNDICE DEL ARCHIVO — funciones y secciones (línea exacta)
// ═══════════════════════════════════════════════════════════════════
//   esFechaIsoValida(valor)           → L41
//   errorFecha(valor)                 → L66
//   esHoraValida(valor)               → L74
//   errorHora(valor)                  → L85
//   PASSWORD_MIN / PASSWORD_MAX_BYTES → L99
//   errorPassword(valor)              → L102
//   esIdValido(valor)                 → L117
//   errorId(valor)                    → L131
//   errorTexto(valor, max, etiqueta)  → L137
//   errorTelefono(valor)              → L155
//   EMAIL_MAX                         → L170
//   module.exports                    → L173
// ═══════════════════════════════════════════════════════════════════
//  validaciones.js — VALIDACIONES DE ENTRADA COMPARTIDAS
//  ═══════════════════════════════════════════════════════════════════
//  ¿POR QUÉ EXISTE ESTE ARCHIVO?
//  Estas cuatro funciones estaban repetidas (o directamente ausentes) en
//  varios handlers, y la ausencia se notaba en producción: una fecha como
//  "no-es-fecha" o "2026-13-45" llegaba sin chequear hasta SQL Server, que la
//  convertía a NULL y reventaba la query → la API respondía 500 "Error interno"
//  en vez de un 400 con un mensaje que le sirve al usuario.
//
//  Regla general del proyecto: lo que viene del cliente (body, query string)
//  se valida ACÁ, antes de tocar la base. Ningún endpoint debería poder
//  provocar un 500 con un input crafted a mano.
//
//  Todas devuelven booleanos o mensajes, no lanzan excepciones: los handlers
//  deciden el status code y el texto, así que cada ruta puede armar su propio
//  mensaje sin que este archivo sepa de español rioplatense.
//  ═══════════════════════════════════════════════════════════════════

// ── Fechas ───────────────────────────────────────────────
//
// Formato EXIGIDO: 'AAAA-MM-DD'. No se acepta 'DD/MM/AAAA' ni nada con hora
// porque la columna Turno.fecha es un DATE y se compara con =
// (necesario para el chequeo de ocupación), y la comparación depende de que
// ambos lados tengan exactamente el mismo formato.
const esFechaIsoValida = (valor) => {
    // Guarda de tipos antes que nada: si el body manda un número u objeto
    // (nadie lo validó antes), valor.trim() reventaría con un TypeError y el
    // handler devolvería 500 "Error interno" en vez del 400 que corresponde.
    if (typeof valor !== "string") return false;
    // trim() tolera espacios de más; el ^ y el $ obligan a que todo el string
    // (ya recortado) sea exactamente la fecha, sin texto pegado al costado.
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor.trim());
    if (!m) return false;
    const anio = Number(m[1]);
    const mes = Number(m[2]);
    const dia = Number(m[3]);
    // Chequeo de rango antes de armar el Date. El round-trip de abajo también
    // agarraría un mes 13 o un día 40, pero cortar acá es más barato y deja
    // el motivo a simple vista en el código.
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return false;
    // El round-trip es lo que detecta las fechas que NO existen, como el
    // 31/02: new Date(2026, 1, 31) no da error, "se corrige" solo al 03/03.
    // Si comparamos las tres partes contra las que vienen, el salto se nota.
    const d = new Date(Date.UTC(anio, mes - 1, dia));
    return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
};

// Devuelve null si la fecha está bien, o el mensaje de error si no.
// Se usa así: const err = errorFecha(fecha); if (err) return res.status(400)…
const errorFecha = (valor) =>
    esFechaIsoValida(valor) ? null : "La fecha no tiene un formato válido (se espera AAAA-MM-DD).";

// ── Horas ────────────────────────────────────────────────
//
// Formato EXIGIDO: 'HH:MM' en 24 hs. Las columnas horaInicio/horaSalida/
// hora son TIME, y el chequeo de ocupación compara con = sobre ese string
// normalizado. "9:00" o "09:00:00" romperían la comparación silenciosamente.
const esHoraValida = (valor) => {
    // Mismo guardia de tipos que en fechas: sin él, .trim() sobre un número
    // u objeto tira TypeError y la ruta contesta 500 en vez de 400.
    if (typeof valor !== "string") return false;
    const m = /^(\d{2}):(\d{2})$/.exec(valor.trim());
    if (!m) return false;
    const h = Number(m[1]);
    const min = Number(m[2]);
    return h >= 0 && h <= 23 && min >= 0 && min <= 59;
};

const errorHora = (valor) =>
    esHoraValida(valor) ? null : "La hora no tiene un formato válido (se espera HH:MM).";

// ── Contraseñas ──────────────────────────────────────────
//
// Mínimo 8 caracteres. Antes no había mínimo: la API aceptaba registrarse con
// password "1" (verificado, devolvía 201). Con login por email + contraseña,
// una contraseña de un carácter es trivial de adivinar por fuerza bruta, y el
// rate limit de 20 intentos cada 15 min es la única defensa.
//
// OJO sobre el máximo: bcrypt.js trunca silenciosamente a 72 BYTES, no a 72
// caracteres. Con acentos o emojis 72 caracteres pueden ser más de 72 bytes y
// dos contraseñas distintas dan el mismo hash. Por eso el máximo se mide en
// bytes y no en caracteres.
const PASSWORD_MIN = 8;
const PASSWORD_MAX_BYTES = 72;

const errorPassword = (valor) => {
    // `!valor` cubre la cadena vacía (y cualquier otro valor falsy que no sea
    // string): "" no tiene con qué comparar contra PASSWORD_MIN, y decirle
    // "Falta la contraseña" es más útil que "debe tener al menos 8 caracteres".
    if (typeof valor !== "string" || !valor) return "Falta la contraseña.";
    if (valor.length < PASSWORD_MIN) return `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres.`;
    if (Buffer.byteLength(valor, "utf8") > PASSWORD_MAX_BYTES) return "La contraseña es demasiado larga.";
    return null;
};

// ── Números ──────────────────────────────────────────────
//
// Los ids vienen del body o de la URL como texto. Number("3abc") da NaN y un
// NaN que se pasa a .input(..., sql.Int, NaN) llega a la base como NULL, que en
// una FK da un error 500 incomprensible en vez de un 404.
const esIdValido = (valor) => {
    // Un id es un entero positivo. Se acepta el string de la URL ("3") y el
    // número del body (3), pero NO las formas que Number() coerciona: "1e2",
    // "0x10", " 3 ", [3] o true. Ese tipo de valor llegaba tal cual a sql.Int
    // y terminaba en un 500 de SQL en vez de un 400 con mensaje claro.
    if (typeof valor === "number") return Number.isSafeInteger(valor) && valor > 0;
    if (typeof valor !== "string" || !/^[0-9]+$/.test(valor.trim())) return false;
    const n = Number(valor.trim());
    return Number.isSafeInteger(n) && n > 0;
};

// OJO: acá se llama esIdValido (con -o) y no esIdValida. Con el typo,
// errorId() tiraba ReferenceError en cada llamada: /turnos/disponibles con un
// idProfesional inválido respondía 500 por una excepción, no por el dato malo.
const errorId = (valor) => (esIdValido(valor) ? null : "El identificador no es válido.");

// ── Textos ───────────────────────────────────────────────
// Los nombres y apellidos van a VARCHAR(100) / VARCHAR(150). Sin tope, un
// string largo revienta la query con error 2628 y la API responde 500 en vez
// de un 400 que diga qué campo está mal. `opcional` permite el vacío.
const errorTexto = (valor, max, etiqueta, { opcional = false } = {}) => {
    if (valor == null || (typeof valor === "string" && valor.trim() === "")) {
        return opcional ? null : `${etiqueta} es obligatorio.`;
    }
    if (typeof valor !== "string") return `${etiqueta} debe ser texto.`;
    if (valor.trim().length > max) return `${etiqueta} no puede superar los ${max} caracteres.`;
    return null;
};

// ── Teléfonos ────────────────────────────────────────────
//
// El teléfono se guarda en VARCHAR(20). Antes solo se validaba la longitud:
// "abc" entraba y quedaba guardado. Ahora se exige que sean solo dígitos,
// entre 6 y 20 (un teléfono real no tiene 1 dígito, y 20 es el ancho de la
// columna). Vacío/null sigue permitido: el campo es opcional en el registro.
const TELEFONO_MIN = 6;
const TELEFONO_MAX = 20;

const errorTelefono = (valor) => {
    if (valor == null || valor === "") return null;
    // Solo string: un número JSON no es un teléfono (podría venir con
    // notación científica o perder ceros a la izquierda al parsearse).
    if (typeof valor !== "string") {
        return `El teléfono debe contener solo números (entre ${TELEFONO_MIN} y ${TELEFONO_MAX} dígitos).`;
    }
    const tel = valor.trim();
    return new RegExp(`^[0-9]{${TELEFONO_MIN},${TELEFONO_MAX}}$`).test(tel)
        ? null
        : `El teléfono debe contener solo números (entre ${TELEFONO_MIN} y ${TELEFONO_MAX} dígitos).`;
};

// Ancho de Cliente.email / Profesional.email en la BD. La regex por sí sola
// deja pasar emails de 300 caracteres y SQL los rechaza con un 500.
const EMAIL_MAX = 150;

// Solo se exportan los validadores y las constantes que usan las rutas.
module.exports = {
    errorFecha,
    errorHora,
    errorPassword,
    errorId,
    errorTexto,
    errorTelefono,
    EMAIL_MAX,
};