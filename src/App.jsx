
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'; // Hooks para estado, efectos y cálculos memorizados.
import './App.css'; // Estilos de la aplicación.
import Admin from './components/admin/Admin'; // Panel de administración.
import Inicio from './components/cliente/Inicio'; // Turnero para clientes.
import IniciarSesion from './components/ingreso/IniciarSesion'; // Formularios de acceso y cuenta.
import MisTurnos from './components/cliente/MisTurnos'; // Lista de turnos del cliente.
import WhatsApp from './components/comunes/WhatsApp'; // Acceso flotante a WhatsApp.
import { horariosFijos } from './datos/semilla'; // Horarios de respaldo si no hay franjas en la base.
import { actualizarProfesional, actualizarServicio, actualizarTurno, cancelarTurno, crearProfesional, crearServicio, eliminarProfesional, eliminarServicio, eliminarTurno, guardarBloqueos, guardarHorarios, loginCliente, loginConGoogle, obtenerBloqueos, obtenerHorarios, obtenerProfesionales, obtenerServicios, obtenerTurnos, obtenerTurnosCliente, obtenerTurnosDisponibles, obtenerTurnosOcupados, registrarCliente, reservarTurno, restablecerPassword, solicitarRecuperacion, verificarToken } from './servicios/api'; // Funciones para comunicarse con el backend.
import { sePuedeCancelar, formatoFecha, bloqueosDeLaFecha, patronDelDia, horariosDeLaSemana, horariosPasados, esDiaCerrado, estadoDelTurno, datosDelDia, fechaAIso, horaAMinutos, minutosAHora } from './utilidades/funciones'; // Funciones compartidas para fechas, horarios y estados de turnos.

// App.jsx es el cerebro de la aplicación: guarda todo el estado (sesión, profesionales,
// servicios y turnos), se comunica con el backend y decide qué pantalla mostrar:
// login, turnero del cliente o panel de administración.
// Si te preguntan "¿dónde se hace X?", buscá las funciones con Ctrl+F por su nombre
// (iniciarSesion, registrarTurno, anularTurno, etc.) o por el texto del botón entre comillas.

const today = new Date(); // Fecha local al cargar la aplicación.
const calendarStart = new Date(today); // Copia para fijar el primer día reservable.
const calendarEnd = new Date(today); // Copia para fijar el último día reservable.
calendarStart.setHours(0, 0, 0, 0); // Comienza el rango a medianoche de hoy.
calendarEnd.setDate(calendarEnd.getDate() + 30); // Extiende el rango treinta días.
calendarEnd.setHours(23, 59, 59, 999); // Incluye el día final completo.
const initialCalendarDate = fechaAIso(calendarStart); // Convierte el inicio a YYYY-MM-DD.
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''; // Lee el ID público de Google configurado en Vite.

function App() {
  // Estado de la sesión y de las pantallas de acceso (login, registro, recuperar contraseña).
  const [vista, setVista] = useState('cliente'); // Vista inicial que se muestra después del ingreso.
  const [token, setToken] = useState(() => { try { return localStorage.getItem('token') ?? ''; } catch { return ''; } }); // Restaura el token guardado si localStorage está disponible.
  const [currentUser, setCurrentUser] = useState(() => { try { return JSON.parse(localStorage.getItem('currentUser') ?? 'null'); } catch { return null; } }); // Restaura el perfil guardado.
  const sesionIniciada = Boolean(token && currentUser); // La sesión requiere token y datos de usuario.

  const [pantallaAcceso, setPantallaAcceso] = useState(() => { // Elige la pantalla inicial según la URL.
    try { return new URLSearchParams(window.location.search).get('reset') ? 'restablecer' : 'ingreso'; } catch { return 'ingreso'; } // Abre cambio de clave si viene el parámetro reset.
  });
  const [correoIngreso, setCorreoIngreso] = useState(''); // Guarda el usuario o correo del formulario de login.
  const [claveIngreso, setClaveIngreso] = useState(''); // Guarda la contraseña del login.
  const [tokenRecuperacion, setTokenRecuperacion] = useState(() => { try { return new URLSearchParams(window.location.search).get('reset') ?? ''; } catch { return ''; } }); // Lee el token de recuperación desde la URL.
  const [correoRecuperacion, setCorreoRecuperacion] = useState(''); // Guarda el correo para solicitar recuperación.
  const [claveNueva, setClaveNueva] = useState(''); // Guarda la contraseña nueva antes de enviarla.
  const [formularioRegistro, setFormularioRegistro] = useState({ nombre: '', apellido: '', email: '', telefono: '', password: '' }); // Guarda temporalmente los datos de registro.
  const [avisoAcceso, setAvisoAcceso] = useState({ type: 'idle', message: 'Primero iniciá sesión para acceder al turnero.' }); // Muestra el resultado de las acciones de acceso.

  // Datos que se piden a la base: profesionales, servicios y turnos que se muestran en pantalla.
  const [profesionales, setProfesionales] = useState([]); // Lista de profesionales activos para reservar.
  const [todosProfesionales, setTodosProfesionales] = useState([]); // Lista completa que necesita el administrador.
  const [servicios, setServicios] = useState([]); // Catálogo de servicios disponibles.

  const [profesionalSeleccionado, setProfesionalSeleccionado] = useState(null); // ID del profesional elegido en el turnero.
  const [servicioSeleccionado, setServicioSeleccionado] = useState(null); // ID del servicio elegido.
  const [fechaSeleccionada, setFechaSeleccionada] = useState(initialCalendarDate); // Día elegido; por defecto, hoy.
  const [horaSeleccionada, setHoraSeleccionada] = useState('09:00'); // Hora elegida antes de cargar la disponibilidad.
  const [nombreCliente, setNombreCliente] = useState(''); // Nombre que muestra y valida el formulario.
  const [telefonoCliente, setTelefonoCliente] = useState(''); // Teléfono que se guarda junto al turno.

  const [turnosConfirmados, setTurnosConfirmados] = useState([]); // Turnos normalizados para la pantalla activa.

  const [aviso, setAviso] = useState({ type: 'idle', message: 'Elegí profesional, día y horario para reservar.' }); // Mensaje del turnero o panel.
  const [enviando, setSubmitting] = useState(false); // Evita enviar otra reserva mientras la actual está pendiente.

  const [horariosOcupadosApi, setHorariosOcupadosApi] = useState([]); // Slots ocupados para la fecha seleccionada.
  const [cargandoDisponibilidad, setLoadingAvailability] = useState(true); // Indica que la consulta diaria sigue en curso.
  const [bloqueosPorFecha, setBloqueosPorFecha] = useState([]); // Bloqueos puntuales cargados desde la API.
  const [horarioLaboral, setHorarioLaboral] = useState([]); // Horarios semanales configurados por profesional.
  const [rangoReservado, setBookedRange] = useState([]); // Turnos ocupados de todo el rango del calendario.
  const [errorCarga, setErrorCarga] = useState(''); // Error de carga que se muestra si faltan datos esenciales.
  const [intentoRecarga, setIntentoRecarga] = useState(0); // Contador que vuelve a disparar la carga inicial.

  // Selecciones por defecto del turnero: si el profesional/servicio ya no existe, elige el primero.
  useEffect(() => { if (profesionales.length > 0 && !profesionales.some((b) => b.id === profesionalSeleccionado)) setProfesionalSeleccionado(profesionales[0].id); }, [profesionales, profesionalSeleccionado]); // Selecciona el primer profesional si el actual ya no existe.
  useEffect(() => { if (servicios.length > 0 && !servicios.some((s) => s.id === servicioSeleccionado)) setServicioSeleccionado(servicios[0].id); }, [servicioSeleccionado, servicios]); // Selecciona el primer servicio si el actual ya no existe.
  useEffect(() => { setNombreCliente(currentUser?.name ?? ''); setTelefonoCliente(String(currentUser?.phone ?? '').replace(/\D/g, '')); }, [currentUser]); // Precarga los datos de la cuenta en el formulario de reserva.

  // Cerrar la sesión automáticamente cuando el backend rechaza el token (error 401 o 403).
  const expulsarPorSesion = useCallback(() => {
    setToken(''); setCurrentUser(null); setTurnosConfirmados([]); // Borra la sesión y los turnos que dependían de ella.
    try { localStorage.removeItem('token'); localStorage.removeItem('currentUser'); history.replaceState(null, '', window.location.pathname); } catch {} // Limpia almacenamiento y parámetros de URL si el navegador lo permite.
    setPantallaAcceso('ingreso'); setCorreoIngreso(''); setClaveIngreso(''); // Vuelve al login sin conservar las credenciales del formulario.
    setAvisoAcceso({ type: 'error', message: 'Tu sesión venció. Iniciá sesión de nuevo para continuar.' }); // Explica por qué se cerró la sesión.
  }, []); // No depende de valores externos.

  // Comprobar al abrir la app que el token guardado siga siendo válido.
  useEffect(() => {
    let cancelado = false; // Evita actualizar estado si el efecto se desmonta.
    if (!token || !currentUser) return; // No valida cuando todavía no hay una sesión restaurada.
    verificarToken(token)
      .then(() => { if (cancelado) return; setAvisoAcceso({ type: 'success', message: currentUser.role === 'admin' ? 'Bienvenido administrador.' : `Sesión iniciada con ${currentUser.email}.` }); }) // Muestra un mensaje de bienvenida si el token es válido.
      .catch((error) => { if (!cancelado && (error?.status === 401 || error?.status === 403)) expulsarPorSesion(); }); // Cierra la sesión si el servidor rechaza el token.
    return () => { cancelado = true; }; // Marca la petición como obsoleta al cambiar las dependencias.
  }, [token, currentUser, expulsarPorSesion]); // Revalida si cambian los datos de sesión.

  // Traer los profesionales activos desde la API (los que se pueden reservar en el turnero).
  const cargarProfesionales = useCallback(async () => {
    if (!token) return; // La ruta de profesionales requiere autenticación.
    try {
      const p = await obtenerProfesionales(token); // Pide solo los profesionales activos.
      if (Array.isArray(p)) setProfesionales(p.map((x) => ({ id: x.idProfesional, name: String(x.nombre).trim(), email: x.email ?? '', telefono: x.telefono ?? '' }))); // Convierte los campos de la API al modelo de la interfaz.
    } catch (error) { console.warn('No se pudieron obtener los profesionales:', error); } // Registra el fallo para diagnóstico.
  }, [token]); // Actualiza la función cuando cambia el token.

  // Traer todos los profesionales, incluidos los inactivos (solo para el panel de administración).
  const cargarTodosProfesionales = useCallback(async () => {
    if (!token) return; // No consulta rutas privadas sin sesión.
    try {
      const p = await obtenerProfesionales(token, true); // Pide también los profesionales inactivos para administración.
      if (Array.isArray(p)) setTodosProfesionales(p.map((x) => ({ id: x.idProfesional, name: String(x.nombre).trim(), email: x.email ?? '', telefono: x.telefono ?? '', activo: x.activo !== false }))); // Normaliza los datos y conserva el estado activo.
    } catch (error) { console.warn('No se pudieron obtener todos los profesionales:', error); } // Registra el fallo para diagnóstico.
  }, [token]); // Actualiza la función cuando cambia el token.

  // Traer el catálogo de servicios con su precio y duración en minutos.
  const cargarServicios = useCallback(async () => {
    try {
      const s = await obtenerServicios(); // Obtiene el catálogo público de servicios.
      if (Array.isArray(s)) setServicios(s.map((x) => ({ id: x.idServicio, name: x.nombre, price: x.precio, durationMinutes: x.duracion_minutos }))); // Adapta la respuesta al formato que usan los componentes.
    } catch (error) { console.warn('No se pudieron obtener los servicios:', error); } // Registra el fallo para diagnóstico.
  }, []); // No depende de la sesión.

  // Carga inicial: pide en paralelo todo lo necesario después de iniciar sesión
  // (profesionales, servicios, bloqueos, horarios y turnos ocupados del calendario).
  useEffect(() => {
    if (!token) return; // Espera la sesión para consultar las rutas privadas.
    let cancelado = false; // Evita actualizar datos si cambia la sesión durante la carga.
    const valor = (resultado, etiqueta) => {
      if (resultado.status === 'rejected') { console.warn(`[carga inicial] Falló ${etiqueta}:`, resultado.reason); return null; } // Informa qué petición falló sin cancelar las demás.
      return resultado.value; // Devuelve el resultado de una petición exitosa.
    };
    Promise.allSettled([obtenerProfesionales(token), obtenerProfesionales(token, true), obtenerServicios(), obtenerBloqueos(token), obtenerHorarios(token), obtenerTurnosOcupados(initialCalendarDate, fechaAIso(calendarEnd), token)]) // Ejecuta las consultas independientes en paralelo aunque alguna falle.
      .then(([rp, rpa, rs, rb, rh, ro]) => {
        if (cancelado) return; // Ignora resultados de una sesión anterior.
        const fallidas = []; // Acumula las consultas fallidas o catálogos vacíos.
        const p = valor(rp, 'profesionales') ?? (fallidas.push('profesionales'), null); // Obtiene los profesionales activos.
        const pa = valor(rpa, 'todos los profesionales') ?? (fallidas.push('todos los profesionales'), null); // Obtiene la lista completa para administración.
        const s = valor(rs, 'servicios') ?? (fallidas.push('servicios'), null); // Obtiene los servicios.
        const b = valor(rb, 'bloqueos') ?? (fallidas.push('bloqueos'), null); // Obtiene los bloqueos puntuales.
        const h = valor(rh, 'horarios') ?? (fallidas.push('horarios'), null); // Obtiene los horarios semanales.
        const o = valor(ro, 'turnos ocupados') ?? (fallidas.push('turnos ocupados'), null); // Obtiene las reservas del rango visible.
        if (Array.isArray(p)) setProfesionales(p.map((x) => ({ id: x.idProfesional, name: String(x.nombre).trim(), email: x.email ?? '', telefono: x.telefono ?? '' }))); // Guarda los profesionales activos normalizados.
        if (Array.isArray(pa)) setTodosProfesionales(pa.map((x) => ({ id: x.idProfesional, name: String(x.nombre).trim(), email: x.email ?? '', telefono: x.telefono ?? '', activo: x.activo !== false }))); // Guarda profesionales activos e inactivos.
        if (Array.isArray(s)) setServicios(s.map((x) => ({ id: x.idServicio, name: x.nombre, price: x.precio, durationMinutes: x.duracion_minutos }))); // Guarda los servicios normalizados.
        if (Array.isArray(b)) setBloqueosPorFecha(b); // Actualiza bloqueos si la respuesta es una lista.
        if (Array.isArray(h)) setHorarioLaboral(h); // Actualiza horarios si la respuesta es una lista.
        if (Array.isArray(o)) setBookedRange(o); // Actualiza la agenda si la respuesta es una lista.
        if (Array.isArray(p) && p.length === 0) fallidas.push('profesionales'); // Informa si no hay profesionales configurados.
        if (Array.isArray(s) && s.length === 0) fallidas.push('servicios'); // Informa si no hay servicios configurados.
        setErrorCarga(fallidas.length ? `No se pudo cargar: ${fallidas.join(', ')}. Revisá que el backend esté corriendo y que haya profesionales y servicios en la base.` : ''); // Muestra los errores acumulados o limpia el aviso anterior.
      });
    return () => { cancelado = true; }; // Cancela actualizaciones pendientes al repetir el efecto.
  }, [token, intentoRecarga]); // Vuelve a cargar al cambiar sesión o pedir un reintento.

  // Volver a pedir los turnos ocupados del calendario para actualizar la agenda tras reservar o cancelar.
  const refrescarOcupados = useCallback(() => {
    if (!token) return; // No consulta datos protegidos sin sesión.
    obtenerTurnosOcupados(initialCalendarDate, fechaAIso(calendarEnd), token)
      .then((o) => { if (Array.isArray(o)) setBookedRange(o); }) // Actualiza el rango si la API devuelve una lista.
      .catch((error) => { if (error?.status === 401) expulsarPorSesion(); }); // Cierra la sesión si el token dejó de ser válido.
  }, [token, expulsarPorSesion]); // Recrea la función al cambiar la sesión.

  // Utilidades de horas: convierten lo que manda el backend a formato HH:MM y calculan
  // el final de cada turno y los bloques de 30 minutos que ocupa.
  const normalizarHoraApi = useCallback((valor) => {
    if (!valor) return ''; // Devuelve vacío si no hay una hora para procesar.
    const s = String(valor).trim(); // Convierte el valor a texto y quita espacios.
    const hhmmss = s.includes('T') ? s.split('T')[1].replace('Z', '') : s; // Extrae la parte horaria si llega una fecha ISO.
    const p = hhmmss.slice(0, 8).split(':'); // Separa horas, minutos y segundos.
    if (!p[1]) { console.warn('[horaApi] No se pudo normalizar la hora que llegó del backend:', valor); return ''; } // Informa si la hora recibida no tiene minutos.
    return `${p[0].padStart(2, '0')}:${p[1].padStart(2, '0')}`; // Devuelve la hora en formato HH:MM.
  }, []); // No usa valores externos.

  const finDelTurno = useCallback((inicio, horaFin, duracion) => {
    const fin = normalizarHoraApi(horaFin); // Normaliza la hora de finalización recibida.
    if (fin) return fin; // Usa el final que informó el backend si está disponible.
    const ini = normalizarHoraApi(inicio); // Normaliza la hora de inicio como alternativa.
    if (!ini) return ''; // No puede calcular el final sin hora de inicio.
    const dur = Number(duracion) > 0 ? Number(duracion) : 30; // Usa la duración recibida o treinta minutos como respaldo.
    return minutosAHora(horaAMinutos(ini) + dur); // Suma la duración y convierte el resultado a HH:MM.
  }, [normalizarHoraApi]); // Reutiliza el normalizador de horas.

  const horasDelIntervalo = useCallback((inicio, horaFin, duracion) => {
    const ini = normalizarHoraApi(inicio); // Normaliza el inicio del turno.
    const fin = finDelTurno(inicio, horaFin, duracion); // Obtiene el final exacto o lo calcula.
    if (!ini || !fin) return []; // Devuelve una lista vacía si faltan datos válidos.
    const horas = []; // Acumula los slots ocupados por el turno.
    for (let m = horaAMinutos(ini); m < horaAMinutos(fin); m += 30) horas.push(minutosAHora(m)); // Agrega cada bloque de treinta minutos.
    return horas; // Devuelve los slots para comparar disponibilidad.
  }, [normalizarHoraApi, finDelTurno]); // Usa las funciones para normalizar y calcular horas.

  // Consultar qué horarios están ocupados para el profesional y la fecha elegidos.
  const idPedidoDisponibilidad = useRef(0); // Identifica la última consulta de disponibilidad solicitada.
  const cargarDisponibilidad = useCallback(() => {
    if (!token || !fechaSeleccionada || !profesionalSeleccionado) return; // Espera los datos necesarios para consultar.
    const idPedido = ++idPedidoDisponibilidad.current; // Marca esta consulta como la más reciente.
    setLoadingAvailability(true); // Activa el indicador de carga.
    obtenerTurnosDisponibles(fechaSeleccionada, profesionalSeleccionado, token)
      .then((r) => {
        if (idPedido !== idPedidoDisponibilidad.current) return; // Ignora la respuesta si ya hay una consulta más nueva.
        const horas = (r?.turnosOcupados ?? []).flatMap((t) => horasDelIntervalo(t.horaInicio, t.horaFin, t.duracionReal)); // Expande cada turno ocupado a slots de media hora.
        setHorariosOcupadosApi([...new Set(horas)]); // Quita duplicados y guarda las horas ocupadas.
      })
      .catch((error) => { if (idPedido === idPedidoDisponibilidad.current && error?.status === 401) expulsarPorSesion(); }) // Expulsa al usuario solo por error de autenticación actual.
      .finally(() => { if (idPedido === idPedidoDisponibilidad.current) setLoadingAvailability(false); }); // Quita la carga solo para la consulta vigente.
  }, [token, fechaSeleccionada, profesionalSeleccionado, horasDelIntervalo, expulsarPorSesion]); // Recalcula cuando cambia la fecha, profesional o sesión.
  useEffect(() => { cargarDisponibilidad(); }, [cargarDisponibilidad]); // Consulta de nuevo al cambiar los datos de disponibilidad.

  // "Mis turnos" del cliente: trae únicamente las reservas de la cuenta logueada.
  const cargarMisTurnos = useCallback(async () => {
    if (!currentUser?.idCliente || !token) return; // Necesita una cuenta vinculada y una sesión.
    try {
      const res = await obtenerTurnosCliente(currentUser.idCliente, token); // Pide las reservas asociadas al cliente.
      const lista = Array.isArray(res) ? res : (res?.turnos ?? res?.data ?? []); // Admite los formatos de respuesta usados por la API.
      if (!Array.isArray(lista)) return; // No actualiza el estado si la respuesta no es una lista.
      setTurnosConfirmados(lista.map((t) => { // Convierte cada reserva al formato que espera la interfaz.
        const fechaIso = fechaAIso(t.fecha), hora = normalizarHoraApi(t.horaInicio); // Normaliza fecha y hora de inicio.
        const estado = estadoDelTurno(t.estado, fechaIso, hora); // Calcula el estado visible del turno.
        return { id: t.idTurno, emailCliente: currentUser.email, idProfesional: t.idProfesional ?? null, idServicio: t.idServicio ?? null, nombreProfesional: t.profesional, nombreServicio: t.servicio, precioServicio: t.precioTotal, fecha: fechaIso, hora, horaFin: normalizarHoraApi(t.horaFin), duracion: Number(t.duracionReal) || 30, nombreCliente: currentUser.name, estado, ...datosDelDia(fechaIso) }; // Conserva los datos necesarios para mostrar y operar sobre el turno.
      }));
    } catch (error) { if (error?.status === 401) expulsarPorSesion(); } // Cierra la sesión si el servidor rechaza el token.
  }, [currentUser, token, expulsarPorSesion, normalizarHoraApi]); // Recalcula si cambian usuario, token o normalizador.
  useEffect(() => { if (sesionIniciada && currentUser?.role !== 'admin') cargarMisTurnos(); }, [sesionIniciada, cargarMisTurnos, currentUser?.role]); // Carga las reservas al iniciar una sesión de cliente.

  // Mantener "Mis turnos" actualizado: recarga al volver a la pestaña y cada 20 segundos.
  useEffect(() => {
    if (!sesionIniciada || currentUser?.role === 'admin') return; // Solo actualiza automáticamente la vista del cliente.
    const onVisible = () => { if (document.visibilityState === 'visible') cargarMisTurnos(); }; // Recarga cuando el usuario vuelve a la pestaña.
    document.addEventListener('visibilitychange', onVisible); // Escucha cambios de visibilidad del navegador.
    const id = setInterval(() => { if (document.visibilityState === 'visible') cargarMisTurnos(); }, 20000); // Actualiza los turnos visibles cada veinte segundos.
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); }; // Quita el temporizador y el evento al desmontar.
  }, [sesionIniciada, currentUser?.role, cargarMisTurnos]); // Reinicia la actualización si cambia la sesión.

  // Agenda del administrador: trae los turnos de todos los clientes.
  const cargarTurnosAdmin = useCallback(async () => {
    if (!token) return; // No consulta el panel privado sin sesión.
    try {
      const res = await obtenerTurnos(token); // Pide todos los turnos para administración.
      const lista = Array.isArray(res) ? res : (res?.turnos ?? res?.data ?? []); // Admite respuestas en lista o dentro de data/turnos.
      if (!Array.isArray(lista)) return; // Conserva el estado actual si la respuesta no es una lista.
      setTurnosConfirmados(lista.map((t) => { // Normaliza cada turno para las vistas compartidas.
        const fechaIso = fechaAIso(t.fecha), hora = normalizarHoraApi(t.horaInicio); // Convierte la fecha y hora a formatos locales.
        const estado = estadoDelTurno(t.estado, fechaIso, hora); // Calcula el estado que debe presentar la interfaz.
        return { id: t.idTurno, idCliente: t.idCliente ?? null, emailCliente: t.email ?? '', idProfesional: t.idProfesional ?? null, idServicio: t.idServicio ?? null, nombreProfesional: t.profesional, nombreServicio: t.servicio, precioServicio: t.precioTotal, fecha: fechaIso, hora, horaFin: normalizarHoraApi(t.horaFin), duracion: Number(t.duracionReal) || 30, nombreCliente: t.nombreCliente ?? '', telefonoCliente: String(t.telefono ?? '').replace(/\D/g, ''), estado, ...datosDelDia(fechaIso) }; // Guarda identificadores, detalles y datos de contacto.
      }));
    } catch (error) { if (error?.status === 401) expulsarPorSesion(); } // Cierra la sesión si el servidor rechaza el token.
  }, [token, expulsarPorSesion, normalizarHoraApi]); // Actualiza la función al cambiar sesión o normalizador.
  useEffect(() => { if (sesionIniciada && currentUser?.role === 'admin') cargarTurnosAdmin(); }, [sesionIniciada, cargarTurnosAdmin, currentUser?.role]); // Carga la agenda al entrar como administrador.

  // Agrupar los turnos ocupados por profesional y fecha para saber qué horarios están tomados.
  const intervalosReservados = useMemo(() => {
    const snap = {}; // Agrupa intervalos según profesional y fecha.
    const meter = (idProfesional, dayKey, inicio, horaFin, duracion) => {
      if (idProfesional == null || dayKey == null) return; // Omite reservas sin profesional o fecha.
      const ini = normalizarHoraApi(inicio); // Normaliza el inicio del turno.
      const fin = finDelTurno(inicio, horaFin, duracion); // Obtiene el final de la reserva.
      if (!ini || !fin) return; // Omite intervalos con horas inválidas.
      const bs = snap[idProfesional] ?? (snap[idProfesional] = {}); // Crea el índice del profesional si aún no existe.
      const lista = bs[dayKey] ?? (bs[dayKey] = []); // Crea la lista de intervalos de ese día.
      lista.push({ inicio: ini, fin, inicioMin: horaAMinutos(ini), finMin: horaAMinutos(fin) }); // Guarda horas y minutos para comparar cruces.
    };
    rangoReservado.forEach((t) => meter(t.idProfesional, fechaAIso(t.fecha), t.horaInicio, t.horaFin, t.duracionReal)); // Incorpora turnos cargados para todo el calendario.
    turnosConfirmados.forEach((b) => {
      if (b.estado === 'Cancelado') return; // Los turnos cancelados ya no ocupan horario.
      meter(b.idProfesional, b.fecha, b.hora, b.horaFin, b.duracion); // Incorpora turnos de la vista activa.
    });
    return snap; // Devuelve el índice de intervalos ocupados.
  }, [rangoReservado, turnosConfirmados, normalizarHoraApi, finDelTurno]); // Recalcula si cambian las fuentes de turnos.

  const turnosOcupados = useMemo(() => {
    const snap = {}; // Guarda slots ocupados por profesional y fecha.
    const meter = (idProfesional, dayKey, time) => {
      if (idProfesional == null || dayKey == null || !time) return; // Ignora datos incompletos.
      const bs = snap[idProfesional] ?? (snap[idProfesional] = {}); // Prepara el índice del profesional.
      bs[dayKey] = [...(bs[dayKey] ?? []), time]; // Agrega el horario a la lista de ese día.
    };
    Object.entries(intervalosReservados).forEach(([idProfesional, porFecha]) => {
      Object.entries(porFecha).forEach(([dayKey, intervalos]) => {
        intervalos.forEach(({ inicio, fin }) => {
          for (let m = horaAMinutos(inicio); m < horaAMinutos(fin); m += 30) {
            meter(idProfesional, dayKey, minutosAHora(m)); // Expande el intervalo en bloques de treinta minutos.
          }
        });
      });
    });
    return snap; // Devuelve el índice que usan las reglas de disponibilidad.
  }, [intervalosReservados]); // Recalcula si cambian los intervalos.

  // Cálculo del día elegido en el calendario: qué horarios existen y cuáles se pueden reservar.
  const profesionalActual = profesionales.find((b) => b.id === profesionalSeleccionado) ?? profesionales[0] ?? null; // Obtiene el profesional elegido o el primero de la lista.
  const servicioActual = servicios.find((s) => s.id === servicioSeleccionado) ?? servicios[0] ?? null; // Obtiene el servicio elegido o el primero de la lista.
  const duracionServicioSeleccionado = Number(servicioActual?.durationMinutes) > 0 ? Number(servicioActual.durationMinutes) : 30; // Usa la duración del servicio o treinta minutos como respaldo.
  const diaSeleccionado = new Date(`${fechaSeleccionada}T00:00:00`); // Crea una fecha local sin desfase horario.
  const patronDiaSeleccionado = patronDelDia(diaSeleccionado); // Obtiene la clave del día de la semana.
  const fechaFormateada = formatoFecha(diaSeleccionado); // Prepara las etiquetas de fecha para mostrar.
  const diaActual = { id: patronDiaSeleccionado ?? 'dom', label: fechaFormateada.label, date: fechaFormateada.date }; // Agrupa los datos del día seleccionados.
  const horariosDelDia = patronDiaSeleccionado ? horariosDeLaSemana(horarioLaboral, profesionalSeleccionado, patronDiaSeleccionado, horariosFijos) : []; // Lee los horarios de trabajo o devuelve una lista vacía.
  const horariosBloqueadosLocales = patronDiaSeleccionado ? [...(turnosOcupados[profesionalSeleccionado]?.[fechaSeleccionada] ?? []), ...bloqueosDeLaFecha(bloqueosPorFecha, profesionalSeleccionado, fechaSeleccionada, horariosDelDia)] : horariosDelDia; // Combina reservas y bloqueos para el día.
  const horariosPasadosHoy = horariosPasados(fechaSeleccionada, horariosDelDia); // Calcula los horarios que ya pasaron hoy.
  // Horarios que NO se pueden reservar: ocupados, bloqueados, ya pasados o que chocan con otro turno.
  const horariosNoDisponibles = (() => {
    const ocupados = new Set([...horariosBloqueadosLocales, ...horariosOcupadosApi, ...horariosPasadosHoy]); // Une las fuentes de horarios no reservables.
    const intervalos = intervalosReservados[profesionalSeleccionado]?.[fechaSeleccionada] ?? []; // Obtiene los intervalos del profesional y día actual.
    if (intervalos.length > 0 && duracionServicioSeleccionado > 0) {
      horariosDelDia.forEach((slot) => {
        if (ocupados.has(slot)) return; // No vuelve a evaluar un horario ya ocupado.
        const inicioSlot = horaAMinutos(slot); // Convierte el comienzo del slot a minutos.
        const finSlot = inicioSlot + duracionServicioSeleccionado; // Calcula el final según la duración del servicio.
        if (intervalos.some((iv) => inicioSlot < iv.finMin && finSlot > iv.inicioMin)) ocupados.add(slot); // Marca el slot si se cruza con otra reserva.
      });
    }
    return [...ocupados]; // Devuelve los horarios sin duplicados.
  })();
  // Horarios que sí se pueden reservar: son los que ve el cliente como botones disponibles.
  const horariosLibres = horariosDelDia.filter((s) => !horariosNoDisponibles.includes(s)); // Conserva solo los slots disponibles.
  useEffect(() => { if (horariosLibres.length === 0) { setHoraSeleccionada(''); return; } if (!horariosLibres.includes(horaSeleccionada)) setHoraSeleccionada(horariosLibres[0]); }, [horariosLibres, horaSeleccionada]); // Mantiene seleccionada una hora libre.
  const horaEstaOcupada = horaSeleccionada ? horariosNoDisponibles.includes(horaSeleccionada) : true; // Considera ocupada una selección vacía o bloqueada.
  const esDomingoOLunes = esDiaCerrado(diaSeleccionado.getDay()); // Comprueba si el día está cerrado.
  const fueraDeRango = diaSeleccionado < calendarStart || diaSeleccionado > calendarEnd; // Comprueba que la fecha esté dentro de la ventana reservable.

  // Al elegir un día en el calendario: valida que esté dentro del mes permitido y que no sea domingo ni lunes.
  const cambiarFechaCalendario = (nextDate) => {
    const nextDateObject = new Date(`${nextDate}T00:00:00`); // Interpreta el valor del calendario como fecha local.
    if (Number.isNaN(nextDateObject.getTime())) return; // Ignora fechas inválidas.
    if (nextDateObject < calendarStart || nextDateObject > calendarEnd) { setAviso({ type: 'error', message: 'Solo se pueden pedir turnos desde hoy hasta dentro de un mes.' }); return; } // Rechaza fechas fuera del período reservable.
    if (esDiaCerrado(nextDateObject.getDay())) { setAviso({ type: 'error', message: 'No se pueden pedir turnos los domingos ni los lunes. Elegí de martes a sábado.' }); return; } // Rechaza los días de cierre.
    setFechaSeleccionada(nextDate); // Guarda la fecha válida elegida.
  };

  // Botón "Cerrar sesión": borra el token y el usuario guardados y vuelve a la pantalla de login.
  const cerrarSesion = () => {
    setToken(''); setCurrentUser(null); setTurnosConfirmados([]); // Borra los datos de sesión del estado de React.
    try { localStorage.removeItem('token'); localStorage.removeItem('currentUser'); history.replaceState(null, '', window.location.pathname); } catch {} // Quita la sesión persistida y limpia la URL.
    setVista('cliente'); setPantallaAcceso('ingreso'); setCorreoIngreso(''); setClaveIngreso(''); // Regresa a la pantalla de ingreso.
    setFormularioRegistro({ nombre: '', apellido: '', email: '', telefono: '', password: '' }); // Limpia los datos del formulario de registro.
    setAvisoAcceso({ type: 'idle', message: 'Primero iniciá sesión para acceder al turnero.' }); // Restablece el mensaje inicial.
  };

  // Login con mail/usuario y contraseña. Si es admin abre el panel; si es cliente abre el turnero.
  const iniciarSesion = async (event) => {
    event.preventDefault(); // Evita que el formulario recargue la página.
    const cred = correoIngreso.trim(), pass = claveIngreso; // Limpia espacios del usuario y conserva la clave tal cual.
    if (!cred || !pass) { setAvisoAcceso({ type: 'error', message: 'Completá usuario/mail y contraseña para iniciar sesión.' }); return; } // Exige ambos campos.
    try {
      setAvisoAcceso({ type: 'idle', message: 'Iniciando sesión...' }); // Informa que la autenticación está en curso.
      const r = await loginCliente(cred, pass); // Envía las credenciales al backend.
      if (r?.role === 'admin') {
        const admin = { idCliente: null, idAdmin: r.admin?.idAdmin ?? null, name: r.admin?.nombre ?? 'Administrador', email: r.admin?.email ?? cred, role: 'admin', usuario:r.admin?.usuario ?? '' }; // Prepara el perfil administrativo.
        setToken(r.token); setCurrentUser(admin); // Guarda token y usuario en el estado.
        try { localStorage.setItem('token', r.token); localStorage.setItem('currentUser', JSON.stringify(admin)); } catch {} // Persiste la sesión para la próxima carga.
        setVista('admin'); setAvisoAcceso({ type: 'success', message: 'Acceso de administrador habilitado.' }); // Abre el panel y confirma el ingreso.
      } else {
        const u = { idCliente: r.cliente?.idCliente ?? null, name: r.cliente?.nombre ?? cred.split('@')[0], email: cred, role: 'cliente', phone: r.cliente?.telefono ?? '' }; // Prepara el perfil del cliente.
        setToken(r.token); setCurrentUser(u); // Guarda token y usuario en el estado.
        try { localStorage.setItem('token', r.token); localStorage.setItem('currentUser', JSON.stringify(u)); } catch {} // Persiste la sesión para la próxima carga.
        setVista('cliente'); setAvisoAcceso({ type: 'success', message: `Sesión iniciada con ${cred}.` }); // Abre el turnero y confirma el ingreso.
      }
    } catch (error) { setAvisoAcceso({ type: 'error', message: error.message || 'Credenciales incorrectas.' }); } // Muestra el error devuelto por el backend.
  };

  // Login con Google: recibe la credencial verificada de Google y guarda la sesión del cliente.
  const ingresarConGoogle = async (credential) => {
    setAvisoAcceso({ type: 'idle', message: 'Verificando tu cuenta de Google...' }); // Indica que se está comprobando la cuenta.
    try {
      const r = await loginConGoogle(credential); // Envía la credencial de Google al backend.
      const email = r.cliente?.email ?? ''; // Lee el correo verificado del cliente.
      const u = {
        idCliente: r.cliente?.idCliente ?? null, // Guarda el identificador de cliente de la base.
        name: r.cliente?.nombre || email.split('@')[0] || 'Cliente', // Usa el nombre o parte del correo como etiqueta.
        email, // Conserva el correo verificado.
        role: 'cliente', // Define el rol de la sesión.
        phone: String(r.cliente?.telefono ?? '').replace(/\D/g, ''), // Conserva solo los dígitos del teléfono.
      };
      setToken(r.token); setCurrentUser(u); // Activa la sesión en React.
      try { localStorage.setItem('token', r.token); localStorage.setItem('currentUser', JSON.stringify(u)); } catch {} // Guarda la sesión en el navegador.
      setVista('cliente'); // Muestra el turnero.
      setAvisoAcceso({ type: 'success', message: `Sesión iniciada con ${email}.` }); // Confirma qué cuenta inició sesión.
    } catch (error) {
      setAvisoAcceso({ type: 'error', message: error.message || 'No pudimos iniciar sesión con Google. Volvé a intentar.' }); // Muestra el motivo del error.
    }
  };
  const googleSinConfigurar = () => {
    setAvisoAcceso({
      type: 'error',
      message: 'Falta configurar VITE_GOOGLE_CLIENT_ID (front) y GOOGLE_CLIENT_ID (back). Mientras tanto, entrá con tu mail y contraseña.',
    }); // Explica cómo iniciar sesión si Google todavía no está configurado.
  };
  const falloGoogle = (mensaje) => setAvisoAcceso({ type: 'error', message: mensaje }); // Muestra los errores del proveedor de Google.

  // Registro de un cliente nuevo (valida nombre, apellido, mail, teléfono y contraseña).
  const crearCuenta = async (event) => {
    event.preventDefault(); // Evita la recarga automática del formulario.
    const { nombre, apellido, email, telefono, password } = formularioRegistro; // Separa los datos ingresados por el usuario.
    if (!nombre.trim() || !apellido.trim() || !email.trim() || !password.trim() || !telefono.trim()) { setAvisoAcceso({ type: 'error', message: 'Completá nombre, apellido, mail, contraseña y whatsapp para registrarte.' }); return; } // Exige todos los campos.
    if (!/\p{L}/u.test(nombre) || /\d/.test(nombre)) { setAvisoAcceso({ type: 'error', message: 'El nombre debe contener letras y no números.' }); return; } // Rechaza nombres sin letras o con números.
    if (!/\p{L}/u.test(apellido) || /\d/.test(apellido)) { setAvisoAcceso({ type: 'error', message: 'El apellido debe contener letras y no números.' }); return; } // Rechaza apellidos sin letras o con números.
    if (!/^[0-9]{6,20}$/.test(telefono.trim())) { setAvisoAcceso({ type: 'error', message: 'El teléfono debe contener solo números (entre 6 y 20 dígitos).' }); return; } // Exige entre seis y veinte dígitos.
    if (password.length < 8) { setAvisoAcceso({ type: 'error', message: 'La contraseña tiene que tener al menos 8 caracteres.' }); return; } // Exige una contraseña de ocho caracteres como mínimo.
    try {
      setAvisoAcceso({ type: 'idle', message: 'Creando tu cuenta...' }); // Indica que se está enviando el registro.
      await registrarCliente({ nombre: nombre.trim(), apellido: apellido.trim(), email: email.trim(), telefono: telefono.trim(), password }); // Envía los datos limpios al backend.
      setPantallaAcceso('ingreso'); setCorreoIngreso(email.trim()); setClaveIngreso(''); // Abre el login y precarga el correo.
      setAvisoAcceso({ type: 'success', message: `¡Cuenta creada! Ya podés iniciar sesión con ${email.trim()}.` }); // Confirma que el registro terminó.
    } catch (error) { setAvisoAcceso({ type: 'error', message: error.message || 'Error al registrar el cliente.' }); } // Muestra el error de registro.
  };

  // Recuperar contraseña: pide por mail el link para restablecerla.
  const pedirRecuperacion = async (event) => {
    event.preventDefault(); // Evita la recarga automática del formulario.
    const mail = correoRecuperacion.trim(); // Quita espacios del correo ingresado.
    if (!mail) { setAvisoAcceso({ type: 'error', message: 'Escribí el mail de tu cuenta.' }); return; } // Exige que se indique un correo.
    try {
      setAvisoAcceso({ type: 'idle', message: 'Enviando el link de recuperación...' }); // Indica que la solicitud está en curso.
      const r = await solicitarRecuperacion(mail); // Pide al backend que envíe el enlace.
      setAvisoAcceso({ type: 'success', message: r?.mensaje || 'Si el mail está registrado, te enviamos un link.' }); // Mantiene una respuesta genérica por privacidad.
    } catch (error) { setAvisoAcceso({ type: 'error', message: error.message || 'No pudimos enviar el link.' }); } // Informa si la solicitud falló.
  };

  // Guardar la contraseña nueva usando el token que vino en el link del mail.
  const cambiarClave = async (event) => {
    event.preventDefault(); // Evita la recarga automática del formulario.
    if (!tokenRecuperacion) { setAvisoAcceso({ type: 'error', message: 'El link no es válido. Pedí uno nuevo.' }); return; } // Exige el token incluido en el enlace.
    if (claveNueva.length < 8) { setAvisoAcceso({ type: 'error', message: 'La contraseña tiene que tener al menos 8 caracteres.' }); return; } // Exige una clave de ocho caracteres como mínimo.
    try {
      setAvisoAcceso({ type: 'idle', message: 'Guardando la nueva contraseña...' }); // Indica que el cambio está en curso.
      await restablecerPassword(tokenRecuperacion, claveNueva); // Envía el token y la nueva contraseña al backend.
      try { history.replaceState(null, '', window.location.pathname); } catch {} // Quita el token de la barra de direcciones.
      setTokenRecuperacion(''); setClaveNueva(''); setCorreoRecuperacion(''); // Limpia los datos de recuperación.
      setPantallaAcceso('ingreso'); // Vuelve a la pantalla de login.
      setAvisoAcceso({ type: 'success', message: 'Contraseña actualizada. Iniciá sesión con tu nueva clave.' }); // Confirma el cambio de contraseña.
    } catch (error) { setAvisoAcceso({ type: 'error', message: error.message || 'No pudimos cambiar la contraseña.' }); } // Informa si el backend rechazó el cambio.
  };

  // Botón "Confirmar turno": valida los datos, envía la reserva a la API y refresca la agenda.
  const registrarTurno = async (event) => {
    event.preventDefault(); // Evita que el formulario recargue la página.
    if (!nombreCliente.trim() || !telefonoCliente.trim()) { setAviso({ type: 'error', message: 'Completá tu nombre y teléfono para confirmar el turno.' }); return; } // Exige nombre y teléfono.
    if (!/\p{L}/u.test(nombreCliente) || /\d/.test(nombreCliente)) { setAviso({ type: 'error', message: 'El nombre debe contener letras y no números.' }); return; } // Rechaza nombres sin letras o con números.
    if (!/^[0-9]{6,20}$/.test(telefonoCliente.trim())) { setAviso({ type: 'error', message: 'El teléfono debe contener solo números (entre 6 y 20 dígitos).' }); return; } // Exige entre seis y veinte dígitos.
    if (!currentUser?.idCliente) { setAviso({ type: 'error', message: 'Tu cuenta no está vinculada a un cliente de la base. Iniciá sesión con tu cuenta registrada.' }); return; } // Exige una cuenta de cliente asociada a la base.
    if (esDomingoOLunes) { setAviso({ type: 'error', message: 'No se pueden pedir turnos los domingos ni los lunes. Elegí de martes a sábado.' }); return; } // Impide reservar durante los días de cierre.
    if (fueraDeRango) { setAviso({ type: 'error', message: 'Solo se pueden pedir turnos desde hoy hasta dentro de un mes.' }); return; } // Impide reservar fuera del rango habilitado.
    if (!horaSeleccionada || horaEstaOcupada) { setAviso({ type: 'error', message: 'Elegí un horario disponible antes de confirmar.' }); return; } // Exige un horario libre.
    if (enviando) return; // Evita duplicar una solicitud en curso.
    try {
      setSubmitting(true); // Marca el formulario como enviado.
      setAviso({ type: 'idle', message: 'Confirmando tu turno...' }); // Muestra que se está procesando la reserva.
      await reservarTurno({ idCliente: currentUser.idCliente, idProfesional: profesionalSeleccionado, idServicio: servicioSeleccionado, fecha: fechaSeleccionada, horaInicio: horaSeleccionada, telefono: telefonoCliente.trim() }, token); // Envía la selección al backend para validar y guardar.
      setAviso({ type: 'success', message: `Turno confirmado para ${nombreCliente.trim()} con ${profesionalActual.name} (${servicioActual.name}, $${servicioActual.price.toLocaleString('es-AR')}) el ${fechaFormateada.label} ${fechaFormateada.date} a las ${horaSeleccionada}.` }); // Muestra el resumen de la reserva confirmada.
      setNombreCliente(currentUser?.name ?? ''); setTelefonoCliente(String(currentUser?.phone ?? '').replace(/\D/g, '')); setHoraSeleccionada(''); // Restablece los campos personales y la hora seleccionada.
      cargarDisponibilidad(); refrescarOcupados(); if (currentUser?.role === 'admin') await cargarTurnosAdmin(); else await cargarMisTurnos(); // Actualiza disponibilidad y turnos después de reservar.
    } catch (error) {
      if (error?.status === 401) expulsarPorSesion(); // Cierra la sesión si el token venció.
      else setAviso({ type: 'error', message: error.message || 'Error al reservar el turno.' }); // Muestra otros errores de reserva.
    }
    finally { setSubmitting(false); } // Habilita nuevamente el formulario al terminar.
  };

  const cantidadOcupados = horariosDelDia.length - horariosLibres.length; // Cuenta los horarios del día que no están disponibles.
  const emailUsuario = currentUser?.email ?? ''; // Usa un correo vacío si no hay usuario.
  // Separar los turnos del cliente en pendientes y expirados, ordenados por fecha y hora.
  const turnosDelUsuario = useMemo(
    () => turnosConfirmados.filter((b) => b.emailCliente === emailUsuario).slice().sort((l, r) => `${l.fecha}T${l.hora}`.localeCompare(`${r.fecha}T${r.hora}`)), // Filtra por usuario y ordena cronológicamente.
    [turnosConfirmados, emailUsuario] // Recalcula si cambian los turnos o el correo actual.
  );
  const turnosPendientes = turnosDelUsuario.filter((b) => b.estado === 'Confirmado'); // Conserva los turnos que siguen confirmados.
  const turnosExpirados = turnosDelUsuario.filter((b) => b.estado === 'Expirado'); // Separa los turnos que ya vencieron.
  const proximosTurnos = turnosPendientes.slice(0, 3); // Limita la vista previa a tres reservas.

  // Cancelar un turno: pide confirmación, avisa a la API y actualiza la agenda.
  const anularTurno = async (bookingId) => {
    if (!window.confirm('¿Seguro que querés cancelar este turno?')) return; // Pide confirmación antes de cancelar.
    try { await cancelarTurno(bookingId, token); setAviso({ type: 'success', message: 'Turno cancelado correctamente.' }); cargarDisponibilidad(); refrescarOcupados(); if (currentUser?.role === 'admin') await cargarTurnosAdmin(); else await cargarMisTurnos(); } // Cancela, informa y actualiza datos de agenda.
    catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al cancelar el turno.' }); } // Cierra sesión si venció o muestra el error recibido.
  };

  // Reprogramar un turno: cambia la fecha y la hora por las nuevas que eligió el cliente.
  const reprogramarTurno = async (bookingId, fecha, hora) => {
    if (!window.confirm('¿Confirmás el nuevo día y horario?')) return; // Confirma antes de cambiar la reserva.
    try {
      setAviso({ type: 'idle', message: 'Reprogramando tu turno...' }); // Muestra que el cambio está en curso.
      await actualizarTurno(bookingId, { fecha, horaInicio: hora }, token); // Envía la nueva fecha y hora al backend.
      setTurnosConfirmados((p) => p.map((b) => (b.id === bookingId ? { ...b, fecha, hora, ...datosDelDia(fecha) } : b))); // Actualiza el turno visible sin esperar otra carga.
      cargarDisponibilidad(); refrescarOcupados(); // Recarga los horarios para reflejar el cambio.
      await cargarMisTurnos(); // Sincroniza la lista del cliente con el servidor.
      setAviso({ type: 'success', message: 'Turno reprogramado correctamente.' }); // Confirma que el cambio se guardó.
    } catch (error) {
      if (error.status === 401) expulsarPorSesion(); // Cierra la sesión si el token venció.
      else setAviso({ type: 'error', message: error.message || 'Error al reprogramar el turno.' }); // Muestra el error de reprogramación.
    }
  };

  const dividirNombre = (nombreCompleto) => {
    const partes = String(nombreCompleto).trim().split(/\s+/); // Separa el nombre completo por espacios.
    return { nombre: partes[0] ?? '', apellido: partes.slice(1).join(' ') }; // Devuelve la primera palabra como nombre y el resto como apellido.
  };
  // Alta, baja y edición de profesionales desde el panel del administrador.
  const registrarProfesional = async (nombreCompleto, email, telefono) => {
    const { nombre, apellido } = dividirNombre(nombreCompleto); // Separa nombre y apellido para el backend.
    const tel = String(telefono ?? '').trim(); // Normaliza el teléfono ingresado.
    if (tel && !/^[0-9]{6,20}$/.test(tel)) return { ok: false, error: 'El teléfono debe contener solo números (entre 6 y 20 dígitos).' }; // Valida el teléfono solo si se informó.
    try {
      await crearProfesional({ nombre, apellido, email: String(email ?? '').trim(), telefono: tel || null }, token); // Envía los datos del nuevo profesional.
      await cargarProfesionales(); // Actualiza la lista activa del turnero.
      await cargarTodosProfesionales(); // Actualiza la lista de administración.
      return { ok: true }; // Informa al formulario que se completó el alta.
    } catch (error) { if (error.status === 401) expulsarPorSesion(); return { ok: false, error: error.message || 'Error al agregar el profesional.' }; } // Devuelve el error al formulario y cierra sesión si expiró.
  };
  const editarProfesional = async (id, nombreCompleto, email, telefono) => {
    const { nombre, apellido } = dividirNombre(nombreCompleto); // Separa nombre y apellido para el backend.
    const tel = String(telefono ?? '').trim(); // Normaliza el teléfono ingresado.
    if (tel && !/^[0-9]{6,20}$/.test(tel)) return { ok: false, error: 'El teléfono debe contener solo números (entre 6 y 20 dígitos).' }; // Valida el teléfono solo si se informó.
    try {
      await actualizarProfesional(id, { nombre, apellido, email: String(email ?? '').trim(), telefono: tel || null }, token); // Envía los cambios del profesional.
      await cargarProfesionales(); // Actualiza la lista activa del turnero.
      await cargarTodosProfesionales(); // Actualiza la lista de administración.
      return { ok: true }; // Informa al formulario que se guardó el cambio.
    } catch (error) { if (error.status === 401) expulsarPorSesion(); return { ok: false, error: error.message || 'Error al actualizar el profesional.' }; } // Devuelve el error al formulario y cierra sesión si expiró.
  };
  const borrarProfesional = async (id) => {
    if (!window.confirm('¿Eliminar a este profesional? Sus turnos se mantienen, pero ya no recibirá reservas nuevas.')) return { ok: false }; // Pide confirmación y conserva la lista si se cancela.
    try {
      await eliminarProfesional(id, token); // Envía la eliminación al backend.
      await cargarProfesionales(); // Actualiza la lista activa del turnero.
      await cargarTodosProfesionales(); // Actualiza la lista completa del panel.
      return { ok: true }; // Informa al formulario que terminó la operación.
    } catch (error) { if (error.status === 401) expulsarPorSesion(); return { ok: false, error: error.message || 'Error al eliminar el profesional.' }; } // Devuelve el error y cierra sesión si expiró.
  };
  const cambiarActivoProfesional = async (id, activo) => {
    try {
      await actualizarProfesional(id, { activo: !activo }, token); // Invierte el estado activo actual.
      await cargarProfesionales(); // Refresca la lista que permite reservar.
      await cargarTodosProfesionales(); // Refresca la lista administrativa.
      return true; // Indica que el cambio se guardó.
    } catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al cambiar el estado del profesional.' }); return false; } // Cierra sesión o muestra el error.
  };

  // Alta, edición y baja de servicios del catálogo (nombre, precio y duración).
  const registrarServicio = async (name, price, durationMinutes) => {
    try {
      await crearServicio({ nombre: name, precio: price, duracion_minutos: durationMinutes }, token); // Envía el nuevo servicio al backend.
      await cargarServicios(); // Vuelve a cargar el catálogo.
      return true; // Informa que el servicio se agregó.
    } catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al agregar el servicio.' }); return false; } // Cierra sesión o muestra el error.
  };
  const editarServicio = async (id, name, price, durationMinutes) => {
    try {
      await actualizarServicio(id, { nombre: name, precio: price, duracion_minutos: durationMinutes }, token); // Envía los cambios del servicio.
      await cargarServicios(); // Vuelve a cargar el catálogo actualizado.
      return true; // Informa que la edición se guardó.
    } catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al actualizar el servicio.' }); return false; } // Cierra sesión o muestra el error.
  };
  const borrarServicio = async (id) => {
    if (!window.confirm('¿Eliminar este servicio del catálogo?')) return false; // Pide confirmación antes de eliminar.
    try {
      await eliminarServicio(id, token); // Envía la eliminación al backend.
      await cargarServicios(); // Actualiza el catálogo visible.
      return true; // Informa que el servicio se eliminó.
    } catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al eliminar el servicio.' }); return false; } // Cierra sesión o muestra el error.
  };

  // Guardar los bloqueos puntuales (días/horas no disponibles) de un profesional.
  const guardarBloqueosFecha = useCallback(async (idProfesional, fecha, body) => {
    try {
      await guardarBloqueos(idProfesional, { fecha, ...body }, token); // Guarda los bloqueos del profesional y fecha.
      const b = await obtenerBloqueos(token); // Vuelve a consultar todos los bloqueos guardados.
      if (Array.isArray(b)) setBloqueosPorFecha(b); // Sincroniza el estado si la respuesta es una lista.
      return true; // Informa que el guardado terminó correctamente.
    } catch (error) {
      if (error?.status === 401) expulsarPorSesion(); // Cierra la sesión si el token venció.
      return false; // Informa al panel que no se pudo guardar.
    }
  }, [token, expulsarPorSesion]); // Actualiza la función al cambiar la sesión.
  // Guardar los horarios de trabajo semanales de cada profesional.
  const guardarHorariosSemanales = useCallback(async (idProfesional, horarios) => {
    try {
      await guardarHorarios(idProfesional, horarios, token); // Guarda el horario semanal del profesional.
      const h = await obtenerHorarios(token); // Vuelve a consultar los horarios actualizados.
      if (Array.isArray(h)) setHorarioLaboral(h); // Sincroniza el estado local con el servidor.
      return true; // Informa al panel que el guardado terminó.
    } catch (error) {
      if (error?.status === 401) expulsarPorSesion(); // Cierra la sesión si el token venció.
      return false; // Informa que no se pudieron guardar los horarios.
    }
  }, [token, expulsarPorSesion]); // Actualiza la función al cambiar la sesión.

  // Editar un turno desde el panel del administrador (profesional, servicio, fecha, hora, estado o cliente).
  const editarTurno = async (bookingId, updates) => {
    try {
      setAviso({ type: 'idle', message: 'Guardando el turno...' }); // Indica que la actualización está en curso.
      await actualizarTurno(bookingId, {
        idProfesional: updates.idProfesional ? Number(updates.idProfesional) : undefined, // Incluye el profesional solo si fue seleccionado.
        idServicio: updates.idServicio ? Number(updates.idServicio) : undefined, // Incluye el servicio solo si fue seleccionado.
        fecha: updates.fecha || undefined, // Omite la fecha si no se modificó.
        horaInicio: updates.hora || undefined, // Omite la hora si no se modificó.
        estado: ['Confirmado', 'Completado', 'NoSePresento', 'Cancelado'].includes(updates.estado) ? updates.estado : undefined, // Envía solo estados permitidos.
        nombreCliente: updates.nombreCliente !== undefined ? updates.nombreCliente : undefined, // Incluye el nombre si el formulario lo modificó.
        telefono: updates.telefonoCliente, // Envía el teléfono editado del cliente.
      }, token); // Actualiza el turno con los campos que cambiaron.
      setTurnosConfirmados((p) => p.map((b) => { if (b.id !== bookingId) return b; const nb = profesionales.find((x) => x.id === Number(updates.idProfesional)) ?? profesionales[0]; const ns = servicios.find((x) => x.id === Number(updates.idServicio)) ?? servicios[0]; return { ...b, ...updates, idProfesional: updates.idProfesional != null ? Number(updates.idProfesional) : b.idProfesional, nombreProfesional: nb?.name ?? b.nombreProfesional, nombreServicio: ns?.name ?? b.nombreServicio, precioServicio: ns?.price ?? b.precioServicio, ...datosDelDia(updates.fecha) }; })); // Actualiza en pantalla la reserva que se editó.
      await cargarTurnosAdmin(); refrescarOcupados(); // Recarga la agenda y la disponibilidad.
      setAviso({ type: 'success', message: 'Turno actualizado en la base de datos.' }); // Confirma que el backend guardó los cambios.
      return true; // Indica que la edición terminó correctamente.
    } catch (error) {
      if (error.status === 401) expulsarPorSesion(); // Cierra la sesión si el token venció.
      else setAviso({ type: 'error', message: error.message || 'Error al actualizar el turno.' }); // Muestra otros errores de actualización.
      return false; // Informa al panel que no se pudo editar.
    }
  };
  // Eliminar un turno definitivamente desde el panel del administrador.
  const borrarTurno = async (bookingId) => {
    if (!window.confirm('¿Eliminar este turno definitivamente?')) return; // Pide confirmación para eliminar de forma permanente.
    try {
      await eliminarTurno(bookingId, token); // Elimina el turno en el backend.
      setTurnosConfirmados((p) => p.filter((b) => b.id !== bookingId)); // Lo quita inmediatamente de la vista.
      cargarDisponibilidad(); refrescarOcupados(); // Actualiza horarios disponibles.
      await cargarTurnosAdmin(); // Sincroniza el listado completo.
      setAviso({ type: 'success', message: 'Turno eliminado definitivamente.' }); // Confirma la eliminación.
    } catch (error) {
      if (error.status === 401) expulsarPorSesion(); // Cierra la sesión si el token venció.
      else setAviso({ type: 'error', message: error.message || 'Error al eliminar el turno.' }); // Muestra el error recibido.
    }
  };
  // Navegación: "Mis turnos" abre la lista del cliente y "volver" regresa al turnero.
  const verMisTurnos = () => { setVista('mis-turnos'); try { history.pushState({ view: 'mis-turnos' }, '', '#mis-turnos'); } catch {} }; // Abre los turnos del cliente y agrega la ruta al historial.
  const volverAlCliente = () => { setVista('cliente'); try { history.pushState({ view: 'cliente' }, '', window.location.pathname); } catch {} }; // Vuelve al turnero y actualiza la ruta del historial.

  // Sincronizar la vista cuando el usuario usa los botones Atrás/Adelante del navegador.
  useEffect(() => {
    const onPop = () => {
      const isMyBookings = window.location.hash === '#mis-turnos'; // Comprueba qué vista indica la URL.
      setVista(isMyBookings ? 'mis-turnos' : 'cliente'); // Sincroniza la vista al usar atrás o adelante.
    };
    window.addEventListener('popstate', onPop); // Escucha la navegación del historial del navegador.
    return () => window.removeEventListener('popstate', onPop); // Quita el listener al desmontar el componente.
  }, []); // Registra el listener una sola vez.

  // Si no hay sesión (o se está restableciendo la contraseña), muestra la pantalla de login/registro/recuperación.
  if (!sesionIniciada || tokenRecuperacion) return ( // Muestra acceso o recuperación antes de cualquier vista privada.
    <>
      {/* El formulario recibe los estados y las acciones para login, registro y recuperación. */}
      <IniciarSesion pantallaAcceso={pantallaAcceso} avisoAcceso={avisoAcceso} ingresarConGoogle={ingresarConGoogle} googleClientId={GOOGLE_CLIENT_ID} googleSinConfigurar={googleSinConfigurar} falloGoogle={falloGoogle} iniciarSesion={iniciarSesion} crearCuenta={crearCuenta} pedirRecuperacion={pedirRecuperacion} cambiarClave={cambiarClave} correoIngreso={correoIngreso} claveIngreso={claveIngreso} correoRecuperacion={correoRecuperacion} claveNueva={claveNueva} onMostrarIngreso={() => setPantallaAcceso('ingreso')} onMostrarRegistro={() => setPantallaAcceso('registro')} onMostrarRecuperar={() => setPantallaAcceso('recuperar')} formularioRegistro={formularioRegistro} setCorreoIngreso={setCorreoIngreso} setClaveIngreso={setClaveIngreso} setCorreoRecuperacion={setCorreoRecuperacion} setClaveNueva={setClaveNueva} setFormularioRegistro={setFormularioRegistro} />
      <WhatsApp /> {/* Mantiene disponible el acceso flotante a WhatsApp. */}
    </>
  );
  // Si el cliente todavía no tiene cargados profesionales/servicios, muestra "Cargando datos..." o el error con los botones "Reintentar" y "Cerrar sesión".
  if (currentUser?.role !== 'admin' && (profesionales.length === 0 || servicios.length === 0)) return ( // Espera los catálogos del turnero o presenta el error de carga.
    <main className="simple-page" style={{ display: 'grid', placeItems: 'center', alignContent: 'center', gap: '1.5rem', minHeight: '100svh', textAlign: 'center' }}>
      <div style={{ display: 'grid', gap: '0.65rem', maxWidth: '34rem' }}>
        <p role="alert" style={{ color: errorCarga ? 'var(--err)' : 'var(--text-mid)', margin: 0 }}>
          {errorCarga || 'Cargando datos...'} {/* Muestra el error o indica que la carga sigue en curso. */}
        </p>
        {errorCarga && (
          <p style={{ color: 'var(--text-low)', fontSize: '0.92rem', margin: 0 }}>
            {/* BUSCAR TEXTO: No pudimos cargar la agenda. Podés reintentar o cerrar sesión e entrar de nuevo. · No pudimos cargar la agenda. Podes reintentar o cerrar sesion e entrar de nuevo. */}No pudimos cargar la agenda. Podés reintentar o cerrar sesión e entrar de nuevo.
          </p>
        )}
      </div>
      {errorCarga && (
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          {/* Reintenta la carga de catálogos y agenda. */}
          <button
            type="button"
            onClick={() => { setErrorCarga(''); setIntentoRecarga((n) => n + 1); }}
            style={{ minHeight: '48px', padding: '0 1.6rem', borderRadius: 'var(--radius-sm)', border: 'none', background: 'var(--gold-gradient)', color: '#241a08', fontWeight: 700, cursor: 'pointer' }}
          >
            {/* BUSCAR BOTON: Reintentar · boton reintentar */}Reintentar
          </button>
          {/* Cierra la sesión para permitir otro ingreso. */}
          <button
            type="button"
            onClick={cerrarSesion}
            style={{ minHeight: '48px', padding: '0 1.6rem', borderRadius: 'var(--radius-sm)', background: 'var(--card-soft)', color: 'var(--text-hi)', border: '1px solid var(--line)', fontWeight: 600, cursor: 'pointer' }}
          >
            {/* BUSCAR BOTON: Cerrar sesión · Cerrar sesion · boton cerrar sesion */}Cerrar sesión
          </button>
        </div>
      )}
    </main>
  );
  // Render principal según el rol y la pantalla:
  // - role "admin"            -> <Admin/>        (panel de administración)
  // - vista "mis-turnos"      -> <MisTurnos/>    (turnos del cliente)
  // - cualquier otro caso     -> <Inicio/>       (turnero para reservar)
  return ( // Renderiza la vista privada según el rol y la pantalla actual.
    <>
      {/* Elige entre el panel administrativo, los turnos del cliente y el turnero. */}
      {currentUser?.role === 'admin' ? (
        <Admin todosProfesionales={todosProfesionales} profesionales={profesionales} turnos={turnosConfirmados} currentUser={currentUser} bloqueosPorFecha={bloqueosPorFecha} errorCarga={errorCarga} avisoGlobal={aviso} horarioLaboral={horarioLaboral} onRegistrarProfesional={registrarProfesional} onRegistrarServicio={registrarServicio} onBorrarProfesional={borrarProfesional} onBorrarTurno={borrarTurno} onBorrarServicio={borrarServicio} onCerrarSesion={cerrarSesion} onGuardarBloqueos={guardarBloqueosFecha} onGuardarHorarios={guardarHorariosSemanales} onCambiarActivoProfesional={cambiarActivoProfesional} onEditarProfesional={editarProfesional} onEditarTurno={editarTurno} onEditarServicio={editarServicio} servicios={servicios} horariosFijos={horariosFijos} />
      ) : vista === 'mis-turnos' ? (
        <MisTurnos calendarMax={fechaAIso(calendarEnd)} calendarMin={initialCalendarDate} sePuedeCancelar={sePuedeCancelar} currentUser={currentUser} bloqueosPorFecha={bloqueosPorFecha} turnosExpirados={turnosExpirados} horarioLaboral={horarioLaboral} onVolver={volverAlCliente} onCancelarTurno={anularTurno} onReprogramarTurno={reprogramarTurno} turnosPendientes={turnosPendientes} turnosOcupados={turnosOcupados} horariosFijos={horariosFijos} />
      ) : (
        <Inicio horariosLibres={horariosLibres} profesionales={profesionales} profesionalActual={profesionalActual} servicioActual={servicioActual} diaActual={diaActual} nombreCliente={nombreCliente} telefonoCliente={telefonoCliente} bloqueosPorFecha={bloqueosPorFecha} horariosDelDia={horariosDelDia} horarioLaboral={horarioLaboral} aviso={aviso} registrarTurno={registrarTurno} cargandoDisponibilidad={cargandoDisponibilidad} proximosTurnos={proximosTurnos} cantidadOcupados={cantidadOcupados} onCerrarSesion={cerrarSesion} onVerMisTurnos={verMisTurnos} currentUser={currentUser} profesionalSeleccionado={profesionalSeleccionado} servicioSeleccionado={servicioSeleccionado} fechaSeleccionada={fechaSeleccionada} horaSeleccionada={horaSeleccionada} horaEstaOcupada={horaEstaOcupada} setNombreCliente={setNombreCliente} setTelefonoCliente={setTelefonoCliente} setProfesionalSeleccionado={setProfesionalSeleccionado} setServicioSeleccionado={setServicioSeleccionado} setFechaSeleccionada={cambiarFechaCalendario} setHoraSeleccionada={setHoraSeleccionada} servicios={servicios} enviando={enviando} horariosFijos={horariosFijos} horariosNoDisponibles={horariosNoDisponibles} turnosOcupados={turnosOcupados} diaCalendarMin={initialCalendarDate} diaCalendarMax={fechaAIso(calendarEnd)} />
      )}
      <WhatsApp /> {/* Mantiene disponible el acceso flotante a WhatsApp. */}
    </>
  );
}
export default App;