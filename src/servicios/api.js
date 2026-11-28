// Capa de servicios: todas las llamadas HTTP al backend pasan por acá.
// Flujo: App → función exportada → peticion() → fetch → JSON/Error → App.

// ── Configuración y helper de peticiones ─────────────
// API_URL: localhost en dev; VITE_API_URL en Vercel.
// Se saca la barra final para no generar URLs con "//" (Express las rechaza).
const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/+$/, "");

// peticion(): une URL, headers (Bearer + JSON) y errores con .status.
const peticion = async (path, { method = "GET", token, body, headers = {} } = {}) => {
  // Los headers extra van al final para poder pisar los anteriores.
  const h = { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}), ...headers };
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers: h, ...(body ? { body: JSON.stringify(body) } : {}) });
  } catch {
    // fetch sin respuesta → error amigable con status 0.
    const err = new Error("No pudimos conectar con el servidor. Revisá que esté levantado y que tu conexión a internet esté bien.");
    err.status = 0;
    throw err;
  }
  // Respuesta no JSON → {} para no reventar al parsear.
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || data.mensaje || data.message || "Error en la solicitud al servidor.");
    err.status = res.status;
    // 429: usa data.error y, si viene, Retry-After.
    if (res.status === 429) {
      const esperar = Number(res.headers.get("Retry-After"));
      err.message = data.error || "Demasiados intentos. Esperá un momento y volvé a intentar.";
      if (Number.isFinite(esperar) && esperar > 0) {
        const min = Math.ceil(esperar / 60);
        err.message += ` Podés volver a intentar en unos ${min} minuto${min === 1 ? "" : "s"}.`;
      }
    }
    throw err;
  }
  return data;
};

// btoa solo acepta Latin-1: primero UTF-8 con TextEncoder.
const base64Utf8 = (texto) => {
  let binario = '';
  for (const byte of new TextEncoder().encode(texto)) binario += String.fromCharCode(byte);
  return btoa(binario);
};

// ── Autenticación ─────────────────────────────────────
// registrarCliente: alta de cuenta nueva como cliente (sin token).
export const registrarCliente = (datos) => peticion("/registro", { method: "POST", body: datos });
// loginCliente: Basic Auth con mail:password en base64 UTF-8.
export const loginCliente = (email, password) => peticion("/login", { method: "POST", headers: { Authorization: `Basic ${base64Utf8(`${email}:${password}`)}` } });
// verificarToken: ¿sigue vivo el JWT al abrir la app?
export const verificarToken = (token) => peticion("/verificar", { token });
// loginConGoogle: el back verifica el ID token y devuelve nuestro JWT.
export const loginConGoogle = (credential) => peticion("/auth/google", { method: "POST", body: { credential } });
// solicitarRecuperacion: respuesta pareja exista o no la cuenta.
export const solicitarRecuperacion = (email) => peticion("/recuperar", { method: "POST", body: { email } });
// restablecerPassword: cambia la clave con el token que vino en el link.
export const restablecerPassword = (token, password) => peticion("/restablecer", { method: "POST", body: { token, password } });

// ── Profesionales ─────────────────────────────────────
// obtenerProfesionales: activos; con incluirInactivos trae también las bajas.
export const obtenerProfesionales = (token, incluirInactivos = false) => peticion(`/profesionales${incluirInactivos ? "?incluirInactivos=1" : ""}`, { token });
// Las acciones de crear/actualizar/eliminar requieren token de admin.
export const crearProfesional = (datos, token) => peticion("/profesionales", { method: "POST", token, body: datos });
export const actualizarProfesional = (id, datos, token) => peticion(`/profesionales/${id}`, { method: "PATCH", token, body: datos });
export const eliminarProfesional = (id, token) => peticion(`/profesionales/${id}`, { method: "DELETE", token });

// ── Servicios ─────────────────────────────────────────
// obtenerServicios: lista de servicios (cortes, tinturas...) sin token.
export const obtenerServicios = () => peticion("/servicios");
export const crearServicio = (datos, token) => peticion("/servicios", { method: "POST", token, body: datos });
export const actualizarServicio = (id, datos, token) => peticion(`/servicios/${id}`, { method: "PATCH", token, body: datos });
export const eliminarServicio = (id, token) => peticion(`/servicios/${id}`, { method: "DELETE", token });

// ── Turnos (cliente y admin) ──────────────────────────
// obtenerTurnosCliente: los turnos de UN cliente (pantalla "Mis turnos").
export const obtenerTurnosCliente = (idCliente, token) => peticion(`/clientes/${idCliente}/turnos`, { token });
// obtenerTurnos: TODOS los turnos, solo para admin (para el panel de agenda).
export const obtenerTurnos = (token) => peticion("/turnos", { token });
// obtenerTurnosDisponibles: devuelve los OCUPADOS de fecha+profesional.
export const obtenerTurnosDisponibles = (fecha, idProfesional, token) => peticion(`/turnos/disponibles?fecha=${encodeURIComponent(fecha)}&idProfesional=${encodeURIComponent(idProfesional)}`, { token });
// obtenerTurnosOcupados: ocupados de un rango, para el calendario mensual.
export const obtenerTurnosOcupados = (inicio, fin, token) => peticion(`/turnos/ocupados?inicio=${encodeURIComponent(inicio)}&fin=${encodeURIComponent(fin)}`, { token });
// reservarTurno: el back rechaza día cerrado, fuera de rango u hora pasada.
export const reservarTurno = (datos, token) => peticion("/turnos", { method: "POST", token, body: datos });
// cancelarTurno: baja lógica (PATCH), conserva la fila y libera el horario.
export const cancelarTurno = (idTurno, token) => peticion(`/turnos/${idTurno}/cancelar`, { method: "PATCH", token });
// actualizarTurno: PATCH, solo cambia los campos enviados.
export const actualizarTurno = (idTurno, datos, token) => peticion(`/turnos/${idTurno}`, { method: "PATCH", token, body: datos });
// eliminarTurno: borrado físico, solo admin.
export const eliminarTurno = (idTurno, token) => peticion(`/turnos/${idTurno}`, { method: "DELETE", token });

// ── Bloqueos y horarios laborales ─────────────────────
// Bloqueos y horarios exponen agenda interna: siempre con token.
// obtenerBloqueos: días/horas que el admin marcó como no disponibles.
export const obtenerBloqueos = (token) => peticion("/bloqueos", { token });
// obtenerHorarios: horario laboral de cada profesional (tabla HorarioLaboral).
export const obtenerHorarios = (token) => peticion("/horarios", { token });
// guardarBloqueos: guarda los bloqueos de un profesional para una fecha.
export const guardarBloqueos = (id, body, token) => peticion(`/profesionales/${id}/bloqueos`, { method: "POST", token, body });
// guardarHorarios: reemplaza el horario semanal de un profesional.
export const guardarHorarios = (id, horarios, token) => peticion(`/profesionales/${id}/horarios`, { method: "PUT", token, body: { horarios } });