
const esFechaIsoValida = (valor) => {  // dice si el valor es una fecha AAAA-MM-DD válida
    if (typeof valor !== "string") return false;  // si no es texto, no sirve
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor.trim());  // saca año, mes y día con una regex
    if (!m) return false;  // si no matchea, la fecha es inválida
    const anio = Number(m[1]);  // convierte el año a número
    const mes = Number(m[2]);  // convierte el mes a número
    const dia = Number(m[3]);  // convierte el día a número
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return false;  // descarta meses y días fuera de rango
    const d = new Date(Date.UTC(anio, mes - 1, dia));  // arma la fecha en UTC
    return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;  // confirma que exista ese día
};

const errorFecha = (valor) =>
    esFechaIsoValida(valor) ? null : "La fecha no tiene un formato válido (se espera AAAA-MM-DD).";

const esHoraValida = (valor) => {  // dice si el valor es una hora HH:MM válida
    if (typeof valor !== "string") return false;  // si no es texto, no sirve
    const m = /^(\d{2}):(\d{2})$/.exec(valor.trim());  // saca hora y minuto con una regex
    if (!m) return false;  // si no matchea, la hora es inválida
    const h = Number(m[1]);  // convierte la hora a número
    const min = Number(m[2]);  // convierte los minutos a número
    return h >= 0 && h <= 23 && min >= 0 && min <= 59;  // chequea que estén en rango
};

const errorHora = (valor) =>
    esHoraValida(valor) ? null : "La hora no tiene un formato válido (se espera HH:MM).";

const PASSWORD_MIN = 8;  // largo mínimo de la contraseña
const PASSWORD_MAX_BYTES = 72;  // largo máximo en bytes de la contraseña

const errorPassword = (valor) => {  // devuelve el error de la contraseña
    if (typeof valor !== "string" || !valor) return "Falta la contraseña.";  // si no viene, avisa
    if (valor.length < PASSWORD_MIN) return `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres.`;  // si es corta, avisa
    if (Buffer.byteLength(valor, "utf8") > PASSWORD_MAX_BYTES) return "La contraseña es demasiado larga.";  // si ocupa muchos bytes, avisa
    return null;  // si está bien, no hay error
};

const esIdValido = (valor) => {  // dice si el valor es un id positivo
    if (typeof valor === "number") return Number.isSafeInteger(valor) && valor > 0;  // número entero y positivo
    if (typeof valor !== "string" || !/^[0-9]+$/.test(valor.trim())) return false;  // texto debe ser solo números
    const n = Number(valor.trim());  // convierte el texto a número
    return Number.isSafeInteger(n) && n > 0;  // entero seguro y positivo
};

const errorId = (valor) => (esIdValido(valor) ? null : "El identificador no es válido.");

const errorTexto = (valor, max, etiqueta, { opcional = false } = {}) => {  // valida un texto con largo máximo
    if (valor == null || (typeof valor === "string" && valor.trim() === "")) {  // si falta o está vacío
        return opcional ? null : `${etiqueta} es obligatorio.`;  // avisa salvo que sea opcional
    }
    if (typeof valor !== "string") return `${etiqueta} debe ser texto.`;  // si no es texto, avisa
    if (valor.trim().length > max) return `${etiqueta} no puede superar los ${max} caracteres.`;  // si es largo, avisa
    return null;  // si está bien, no hay error
};

const errorNombre = (valor, max, etiqueta, { opcional = false } = {}) => {  // valida un nombre de persona
    const err = errorTexto(valor, max, etiqueta, { opcional });  // primero aplica las reglas de texto
    if (err) return err;
    if (valor == null || (typeof valor === "string" && valor.trim() === "")) return null;  // vacío opcional: sin error
    if (!/\p{L}/u.test(valor) || /\d/.test(valor)) return `${etiqueta} debe contener letras y no números.`;  // exige letras y descarta dígitos
    return null;  // nombre válido
};

const TELEFONO_MIN = 6;  // mínimo de dígitos del teléfono
const TELEFONO_MAX = 20;  // máximo de dígitos del teléfono

const errorTelefono = (valor) => {  // valida el teléfono
    if (valor == null || valor === "") return null;  // si viene vacío, está bien
    if (typeof valor !== "string") {  // si no es texto
        return `El teléfono debe contener solo números (entre ${TELEFONO_MIN} y ${TELEFONO_MAX} dígitos).`;  // devuelve el error
    }
    const tel = valor.trim();  // le saca los espacios
    return new RegExp(`^[0-9]{${TELEFONO_MIN},${TELEFONO_MAX}}$`).test(tel)  // prueba el patrón de dígitos
        ? null  // si coincide, no hay error
        : `El teléfono debe contener solo números (entre ${TELEFONO_MIN} y ${TELEFONO_MAX} dígitos).`;  // si no, devuelve el error
};

const EMAIL_MAX = 150;  // largo máximo del email

module.exports = {  // exporta las validaciones
    errorFecha,  // validación de fecha
    errorHora,  // validación de hora
    errorPassword,  // validación de contraseña
    errorId,  // validación de id
    errorTexto,  // validación de texto
    errorNombre,  // validación de nombres (letras, sin números)
    errorTelefono,  // validación de teléfono
    EMAIL_MAX,  // largo máximo del email
};