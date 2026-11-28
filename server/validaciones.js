// validaciones.js — validaciones de entrada compartidas (null o mensaje).

// ── Fechas ───────────────────────────────────────────────
// Formato 'AAAA-MM-DD': la columna DATE se compara con = por ocupación.
const esFechaIsoValida = (valor) => {
    // Guarda de tipos: sin ella, .trim() sobre un número tira TypeError → 500.
    if (typeof valor !== "string") return false;
    // trim() tolera espacios; ^...$ exige que todo el string sea la fecha.
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor.trim());
    if (!m) return false;
    const anio = Number(m[1]);
    const mes = Number(m[2]);
    const dia = Number(m[3]);
    // Rango antes de armar el Date: más barato y deja el motivo a la vista.
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return false;
    // Round-trip UTC: detecta 31/02 (Date lo "corrige") sin corrimiento de zona.
    const d = new Date(Date.UTC(anio, mes - 1, dia));
    return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
};

// null = fecha válida; si no, mensaje para un 400.
const errorFecha = (valor) =>
    esFechaIsoValida(valor) ? null : "La fecha no tiene un formato válido (se espera AAAA-MM-DD).";

// ── Horas ────────────────────────────────────────────────
// 'HH:MM' en 24 hs: las columnas TIME se comparan como string normalizado.
const esHoraValida = (valor) => {
    // Mismo guardia de tipos que en fechas (evita 500 por TypeError).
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
// Mínimo 8 caracteres; antes se aceptaba "1" y era trivial de adivinar.
// OJO: bcrypt trunca a 72 BYTES (no caracteres): el máximo se mide en bytes.
const PASSWORD_MIN = 8;
const PASSWORD_MAX_BYTES = 72;

const errorPassword = (valor) => {
    // "" u otros falsy → "Falta la contraseña" (más útil que hablar del mínimo).
    if (typeof valor !== "string" || !valor) return "Falta la contraseña.";
    if (valor.length < PASSWORD_MIN) return `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres.`;
    if (Buffer.byteLength(valor, "utf8") > PASSWORD_MAX_BYTES) return "La contraseña es demasiado larga.";
    return null;
};

// ── Números ──────────────────────────────────────────────
// NaN o "3abc" llegan como NULL a sql.Int y terminan en 500.
const esIdValido = (valor) => {
    // Entero positivo: número o string de dígitos; rechaza "1e2", "0x10", [3], true.
    if (typeof valor === "number") return Number.isSafeInteger(valor) && valor > 0;
    if (typeof valor !== "string" || !/^[0-9]+$/.test(valor.trim())) return false;
    const n = Number(valor.trim());
    return Number.isSafeInteger(n) && n > 0;
};

// OJO: esIdValido (con -o); el typo esIdValida daba ReferenceError → 500.
const errorId = (valor) => (esIdValido(valor) ? null : "El identificador no es válido.");

// ── Textos ───────────────────────────────────────────────
// Tope según VARCHAR(100/150): sin él, error 2628 → 500. `opcional` permite vacío.
const errorTexto = (valor, max, etiqueta, { opcional = false } = {}) => {
    if (valor == null || (typeof valor === "string" && valor.trim() === "")) {
        return opcional ? null : `${etiqueta} es obligatorio.`;
    }
    if (typeof valor !== "string") return `${etiqueta} debe ser texto.`;
    if (valor.trim().length > max) return `${etiqueta} no puede superar los ${max} caracteres.`;
    return null;
};

// ── Teléfonos ────────────────────────────────────────────
// VARCHAR(20), solo dígitos 6 a 20; antes "abc" se guardaba. Vacío permitido.
const TELEFONO_MIN = 6;
const TELEFONO_MAX = 20;

const errorTelefono = (valor) => {
    if (valor == null || valor === "") return null;
    // Solo string: un número JSON puede perder ceros a la izquierda.
    if (typeof valor !== "string") {
        return `El teléfono debe contener solo números (entre ${TELEFONO_MIN} y ${TELEFONO_MAX} dígitos).`;
    }
    const tel = valor.trim();
    return new RegExp(`^[0-9]{${TELEFONO_MIN},${TELEFONO_MAX}}$`).test(tel)
        ? null
        : `El teléfono debe contener solo números (entre ${TELEFONO_MIN} y ${TELEFONO_MAX} dígitos).`;
};

// Ancho de la columna email: la regex sola deja pasar 300 caracteres → 500.
const EMAIL_MAX = 150;

// Solo se exportan los helpers que usan las rutas.
module.exports = {
    errorFecha,
    errorHora,
    errorPassword,
    errorId,
    errorTexto,
    errorTelefono,
    EMAIL_MAX,
};