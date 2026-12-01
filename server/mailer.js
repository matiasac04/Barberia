require("dotenv").config(); // carga las variables de entorno del .env
const nodemailer = require("nodemailer"); // importa nodemailer para mandar mails

const escaparHtml = (valor) => String(valor ?? "") // convierte el valor a texto seguro
  .replace(/&/g, "&amp;") // escapa el símbolo &
  .replace(/</g, "&lt;") // escapa el menor que
  .replace(/>/g, "&gt;") // escapa el mayor que
  .replace(/"/g, "&quot;") // escapa las comillas dobles
  .replace(/'/g, "&#39;"); // escapa las comillas simples

const transporter = nodemailer.createTransport({ // arma el transportador de gmail
  service: "gmail", // usa gmail como servicio
  auth: { // datos de acceso
    user: process.env.GMAIL_USER, // usuario desde el .env
    pass: process.env.GMAIL_APP_PASS, // contraseña de app desde el .env
  }, // cierra auth
}); // cierra el transportador

async function enviarMail({ para, asunto, html }) { // envía un mail con los datos recibidos
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASS) { // si faltan las credenciales
    throw new Error("Faltan GMAIL_USER / GMAIL_APP_PASS en el .env del server."); // avisa del error
  } // cierra el if
  await transporter.sendMail({ // manda el mail
    from: `"Barberia" <${process.env.GMAIL_USER}>`, // remitente con el usuario del .env
    to: para, // destinatario
    subject: asunto, // asunto del mail
    html, // contenido en HTML
  }); // cierra el envío
} // cierra enviarMail

function formatearFecha(fecha) { // convierte la fecha a texto en español
  return new Intl.DateTimeFormat("es-AR", { // formatea con formato argentino
    weekday: "long", // día de la semana completo
    day: "numeric", // día en número
    month: "long", // mes completo
    year: "numeric", // año en número
  }).format(new Date(`${fecha}T00:00:00`)); // arma la fecha local y la devuelve
} // cierra formatearFecha

function htmlConfirmacionTurno({ cliente, servicio, profesional, fecha, hora, precio, duracion }) { // arma el mail de confirmación
  const fechaLegible = formatearFecha(fecha); // fecha en texto para el mail
  const precioArs = Number(precio).toLocaleString("es-AR", { // precio en pesos argentinos
    style: "currency", // lo muestra como moneda
    currency: "ARS", // en pesos
    minimumFractionDigits: 0, // sin decimales
  }); // cierra el formato de precio

  // devuelve el HTML del mail de confirmación del turno
  return `
  <div style="font-family: Arial, Helvetica, sans-serif; background:#f4f4f4; padding:24px;">
    <div style="max-width:520px; margin:auto; background:#ffffff; border-radius:8px; padding:32px; color:#222222;">
      <h1 style="margin:0 0 4px; font-size:22px;">¡Turno reservado!</h1>
      <p style="margin:0 0 24px; color:#555555;">Hola ${escaparHtml(cliente)}, tu turno en Barberia quedó confirmado.</p>
      <table style="width:100%; border-collapse:collapse; font-size:15px;">
        <tr><td style="padding:8px 0; color:#777777;">Servicio</td><td style="padding:8px 0; text-align:right;"><strong>${escaparHtml(servicio)}</strong></td></tr>
        <tr><td style="padding:8px 0; color:#777777;">Profesional</td><td style="padding:8px 0; text-align:right;"><strong>${escaparHtml(profesional)}</strong></td></tr>
        <tr><td style="padding:8px 0; color:#777777;">Fecha</td><td style="padding:8px 0; text-align:right;"><strong>${escaparHtml(fechaLegible)}</strong></td></tr>
        <tr><td style="padding:8px 0; color:#777777;">Hora</td><td style="padding:8px 0; text-align:right;"><strong>${escaparHtml(hora)} hs</strong></td></tr>
        <tr><td style="padding:8px 0; color:#777777;">Duración</td><td style="padding:8px 0; text-align:right;"><strong>${escaparHtml(duracion)} min</strong></td></tr>
        <tr style="border-top:1px solid #eeeeee;"><td style="padding:12px 0 0; color:#777777;">Total</td><td style="padding:12px 0 0; text-align:right;"><strong>${escaparHtml(precioArs)}</strong></td></tr>
      </table>
      <p style="margin:24px 0 0; font-size:13px; color:#888888;">
        Si necesitás cancelar o reprogramar, hacelo desde la app con al menos 24 horas de antelación.
      </p>
    </div>
  </div>`; // cierra el HTML del mail
} // cierra htmlConfirmacionTurno

function htmlRecuperacionPassword({ nombre, enlace }) { // arma el mail para recuperar la contraseña
  // devuelve el HTML del mail de recuperación de contraseña
  return `
  <div style="font-family: Arial, Helvetica, sans-serif; background:#f4f4f4; padding:24px;">
    <div style="max-width:520px; margin:auto; background:#ffffff; border-radius:8px; padding:32px; color:#222222;">
      <h1 style="margin:0 0 4px; font-size:22px;">Restablecé tu contraseña</h1>
      <p style="margin:0 0 20px; color:#555555;">Hola ${escaparHtml(nombre)}, recibimos un pedido para cambiar la contraseña de tu cuenta en Barberia.</p>
      <p style="margin:0 0 24px;">
        <a href="${escaparHtml(enlace)}" style="display:inline-block; background:#222222; color:#ffffff; text-decoration:none; padding:12px 24px; border-radius:6px; font-weight:bold;">Elegir nueva contraseña</a>
      </p>
      <p style="margin:0 0 8px; font-size:13px; color:#888888;">El link vence en 1 hora y sirve una sola vez.</p>
      <p style="margin:0; font-size:13px; color:#888888;">Si no pediste este cambio, ignorá este mail: tu contraseña actual sigue funcionando.</p>
    </div>
  </div>`; // cierra el HTML del mail
} // cierra htmlRecuperacionPassword

module.exports = { enviarMail, htmlConfirmacionTurno, htmlRecuperacionPassword, formatearFecha }; // exporta las funciones del mailer
