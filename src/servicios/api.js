
const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/+$/, ""); // URL base de la API, sin barras finales

const peticion = async (path, { method = "GET", token, body, headers = {} } = {}) => { // helper para hacer peticiones al backend
  const h = { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}), ...headers }; // arma los headers con token y JSON
  let res; // guarda la respuesta
  try { // empieza el intento de conexion
    res = await fetch(`${API_URL}${path}`, { method, headers: h, ...(body ? { body: JSON.stringify(body) } : {}) }); // hace el fetch con metodo, headers y body
  } catch { // si no se pudo conectar...
    const err = new Error("No pudimos conectar con el servidor. Revisá que esté levantado y que tu conexión a internet esté bien."); // crea un error bien claro
    err.status = 0; // lo marca como error sin conexion
    throw err; // lo lanza para arriba
  } // cierra el bloque de conexion fallida
  const data = await res.json().catch(() => ({})); // lee el JSON (o un objeto vacio)
  if (!res.ok) { // si el servidor respondio error...
    const err = new Error(data.error || data.mensaje || data.message || "Error en la solicitud al servidor."); // toma el mensaje que devolvio
    err.status = res.status; // guarda el codigo HTTP
    if (res.status === 429) { // si fue demasiados intentos...
      const esperar = Number(res.headers.get("Retry-After")); // lee el tiempo de espera sugerido
      err.message = data.error || "Demasiados intentos. Esperá un momento y volvé a intentar."; // mensaje para el error 429
      if (Number.isFinite(esperar) && esperar > 0) { // si hay un tiempo valido...
        const min = Math.ceil(esperar / 60); // lo pasa a minutos
        err.message += ` Podés volver a intentar en unos ${min} minuto${min === 1 ? "" : "s"}.`; // agrega cuantos minutos esperar
      } // cierra el if del tiempo
    } // cierra el if del 429
    throw err; // lanza el error
  } // cierra el if de respuesta mala
  return data; // devuelve los datos
}; // cierra el helper

const base64Utf8 = (texto) => { // codifica un texto a base64 en UTF-8
  let binario = ''; // arranca vacio
  for (const byte of new TextEncoder().encode(texto)) binario += String.fromCharCode(byte); // convierte cada byte en caracter
  return btoa(binario); // lo pasa a base64
}; // cierra la funcion

export const registrarCliente = (datos) => peticion("/registro", { method: "POST", body: datos }); // registra un cliente nuevo
export const loginCliente = (email, password) => peticion("/login", { method: "POST", headers: { Authorization: `Basic ${base64Utf8(`${email}:${password}`)}` } }); // inicia sesion con mail y clave
export const verificarToken = (token) => peticion("/verificar", { token }); // verifica que el token siga vigente
export const loginConGoogle = (credential) => peticion("/auth/google", { method: "POST", body: { credential } }); // inicia sesion con Google
export const solicitarRecuperacion = (email) => peticion("/recuperar", { method: "POST", body: { email } }); // pide el link de recuperacion
export const restablecerPassword = (token, password) => peticion("/restablecer", { method: "POST", body: { token, password } }); // guarda la contrasena nueva

export const obtenerProfesionales = (token, incluirInactivos = false) => peticion(`/profesionales${incluirInactivos ? "?incluirInactivos=1" : ""}`, { token }); // trae profesionales (tambien los inactivos si se pide)
export const crearProfesional = (datos, token) => peticion("/profesionales", { method: "POST", token, body: datos }); // crea un profesional
export const actualizarProfesional = (id, datos, token) => peticion(`/profesionales/${id}`, { method: "PATCH", token, body: datos }); // edita un profesional
export const eliminarProfesional = (id, token) => peticion(`/profesionales/${id}`, { method: "DELETE", token }); // elimina un profesional

export const obtenerServicios = () => peticion("/servicios"); // trae los servicios
export const crearServicio = (datos, token) => peticion("/servicios", { method: "POST", token, body: datos }); // crea un servicio
export const actualizarServicio = (id, datos, token) => peticion(`/servicios/${id}`, { method: "PATCH", token, body: datos }); // edita un servicio
export const eliminarServicio = (id, token) => peticion(`/servicios/${id}`, { method: "DELETE", token }); // elimina un servicio

export const obtenerTurnosCliente = (idCliente, token) => peticion(`/clientes/${idCliente}/turnos`, { token }); // trae los turnos de un cliente
export const obtenerTurnos = (token) => peticion("/turnos", { token }); // trae todos los turnos
export const obtenerTurnosDisponibles = (fecha, idProfesional, token) => peticion(`/turnos/disponibles?fecha=${encodeURIComponent(fecha)}&idProfesional=${encodeURIComponent(idProfesional)}`, { token }); // trae los horarios disponibles
export const obtenerTurnosOcupados = (inicio, fin, token) => peticion(`/turnos/ocupados?inicio=${encodeURIComponent(inicio)}&fin=${encodeURIComponent(fin)}`, { token }); // trae los horarios ocupados en un rango
export const reservarTurno = (datos, token) => peticion("/turnos", { method: "POST", token, body: datos }); // reserva un turno
export const cancelarTurno = (idTurno, token) => peticion(`/turnos/${idTurno}/cancelar`, { method: "PATCH", token }); // cancela un turno
export const actualizarTurno = (idTurno, datos, token) => peticion(`/turnos/${idTurno}`, { method: "PATCH", token, body: datos }); // edita un turno
export const eliminarTurno = (idTurno, token) => peticion(`/turnos/${idTurno}`, { method: "DELETE", token }); // elimina un turno

export const obtenerBloqueos = (token) => peticion("/bloqueos", { token }); // trae los bloqueos
export const obtenerHorarios = (token) => peticion("/horarios", { token }); // trae los horarios semanales
export const guardarBloqueos = (id, body, token) => peticion(`/profesionales/${id}/bloqueos`, { method: "POST", token, body }); // guarda los bloqueos de un profesional
export const guardarHorarios = (id, horarios, token) => peticion(`/profesionales/${id}/horarios`, { method: "PUT", token, body: { horarios } }); // guarda los horarios de un profesional