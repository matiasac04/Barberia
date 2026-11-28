// ═══════════════════════════════════════════════════════════════════
// ÍNDICE DEL ARCHIVO — funciones y secciones (línea exacta)
// ═══════════════════════════════════════════════════════════════════
//   Constantes (today, GOOGLE_CLIENT_ID...) → L109
//   App()                                 → L120
//   Estado global                         → L121
//   useEffect sincronización selección    → L219
//   expulsarPorSesion()                   → L230
//   useEffect verificar token             → L243
//   cargarProfesionales()                 → L256
//   cargarTodosProfesionales()            → L266
//   cargarServicios()                     → L275
//   useEffect carga inicial               → L298
//   refrescarOcupados()                   → L333
//   normalizarHoraApi()                   → L351
//   cargarDisponibilidad()                → L388
//   useEffect cargarDisponibilidad        → L403
//   cargarMisTurnos()                     → L409
//   useEffect cargarMisTurnos/auto-refresco → L426/430
//   cargarTurnosAdmin()                   → L440
//   useEffect cargarTurnosAdmin           → L455
//   turnosOcupados (useMemo)              → L485
//   Datos derivados                       → L506
//   cambiarFechaCalendario()              → L566
//   cerrarSesion()                        → L576
//   iniciarSesion()                       → L591
//   ingresarConGoogle()                   → L624
//   crearCuenta()                         → L659
//   pedirRecuperacion()                   → L678
//   cambiarClave()                        → L692
//   registrarTurno()                      → L712
//   Datos derivados vista cliente         → L735
//   anularTurno()/reprogramarTurno()      → L755/763
//   dividirNombre()                       → L781
//   registrarProfesional()                → L787
//   editarProfesional()                   → L799
//   borrarProfesional()                   → L812
//   cambiarActivoProfesional()            → L822
//   registrarServicio()                   → L833
//   editarServicio()                      → L840
//   borrarServicio()                      → L849
//   guardarBloqueosFecha()                → L861
//   guardarHorariosSemanales()            → L874
//   editarTurno()                         → L890
//   borrarTurno()                         → L915
//   verMisTurnos()/volverAlCliente()      → L931/932
// ═══════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════
// App.jsx — EL CORAZÓN DE LA APLICACIÓN (estado global + orquestador)
// ═══════════════════════════════════════════════════════════════════
// ¿CÓMO FUNCIONA ESTE ARCHIVO?
//
// Este componente es el "cerebro" de toda la SPA. Su trabajo es:
//   1. CENTRALIZAR EL ESTADO: guarda TODO lo que necesita la app en un
//      único lugar (sesión, catálogos, selección del turnero, turnos,
//      disponibilidad, bloqueos y horarios). Así todos los componentes
//      ven la misma información y se mantienen sincronizados.
//   2. ORQUESTAR LAS PETICIONES: concentra todas las llamadas al backend
//      (a través de src/servicios/api.js). Decide CUÁNDO pedir datos,
//      QUÉ pedir y QUÉ hacer cuando llegan o fallan.
//   3. CONTROLAR EL FLUJO DE PANTALLAS: según el usuario logueado
//      (role: 'admin' o 'cliente') decide qué vista renderizar:
//      - admin  → Panel de administración (components/admin/Admin.jsx)
//      - client → Turnero para reservar (components/cliente/Inicio.jsx)
//                 o "Mis turnos" (components/cliente/MisTurnos.jsx)
//      - sin sesión → Pantalla de login/registro (IniciarSesion.jsx)
//   4. PASAR DATOS POR PROPS: baja estado y funciones a los hijos
//      (prop-drilling). No usa Context/Redux a propósito: el flujo es
//      unidireccional y fácil de seguir para este tamaño de app.
//
// FLUJO DE DATOS (cómo viaja la información):
//   UI (componentes) → App.jsx (handlers/estado)
//                    → src/servicios/api.js (peticion/fetch)
//                    → Backend Express (server/index.js + rutas)
//                    → SQL Server (BD)
//                    ← respuesta JSON ← vuelve por el mismo camino ← actualiza estado ← re-renderiza UI
//
// REGLAS DE NEGOCIO (aplicadas aquí + en funciones.js):
//   - Domingos (0) y lunes (1): DÍAS CERRADOS (esDiaCerrado).
//   - Ventana de reservas: ÚNICAMENTE desde HOY (00:00) hasta HOY + 30 DÍAS (23:59:59).
//   - Turnos de 30 minutos. Los horarios disponibles salen del HorarioLaboral
//     del profesional (DB). Si NO tiene horario cargado, usa horariosFijos
//     de respaldo (src/datos/semilla.js).
//   - Disponibilidad = horarios del día − (turnos ocupados + bloqueos puntuales/día completo).
//   - Cancelaciones/reprogramaciones cliente: requieren > 24 hs de antelación
//     (validado también en backend para que no se salteen por API).
// ═══════════════════════════════════════════════════════════════════

// ── Imports ──────────────────────────────────────────
import { useCallback, useEffect, useMemo, useState } from 'react';  // Hooks de React
import './App.css';  // Estilos globales de la app
// Componentes de pantalla:
import Admin from './components/admin/Admin';                 // Panel de administración
import Inicio from './components/cliente/Inicio';             // Turnero del cliente
import IniciarSesion from './components/ingreso/IniciarSesion'; // Login y registro
import MisTurnos from './components/cliente/MisTurnos';       // Historial "Mis turnos"
import WhatsApp from './components/comunes/WhatsApp';        // Botón flotante de WhatsApp
// Datos semilla (respaldo de arranque, la DB es la fuente real):
import { horariosFijos } from './datos/semilla';
// Funciones de la API (todas las llamadas al backend, ver src/servicios/api.js):
import { actualizarProfesional, actualizarServicio, actualizarTurno, cancelarTurno, crearProfesional, crearServicio, eliminarProfesional, eliminarServicio, eliminarTurno, guardarBloqueos, guardarHorarios, loginCliente, loginConGoogle, obtenerBloqueos, obtenerHorarios, obtenerProfesionales, obtenerServicios, obtenerTurnos, obtenerTurnosCliente, obtenerTurnosDisponibles, obtenerTurnosOcupados, registrarCliente, reservarTurno, restablecerPassword, solicitarRecuperacion, verificarToken } from './servicios/api';
// Utilidades de fechas/horarios/estados (ver src/utilidades/funciones.js):
import { sePuedeCancelar, formatoFecha, bloqueosDeLaFecha, patronDelDia, horariosDeLaSemana, horariosPasados, esDiaCerrado, estadoDelTurno, datosDelDia, fechaAIso, horaAMinutos, minutosAHora } from './utilidades/funciones';

// ── Constantes de calendario ─────────────────────────
// Ventana de reservas: de HOY (0:00) hasta HOY + 30 días (23:59:59).
// Tanto el turnero como el calendario mensual se limitan a este rango.
const today = new Date(), calendarStart = new Date(today), calendarEnd = new Date(today);
calendarStart.setHours(0, 0, 0, 0); calendarEnd.setDate(calendarEnd.getDate() + 30); calendarEnd.setHours(23, 59, 59, 999);
// Fecha inicial seleccionada en el turnero = hoy, en formato 'YYYY-MM-DD'
// (formato ISO sin hora, que es como espera el backend).
const initialCalendarDate = fechaAIso(calendarStart);
// Client ID público de Google (VITE_ hace que Vite lo inyecte en el build).
// Va en .env local y en las variables del proyecto frontend de Vercel.
// El MISMO valor tiene que estar en GOOGLE_CLIENT_ID del backend: el front
// pide el token y el back verifica que ese token fuera emitido para ese ID.
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

function App() {
  // ── Estado global ────────────────────────────────
  // -------------------------------------------------------------------
  // ESTADO DE SESIÓN
  //   vista      → qué vista muestra el cliente: 'cliente' (turnero)
  //                   o 'mis-turnos' (mis turnos)
  //   token         → el JWT del backend. Al arrancar se lee de localStorage
  //                   para que la sesión sobreviva al recargar la página.
  //   currentUser   → el usuario logueado: { role: 'admin'|'cliente', ... }
  //   sesionIniciada→ ¿hay token Y usuario? Si no → muestra el login.
  // -------------------------------------------------------------------
  const [vista, setVista] = useState('cliente');
  // OJO: el valor inicial de token/currentUser es una FUNCIÓN (() => ...), no un
  // valor directo. Así React la ejecuta UNA sola vez al montar (lazy init) y no
  // en cada render. El try/catch protege contra navegadores que bloquean
  // localStorage (modo incógnito, cookies desactivadas): sin eso, la app entera
  // revienta al arrancar en vez de mostrar el login.
  const [token, setToken] = useState(() => { try { return localStorage.getItem('token') ?? ''; } catch { return ''; } });
  const [currentUser, setCurrentUser] = useState(() => { try { return JSON.parse(localStorage.getItem('currentUser') ?? 'null'); } catch { return null; } });
  // sesionIniciada no es estado: se DERIVA en cada render a partir de token +
  // currentUser. Si ambos tienen valor hay sesión; si falta alguno, se muestra el login.
  const sesionIniciada = Boolean(token && currentUser);

  // Formulario de ingreso: pantalla activa ('ingreso' | 'registro' |
  // 'recuperar' | 'restablecer') y sus campos.
  // Si la URL trae ?reset=<token>, la app abre directamente la pantalla para
  // elegir una nueva contraseña: es el link que llega por mail.
  const [pantallaAcceso, setPantallaAcceso] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('reset') ? 'restablecer' : 'ingreso'; } catch { return 'ingreso'; }
  });
  const [correoIngreso, setCorreoIngreso] = useState(''); const [claveIngreso, setClaveIngreso] = useState('');
  // tokenRecuperacion: token del link del mail (solo vive en memoria + URL).
  // correoRecuperacion y claveNueva: campos de las pantallas de recuperación.
  const [tokenRecuperacion, setTokenRecuperacion] = useState(() => { try { return new URLSearchParams(window.location.search).get('reset') ?? ''; } catch { return ''; } });
  const [correoRecuperacion, setCorreoRecuperacion] = useState('');
  const [claveNueva, setClaveNueva] = useState('');
  const [formularioRegistro, setFormularioRegistro] = useState({ nombre: '', apellido: '', email: '', telefono: '', password: '' });
  // Mensaje que se muestra en la pantalla de ingreso (idle/error/success)
  const [avisoAcceso, setAvisoAcceso] = useState({ type: 'idle', message: 'Primero iniciá sesión para acceder al turnero.' });

  // -------------------------------------------------------------------
  // CATÁLOGO (viene de la API / SQL Server)
  //   profesionales   → profesionales ACTIVOS (los que puede elegir el cliente)
  //   todosProfesionales→ TODOS (activos + inactivos), para el panel de admin
  //   servicios  → el catálogo de servicios (corte, barba, etc.)
  // -------------------------------------------------------------------
  const [profesionales, setProfesionales] = useState([]);
  const [todosProfesionales, setTodosProfesionales] = useState([]);
  const [servicios, setServicios] = useState([]);

  // -------------------------------------------------------------------
  // SELECCIÓN del turnero (el asistente del cliente)
  // Guarda lo que el usuario va eligiendo paso a paso: profesional,
  // servicio, fecha, hora, y sus datos de contacto para confirmar.
  // -------------------------------------------------------------------
  const [profesionalSeleccionado, setProfesionalSeleccionado] = useState(null);
  const [servicioSeleccionado, setServicioSeleccionado] = useState(null);
  const [fechaSeleccionada, setFechaSeleccionada] = useState(initialCalendarDate);
  const [horaSeleccionada, setHoraSeleccionada] = useState('09:00');
  const [nombreCliente, setNombreCliente] = useState(''); const [telefonoCliente, setTelefonoCliente] = useState('');

  // Turnos traídos de la API. Para el cliente son SOLO los suyos,
  // para el admin son TODOS los del negocio.
  const [turnosConfirmados, setTurnosConfirmados] = useState([]);

  // aviso: mensaje de éxito/error/idle en el turnero.
  // enviando: flag que evita el doble envío del formulario.
  const [aviso, setAviso] = useState({ type: 'idle', message: 'Elegí profesional, día y horario para reservar.' });
  const [enviando, setSubmitting] = useState(false);

  // -------------------------------------------------------------------
  // DISPONIBILIDAD (lo que está ocupado / bloqueado)
  //   horariosOcupadosApi → horas ocupadas de la fecha+barbero elegidos
  //   cargandoDisponibilidad → indicador de carga mientras se consulta a la API
  //   bloqueosPorFecha       → bloqueos puntuales del admin (día u horario)
  //   horarioLaboral      → horario semanal por profesional (si está en DB)
  //   rangoReservado         → TODOS los turnos ocupados de los próximos 30
  //                         días, para pintar el calendario mensual
  // -------------------------------------------------------------------
  const [horariosOcupadosApi, setHorariosOcupadosApi] = useState([]);
  const [cargandoDisponibilidad, setLoadingAvailability] = useState(true);
  const [bloqueosPorFecha, setBloqueosPorFecha] = useState([]);
  const [horarioLaboral, setHorarioLaboral] = useState([]);
  const [rangoReservado, setBookedRange] = useState([]);
  // Qué pedido de la carga inicial falló, para no quedar en "Cargando datos..."
  // para siempre sin explicar por qué. Vacío = todo cargó bien.
  const [errorCarga, setErrorCarga] = useState('');
  // Contador que se incrementa al pedir "reintentar". El efecto de carga inicial
  // lo tiene entre sus dependencias, así que basta con tocarlo para que vuelva a
  // pedir todo. Antes no había forma de reintentar: la pantalla de error solo
  // ofrecía cerrar sesión.
  const [intentoRecarga, setIntentoRecarga] = useState(0);

  // ── Sincronización de selección ───────────────────
  // Si el barbero o servicio seleccionado ya no existe en la lista
  // (por ejemplo al recargar datos), se vuelve a seleccionar el primero.
  // Dependencias: el efecto se re-dispara con cada cambio de la lista O de la
  // selección actual. El `if` de guardia es clave: solo setea si la selección
  // es inválida, así no se entra en un bucle infinito de setState → render → effect.
  useEffect(() => { if (profesionales.length > 0 && !profesionales.some((b) => b.id === profesionalSeleccionado)) setProfesionalSeleccionado(profesionales[0].id); }, [profesionales, profesionalSeleccionado]);
  // Mismo mecanismo que el de arriba aplicado al servicio elegido.
  useEffect(() => { if (servicios.length > 0 && !servicios.some((s) => s.id === servicioSeleccionado)) setServicioSeleccionado(servicios[0].id); }, [servicioSeleccionado, servicios]);
  // Pre-carga el nombre y teléfono del cliente logueado en el formulario.
  // Depende de [currentUser]: se re-dispara al loguearse o cambiar de usuario,
  // así los campos quedan llenos con sus datos sin escribirlos a mano.
  useEffect(() => { setNombreCliente(currentUser?.name ?? ''); setTelefonoCliente(String(currentUser?.phone ?? '').replace(/\D/g, '')); }, [currentUser]);

  // ── Sesión y autenticación ───────────────────────
  // Expulsa al usuario: limpia estado + localStorage y vuelve al login.
  // Se usa cuando el token expira o el backend responde 401 (sesión inválida).
  const expulsarPorSesion = useCallback(() => {
    setToken(''); setCurrentUser(null); setTurnosConfirmados([]);
    try { localStorage.removeItem('token'); localStorage.removeItem('currentUser'); history.replaceState(null, '', window.location.pathname); } catch {}
    setPantallaAcceso('ingreso'); setCorreoIngreso(''); setClaveIngreso('');
    setAvisoAcceso({ type: 'error', message: 'Tu sesión venció. Iniciá sesión de nuevo para continuar.' });
  }, []);

  // Al arrancar (y cada vez que cambia el token) le pregunta al backend
  // "¿este token sigue siendo válido?" (GET /verificar).
  // Si no lo es → expulsa. El login con Google devuelve un JWT real firmado
  // por el backend, así que se verifica igual que cualquier otro.
  useEffect(() => {
    let cancelado = false;
    if (!token || !currentUser) return;
    verificarToken(token)
      .then(() => { if (cancelado) return; setAvisoAcceso({ type: 'success', message: currentUser.role === 'admin' ? 'Bienvenido administrador.' : `Sesión iniciada con ${currentUser.email}.` }); })
      .catch(() => { if (!cancelado) expulsarPorSesion(); });
    return () => { cancelado = true; };  // evita setState si el componente se desmontó antes
  }, [token, currentUser, expulsarPorSesion]);

  // ── Carga de datos desde la API ───────────────────
  // Trae los profesionales ACTIVOS y los mapea al formato que usan los
  // componentes: { id, name, email, telefono } (viene como idProfesional,
  // nombre, etc. desde SQL Server).
  const cargarProfesionales = useCallback(async () => {
    if (!token) return;
    try {
      const p = await obtenerProfesionales(token);
      if (Array.isArray(p) && p.length > 0) setProfesionales(p.map((x) => ({ id: x.idProfesional, name: String(x.nombre).trim(), email: x.email ?? '', telefono: x.telefono ?? '' })));
    } catch (error) { console.warn('No se pudieron obtener los profesionales:', error); }
  }, [token]);

  // Igual pero trae TODOS los profesionales (activos e inactivos) con su
  // flag `activo`. Lo usa el panel de admin para poder reactivar bajas.
  const cargarTodosProfesionales = useCallback(async () => {
    if (!token) return;
    try {
      const p = await obtenerProfesionales(token, true);
      if (Array.isArray(p)) setTodosProfesionales(p.map((x) => ({ id: x.idProfesional, name: String(x.nombre).trim(), email: x.email ?? '', telefono: x.telefono ?? '', activo: x.activo !== false })));
    } catch (error) { console.warn('No se pudieron obtener todos los profesionales:', error); }
  }, [token]);

  // Trae el catálogo de servicios y lo mapea a { id, name, price, durationMinutes }.
  const cargarServicios = useCallback(async () => {
    try {
      const s = await obtenerServicios();
      if (Array.isArray(s) && s.length > 0) setServicios(s.map((x) => ({ id: x.idServicio, name: x.nombre, price: x.precio, durationMinutes: x.duracion_minutos })));
    } catch (error) { console.warn('No se pudieron obtener los servicios:', error); }
  }, []);

  // ── Carga inicial de datos (Profesionales/Servicios/Bloqueos/Horarios) ──
  // Primer render CON SESIÓN: lanza 6 llamadas a la API EN PARALELO (Promise.allSettled):
  //   1. profesionales activos    4. bloqueos del admin
  //   2. todos los profesionales  5. horarios laborales
  //   3. servicios                6. turnos ocupados de los próximos 30 días
  // Se usa allSettled y NO all porque antes el fallo de UNA sola request
  // (por ejemplo /bloqueos) rechazaba el Promise entero y dejaba profesionales
  // y servicios sin cargar, sin mostrar ningún error. Ahora cada request se
  // aplica por separado: las que funcionan cargan igual, y las que fallan se
  // anotan en la consola + en errorCarga (que se muestra en pantalla).
  // `cancelado` evita pisar el estado si el componente se desmonta antes.
  //
  // OJO: depende de `token` a propósito. /horarios, /bloqueos, /turnos/ocupados y
  // /turnos/disponibles exigen token, así que sin sesión esta tanda fallaría
  // entera. Con el token en las dependencias, los 6 requests se re-disparan
  // cuando el usuario se loguea y la agenda carga recién, con datos de verdad.
  useEffect(() => {
    if (!token) return;
    let cancelado = false;
    // valor(): si la request se rechazó devuelve null (y avisa por consola),
    // si salió bien devuelve la respuesta para seguir mapeándola normal.
    const valor = (resultado, etiqueta) => {
      if (resultado.status === 'rejected') { console.warn(`[carga inicial] Falló ${etiqueta}:`, resultado.reason); return null; }
      return resultado.value;
    };
    Promise.allSettled([obtenerProfesionales(token), obtenerProfesionales(token, true), obtenerServicios(), obtenerBloqueos(token), obtenerHorarios(token), obtenerTurnosOcupados(initialCalendarDate, fechaAIso(calendarEnd), token)])
      .then(([rp, rpa, rs, rb, rh, ro]) => {
        if (cancelado) return;
        const fallidas = [];
        // Truco del `?? (fallidas.push(...), null)`: si valor() devolvió null
        // (request rechazada), el paréntesis con coma ejecuta el push (anota la
        // falla) y devuelve null. Si valor() devolvió datos, el ?? los usa tal cual.
        const p = valor(rp, 'profesionales') ?? (fallidas.push('profesionales'), null);
        const pa = valor(rpa, 'todos los profesionales') ?? (fallidas.push('todos los profesionales'), null);
        const s = valor(rs, 'servicios') ?? (fallidas.push('servicios'), null);
        const b = valor(rb, 'bloqueos') ?? (fallidas.push('bloqueos'), null);
        const h = valor(rh, 'horarios') ?? (fallidas.push('horarios'), null);
        const o = valor(ro, 'turnos ocupados') ?? (fallidas.push('turnos ocupados'), null);
        if (Array.isArray(p) && p.length > 0) setProfesionales(p.map((x) => ({ id: x.idProfesional, name: String(x.nombre).trim(), email: x.email ?? '', telefono: x.telefono ?? '' })));
        if (Array.isArray(pa)) setTodosProfesionales(pa.map((x) => ({ id: x.idProfesional, name: String(x.nombre).trim(), email: x.email ?? '', telefono: x.telefono ?? '', activo: x.activo !== false })));
        if (Array.isArray(s) && s.length > 0) setServicios(s.map((x) => ({ id: x.idServicio, name: x.nombre, price: x.precio, durationMinutes: x.duracion_minutos })));
        if (Array.isArray(b)) setBloqueosPorFecha(b);
        if (Array.isArray(h)) setHorarioLaboral(h);
        if (Array.isArray(o)) setBookedRange(o);
        setErrorCarga(fallidas.length ? `No se pudo cargar: ${fallidas.join(', ')}. Revisá que el backend esté corriendo.` : '');
      });
      return () => { cancelado = true; };
    }, [token, intentoRecarga]);

  // Vuelve a pedir todos los turnos ocupados del mes entero. Se usa después
  // de reservar/cancelar/reprogramar para refrescar el calendario mensual.
  const refrescarOcupados = useCallback(() => {
    if (!token) return;
    obtenerTurnosOcupados(initialCalendarDate, fechaAIso(calendarEnd), token)
      .then((o) => { if (Array.isArray(o)) setBookedRange(o); })
      .catch(() => {});
  }, [token]);

  // SQL Server devuelve las horas como 'HH:MM' porque el backend las convierte
  // con CONVERT(varchar(5), horaInicio, 108) en TODAS las consultas.
  //
  // OJO — esto es una trampa real: en crudo, tedious devuelve una columna TIME
  // como un objeto Date de 1970-01-01 (NO como texto), y antes de que el
  // backend hiciera el CONVERT, este normalize devolvía '' en silencio para
  // todas las horas. Como abajo se hace `.filter(Boolean)`, la lista de
  // ocupados quedaba VACÍA sin dar ningún error: el calendario pintaba todos
  // los días "libre" y el cliente no podía cancelar ni reprogramar (porque
  // sePuedeCancelar necesita la hora). Por eso, si algún día esto no puede
  // normalizar, AVISA en vez de devolver '' en silencio.
  const normalizarHoraApi = useCallback((valor) => {
    if (!valor) return '';
    const s = String(valor).trim();
    const hhmmss = s.includes('T') ? s.split('T')[1].replace('Z', '') : s;
    const p = hhmmss.slice(0, 8).split(':');
    if (!p[1]) { console.warn('[horaApi] No se pudo normalizar la hora que llegó del backend:', valor); return ''; }
    return `${p[0].padStart(2, '0')}:${p[1].padStart(2, '0')}`;
  }, []);

  // finDelTurno(inicio, horaFin, duracion): devuelve la hora de fin en 'HH:MM'.
  // Prefiere el horaFin que ya calcula el backend; si no vino (turnos viejos),
  // lo reconstruye sumando duracionReal (o 30 min como respaldo).
  const finDelTurno = useCallback((inicio, horaFin, duracion) => {
    const fin = normalizarHoraApi(horaFin);
    if (fin) return fin;
    const ini = normalizarHoraApi(inicio);
    if (!ini) return '';
    const dur = Number(duracion) > 0 ? Number(duracion) : 30;
    return minutosAHora(horaAMinutos(ini) + dur);
  }, [normalizarHoraApi]);

  // horasDelIntervalo('09:00', '10:00'): ['09:00', '09:30']. Incluye el inicio
  // y cada slot de 30' cubierto, pero NO el fin: a las 10:00 el barbero queda
  // libre, así que ese slot no se bloquea.
  const horasDelIntervalo = useCallback((inicio, horaFin, duracion) => {
    const ini = normalizarHoraApi(inicio);
    const fin = finDelTurno(inicio, horaFin, duracion);
    if (!ini || !fin) return [];
    const horas = [];
    for (let m = horaAMinutos(ini); m < horaAMinutos(fin); m += 30) horas.push(minutosAHora(m));
    return horas;
  }, [normalizarHoraApi, finDelTurno]);

  // Consulta a la API qué horas ya están ocupadas para la fecha + barbero
  // elegidos. Antes guardaba SOLO la hora de inicio; ahora expande cada turno
  // a TODOS los slots que cubre su duración (un turno 09:00–10:00 ocupa
  // también 09:30). Se re-ejecuta al cambiar el día o el profesional.
  const cargarDisponibilidad = useCallback(() => {
    if (!token || !fechaSeleccionada || !profesionalSeleccionado) return;  // falta sesión o falta elegir algo
    setLoadingAvailability(true);  // prende el indicador de carga
    obtenerTurnosDisponibles(fechaSeleccionada, profesionalSeleccionado, token)
      .then((r) => {
        const horas = (r?.turnosOcupados ?? []).flatMap((t) => horasDelIntervalo(t.horaInicio, t.horaFin, t.duracionReal));
        setHorariosOcupadosApi([...new Set(horas)]);
      })
      .catch(() => setHorariosOcupadosApi([]))
      .finally(() => setLoadingAvailability(false));  // siempre apaga el indicador de carga
  }, [token, fechaSeleccionada, profesionalSeleccionado, horasDelIntervalo]);
  // Este useEffect "pegotea" la función al ciclo de vida: corre al montar y
  // CADA VEZ que cambia cargarDisponibilidad (que a su vez depende de token,
  // fechaSeleccionada y profesionalSeleccionado). Así, cambiar de día o de
  // barbero vuelve a consultar a la API sin tener que llamarla a mano.
  useEffect(() => { cargarDisponibilidad(); }, [cargarDisponibilidad]);

  // Trae los turnos del CLIENTE logueado y los convierte a un formato único
  // para la UI. `estadoDelTurno` calcula en qué estado está cada turno
  // (pendiente / vencido / completado / cancelado / no-show) según su fecha,
  // hora y el momento actual.
  const cargarMisTurnos = useCallback(async () => {
    if (!currentUser?.idCliente || !token) return;
    try {
      const res = await obtenerTurnosCliente(currentUser.idCliente, token);
      const lista = Array.isArray(res) ? res : (res?.turnos ?? res?.data ?? []);
      if (!Array.isArray(lista)) return;
      setTurnosConfirmados(lista.map((t) => {
        const fechaIso = fechaAIso(t.fecha), hora = normalizarHoraApi(t.horaInicio);
        const estado = estadoDelTurno(t.estado, fechaIso, hora);
        return { id: t.idTurno, emailCliente: currentUser.email, idProfesional: t.idProfesional ?? null, idServicio: t.idServicio ?? null, nombreProfesional: t.profesional, nombreServicio: t.servicio, precioServicio: t.precioTotal, fecha: fechaIso, hora, horaFin: normalizarHoraApi(t.horaFin), duracion: Number(t.duracionReal) || 30, nombreCliente: currentUser.name, estado, ...datosDelDia(fechaIso) };
      }));
    } catch (error) { if (error?.status === 401) expulsarPorSesion(); }
  }, [currentUser, token, expulsarPorSesion, normalizarHoraApi]);
  // Carga inicial de "Mis turnos" para el cliente (el admin no la necesita:
  // su lista la trae cargarTurnosAdmin). El `if` la salta si el rol es admin;
  // se re-dispara si cambia la sesión, el rol o la función (que cambia con
  // currentUser/token).
  useEffect(() => { if (sesionIniciada && currentUser?.role !== 'admin') cargarMisTurnos(); }, [sesionIniciada, cargarMisTurnos, currentUser?.role]);
  // Auto-refresco para el cliente: vuelve a cargar "Mis turnos" cada 20
  // segundos y al volver a la pestaña (visibilitychange). Así el estado de
  // un turno se actualiza solo (ej. de 'pendiente' a 'completado').
  useEffect(() => {
    if (!sesionIniciada || currentUser?.role === 'admin') return;
    const onVisible = () => { if (document.visibilityState === 'visible') cargarMisTurnos(); };
    document.addEventListener('visibilitychange', onVisible);
    const id = setInterval(() => { if (document.visibilityState === 'visible') cargarMisTurnos(); }, 20000);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [sesionIniciada, currentUser?.role, cargarMisTurnos]);

  // Igual que cargarMisTurnos pero para el ADMIN: trae TODOS los turnos del
  // negocio con sus JOINs (nombre del cliente, del barbero y del servicio).
  const cargarTurnosAdmin = useCallback(async () => {
    if (!token) return;
    try {
      const res = await obtenerTurnos(token);
      const lista = Array.isArray(res) ? res : (res?.turnos ?? res?.data ?? []);
      if (!Array.isArray(lista)) return;
      setTurnosConfirmados(lista.map((t) => {
        const fechaIso = fechaAIso(t.fecha), hora = normalizarHoraApi(t.horaInicio);
        const estado = estadoDelTurno(t.estado, fechaIso, hora);
        return { id: t.idTurno, idCliente: t.idCliente ?? null, emailCliente: t.email ?? '', idProfesional: t.idProfesional ?? null, idServicio: t.idServicio ?? null, nombreProfesional: t.profesional, nombreServicio: t.servicio, precioServicio: t.precioTotal, fecha: fechaIso, hora, horaFin: normalizarHoraApi(t.horaFin), duracion: Number(t.duracionReal) || 30, nombreCliente: t.nombreCliente ?? '', telefonoCliente: String(t.telefono ?? '').replace(/\D/g, ''), estado, ...datosDelDia(fechaIso) };
      }));
    } catch (error) { if (error?.status === 401) expulsarPorSesion(); }
  }, [token, expulsarPorSesion, normalizarHoraApi]);
  // Espejo del effect del cliente: solo corre si el rol es 'admin' y se
  // re-dispara ante cambios de sesión, de rol o de la función memorizada.
  useEffect(() => { if (sesionIniciada && currentUser?.role === 'admin') cargarTurnosAdmin(); }, [sesionIniciada, cargarTurnosAdmin, currentUser?.role]);

  // ── Disponibilidad del día (horarios libres/ocupados) ──
  // Mapa de INTERVALOS ocupados:
  // { [idBarbero]: { 'YYYY-MM-DD': [{ inicio, fin, inicioMin, finMin }] } }.
  // Combina el rango del calendario mensual (rangoReservado) con los turnos ya
  // cargados (turnosConfirmados). Los cancelados no ocupan agenda.
  const intervalosReservados = useMemo(() => {
    const snap = {};
    const meter = (idProfesional, dayKey, inicio, horaFin, duracion) => {
      if (idProfesional == null || dayKey == null) return;
      const ini = normalizarHoraApi(inicio);
      const fin = finDelTurno(inicio, horaFin, duracion);
      if (!ini || !fin) return;
      const bs = snap[idProfesional] ?? (snap[idProfesional] = {});
      const lista = bs[dayKey] ?? (bs[dayKey] = []);
      lista.push({ inicio: ini, fin, inicioMin: horaAMinutos(ini), finMin: horaAMinutos(fin) });
    };
    rangoReservado.forEach((t) => meter(t.idProfesional, fechaAIso(t.fecha), t.horaInicio, t.horaFin, t.duracionReal));
    turnosConfirmados.forEach((b) => {
      if (b.estado === 'Cancelado') return;
      meter(b.idProfesional, b.fecha, b.hora, b.horaFin, b.duracion);
    });
    return snap;
  }, [rangoReservado, turnosConfirmados, normalizarHoraApi, finDelTurno]);

  // Mapa de ocupación por slot (el que consumen calendario, Inicio y MisTurnos):
  // { [idBarbero]: { 'YYYY-MM-DD': ['09:00', '09:30', ...] } }. Se deriva del
  // mapa de intervalos para que un turno largo bloquee TODOS los slots que pisa
  // (antes solo se marcaba la hora de inicio y el resto parecía libre).
  const turnosOcupados = useMemo(() => {
    const snap = {};  // el mapa arranca vacío; lo llenan los intervalos de abajo
    const meter = (idProfesional, dayKey, time) => {  // marca una hora como ocupada
      if (idProfesional == null || dayKey == null || !time) return;
      // `?? (=)` crea el sub-objeto del barbero la primera vez que se lo usa:
      // si snap[idProfesional] no existe, lo asigna vacío y devuelve {}.
      const bs = snap[idProfesional] ?? (snap[idProfesional] = {});
      bs[dayKey] = [...(bs[dayKey] ?? []), time];
    };
    Object.entries(intervalosReservados).forEach(([idProfesional, porFecha]) => {
      Object.entries(porFecha).forEach(([dayKey, intervalos]) => {
        intervalos.forEach(({ inicio, fin }) => {
          for (let m = horaAMinutos(inicio); m < horaAMinutos(fin); m += 30) {
            meter(idProfesional, dayKey, minutosAHora(m));
          }
        });
      });
    });
    return snap;
  }, [intervalosReservados]);

  // ── Datos derivados del día seleccionado ──────────
  // Objeto completo del profesional/servicio elegido (para mostrar nombre y
  // precio en el resumen). El ?? atrasa al primero de la lista como respaldo
  // y termina en null si la lista todavía está vacía (cargando).
  const profesionalActual = profesionales.find((b) => b.id === profesionalSeleccionado) ?? profesionales[0] ?? null;
  const servicioActual = servicios.find((s) => s.id === servicioSeleccionado) ?? servicios[0] ?? null;
  // Duración del servicio elegido: define cuántos slots ocupa el turno nuevo.
  // Si todavía no cargó el catálogo, se asume el slot mínimo (30 min).
  const duracionServicioSeleccionado = Number(servicioActual?.durationMinutes) > 0 ? Number(servicioActual.durationMinutes) : 30;
  // La 'T00:00:00' no es decorativa: sin ella, new Date('YYYY-MM-DD') se
  // interpreta como medianoche UTC y en Argentina (UTC-3) getDay() podría
  // devolver el día ANTERIOR. Con la T se ancla a medianoche local.
  const diaSeleccionado = new Date(`${fechaSeleccionada}T00:00:00`);
  const patronDiaSeleccionado = patronDelDia(diaSeleccionado);  // 'weekday' | 'saturday' | null
  const fechaFormateada = formatoFecha(diaSeleccionado);     // { label, date }
  // Objeto "día" con el formato que espera la cabecera del turnero (Inicio.jsx).
  // Si el día está cerrado, id queda 'dom' como respaldo para no romper la UI.
  const diaActual = { id: patronDiaSeleccionado ?? 'dom', label: fechaFormateada.label, date: fechaFormateada.date };
  // Horarios posibles del día: usa el horario laboral si existe en la DB,
  // si no, cae en el horario fijo de respaldo (horariosFijos de semilla.js)
  const horariosDelDia = patronDiaSeleccionado ? horariosDeLaSemana(horarioLaboral, profesionalSeleccionado, patronDiaSeleccionado, horariosFijos) : [];
  // Lo bloqueado = turnos ya tomados + bloqueos puntuales que cargó el admin
  const horariosBloqueadosLocales = patronDiaSeleccionado ? [...(turnosOcupados[profesionalSeleccionado]?.[fechaSeleccionada] ?? []), ...bloqueosDeLaFecha(bloqueosPorFecha, profesionalSeleccionado, fechaSeleccionada, horariosDelDia)] : horariosDelDia;
  // Si la fecha elegida es HOY, los horarios que ya pasaron también quedan "no
  // disponibles" (se grisean en la grilla como los ocupados y el auto-ajuste
  // de la hora elige uno válido). El backend además los rechaza con 400.
  const horariosPasadosHoy = horariosPasados(fechaSeleccionada, horariosDelDia);
  const horariosNoDisponibles = (() => {
    const ocupados = new Set([...horariosBloqueadosLocales, ...horariosOcupadosApi, ...horariosPasadosHoy]);
    // Además de los inicios ya ocupados, hay que bloquear los slots donde el
    // turno NUEVO se solaparía hacia adelante con uno existente. Ej.: servicio
    // de 60' a las 09:30 cuando ya hay otro de 09:00 a 10:00. El backend lo
    // rechaza igual, pero así la UI no ofrece un horario inválido.
    const intervalos = intervalosReservados[profesionalSeleccionado]?.[fechaSeleccionada] ?? [];
    if (intervalos.length > 0 && duracionServicioSeleccionado > 0) {
      horariosDelDia.forEach((slot) => {
        if (ocupados.has(slot)) return;
        const inicioSlot = horaAMinutos(slot);
        const finSlot = inicioSlot + duracionServicioSeleccionado;
        if (intervalos.some((iv) => inicioSlot < iv.finMin && finSlot > iv.inicioMin)) ocupados.add(slot);
      });
    }
    return [...ocupados];  // sin duplicados
  })();
  // DISPONIBLES = todos los horarios del día − los no disponibles
  const horariosLibres = horariosDelDia.filter((s) => !horariosNoDisponibles.includes(s));
  // Auto-ajuste de la hora elegida: si no quedan horarios la limpia; si el
  // horario elegido dejó de estar disponible, elige el primero libre.
  useEffect(() => { if (horariosLibres.length === 0) { setHoraSeleccionada(''); return; } if (!horariosLibres.includes(horaSeleccionada)) setHoraSeleccionada(horariosLibres[0]); }, [horariosLibres, horaSeleccionada]);
  // true si la hora elegida está ocupada/bloqueada/pasada (o si no hay ninguna
  // seleccionada): habilita o no el botón de confirmar y el mensaje de error.
  const horaEstaOcupada = horaSeleccionada ? horariosNoDisponibles.includes(horaSeleccionada) : true;
  // Reglas de negocio aplicadas al día seleccionado:
  const esDomingoOLunes = esDiaCerrado(diaSeleccionado.getDay());  // ¿cerrado ese día?
  const fueraDeRango = diaSeleccionado < calendarStart || diaSeleccionado > calendarEnd;  // ¿fuera de hoy +30?

  // ── Selección de fecha (validaciones) ──────────────
  // Se ejecuta al tocar un día del calendario. Valida: fecha válida,
  // dentro del rango [hoy, +30 días] y que no sea domingo/lunes.
  // Si algo falla, muestra el error y NO cambia la fecha seleccionada.
  const cambiarFechaCalendario = (nextDate) => {
    const nextDateObject = new Date(`${nextDate}T00:00:00`);
    if (Number.isNaN(nextDateObject.getTime())) return;
    if (nextDateObject < calendarStart || nextDateObject > calendarEnd) { setAviso({ type: 'error', message: 'Solo se pueden pedir turnos desde hoy hasta dentro de un mes.' }); return; }
    if (esDiaCerrado(nextDateObject.getDay())) { setAviso({ type: 'error', message: 'No se pueden pedir turnos los domingos ni los lunes. Elegí de martes a sábado.' }); return; }
    setFechaSeleccionada(nextDate);
  };

  // ── Handlers de sesión (logout, login, registro, Google) ──
  // Logout: limpia estado + localStorage y vuelve a la pantalla de login.
  const cerrarSesion = () => {
    setToken(''); setCurrentUser(null); setTurnosConfirmados([]);
    // El try/catch vacío tapa fallos de localStorage/history (modo incógnito,
    // sandbox del navegador): el logout tiene que funcionar aunque no se pueda borrar nada.
    try { localStorage.removeItem('token'); localStorage.removeItem('currentUser'); history.replaceState(null, '', window.location.pathname); } catch {}
    setVista('cliente'); setPantallaAcceso('ingreso'); setCorreoIngreso(''); setClaveIngreso('');
    setFormularioRegistro({ nombre: '', apellido: '', email: '', telefono: '', password: '' });
    setAvisoAcceso({ type: 'idle', message: 'Primero iniciá sesión para acceder al turnero.' });
  };

  // Login: manda usuario/mail + contraseña a POST /login. Según el `role`
  // que devuelva el backend arma un currentUser distinto:
  //   - admin  → { role: 'admin', ... } → vista de administración
  //   - client → { role: 'cliente', ... } → turnero
  // En ambos casos guarda token + usuario en localStorage.
  const iniciarSesion = async (event) => {
    event.preventDefault();
    const cred = correoIngreso.trim(), pass = claveIngreso.trim();
    if (!cred || !pass) { setAvisoAcceso({ type: 'error', message: 'Completá usuario/mail y contraseña para iniciar sesión.' }); return; }
    try {
      setAvisoAcceso({ type: 'idle', message: 'Iniciando sesión...' });
      const r = await loginCliente(cred, pass);
      if (r?.role === 'admin') {
        // El admin NO es un cliente de la DB, por eso idCliente queda null: es
        // la señal que usa el resto del código para no dejar reservar turnos
        // desde la vista de administración.
        const admin = { idCliente: null, idAdmin: r.admin?.idAdmin ?? null, name: r.admin?.nombre ?? 'Administrador', email: r.admin?.email ?? cred, role: 'admin', usuario:r.admin?.usuario ?? '' };
        setToken(r.token); setCurrentUser(admin);
        // Se persiste en localStorage para que la sesión sobreviva al F5.
        // El try/catch evita que un navegador que bloquea storage rompa el login.
        try { localStorage.setItem('token', r.token); localStorage.setItem('currentUser', JSON.stringify(admin)); } catch {}
        setVista('admin'); setAvisoAcceso({ type: 'success', message: 'Acceso de administrador habilitado.' });
      } else {
        const u = { idCliente: r.cliente?.idCliente ?? null, name: r.cliente?.nombre ?? cred.split('@')[0], email: cred, role: 'cliente', phone: r.cliente?.telefono ?? '' };
        setToken(r.token); setCurrentUser(u);
        try { localStorage.setItem('token', r.token); localStorage.setItem('currentUser', JSON.stringify(u)); } catch {}
        setVista('cliente'); setAvisoAcceso({ type: 'success', message: `Sesión iniciada con ${cred}.` });
      }
    } catch (error) { setAvisoAcceso({ type: 'error', message: error.message || 'Credenciales incorrectas.' }); }
  };

  // ── Login con Google (OAuth real) ───────────────────
  // BotonGoogle.jsx muestra el botón oficial y entrega el `credential` (ID
  // token) que Google firmó. Acá SOLO lo reenviamos al backend: el server lo
  // verifica, crea/busca el Cliente y nos devuelve un JWT NUESTRO con el
  // mismo formato que /login. Nunca guardamos el token de Google ni lo
  // decodificamos en el navegador (un token modificado a mano sería inútil
  // porque la firma no cerraría cuando el backend lo verifique).
  const ingresarConGoogle = async (credential) => {
    setAvisoAcceso({ type: 'idle', message: 'Verificando tu cuenta de Google...' });
    try {
      const r = await loginConGoogle(credential);
      const email = r.cliente?.email ?? '';
      const u = {
        idCliente: r.cliente?.idCliente ?? null,
        name: r.cliente?.nombre || email.split('@')[0] || 'Cliente',
        email,
        role: 'cliente',
        phone: String(r.cliente?.telefono ?? '').replace(/\D/g, ''),
      };
      setToken(r.token); setCurrentUser(u);
      // Igual que en el login con contraseña: la sesión sobrevive al F5.
      try { localStorage.setItem('token', r.token); localStorage.setItem('currentUser', JSON.stringify(u)); } catch {}
      setVista('cliente');
      setAvisoAcceso({ type: 'success', message: `Sesión iniciada con ${email}.` });
    } catch (error) {
      setAvisoAcceso({ type: 'error', message: error.message || 'No pudimos iniciar sesión con Google. Volvé a intentar.' });
    }
  };
  // Sin VITE_GOOGLE_CLIENT_ID el botón se muestra igual, pero avisa en vez de
  // simular una sesión que el backend no reconocería.
  const googleSinConfigurar = () => {
    setAvisoAcceso({
      type: 'error',
      message: 'Falta configurar VITE_GOOGLE_CLIENT_ID (front) y GOOGLE_CLIENT_ID (back). Mientras tanto, entrá con tu mail y contraseña.',
    });
  };
  // Errores del script de Google o de la ventana emergente (popup).
  const falloGoogle = (mensaje) => setAvisoAcceso({ type: 'error', message: mensaje });

  // Registro: crea la cuenta en la DB (POST /registro), vuelve a la pantalla
  // de login y pre-carga el mail para que el usuario solo escriba la clave.
  const crearCuenta = async (event) => {
    event.preventDefault(); const { nombre, apellido, email, telefono, password } = formularioRegistro;
    if (!nombre.trim() || !apellido.trim() || !email.trim() || !password.trim() || !telefono.trim()) { setAvisoAcceso({ type: 'error', message: 'Completá nombre, apellido, mail, contraseña y whatsapp para registrarte.' }); return; }
    if (!/^[0-9]{6,20}$/.test(telefono.trim())) { setAvisoAcceso({ type: 'error', message: 'El teléfono debe contener solo números (entre 6 y 20 dígitos).' }); return; }
    // El mismo mínimo de 8 que valida el server (server/validaciones.js).
    // Va del lado del cliente para no gastar un request y para que el mensaje
    // salga en la voz de la app y no en el del navegador.
    if (password.length < 8) { setAvisoAcceso({ type: 'error', message: 'La contraseña tiene que tener al menos 8 caracteres.' }); return; }
    try {
      setAvisoAcceso({ type: 'idle', message: 'Creando tu cuenta...' });
      // Mismo trim que en el login: si la contraseña se guardara con un
      // espacio al principio/final, el login nunca podría reproducirla.
      await registrarCliente({ nombre: nombre.trim(), apellido: apellido.trim(), email: email.trim(), telefono: telefono.trim(), password: password.trim() });
      setPantallaAcceso('ingreso'); setCorreoIngreso(email.trim()); setClaveIngreso('');
      setAvisoAcceso({ type: 'success', message: `¡Cuenta creada! Ya podés iniciar sesión con ${email.trim()}.` });
    } catch (error) { setAvisoAcceso({ type: 'error', message: error.message || 'Error al registrar el cliente.' }); }
  };

  // ── Recuperación de contraseña ─────────────────────
  // Pide el link por mail (POST /recuperar). No confirma si el mail existe:
  // el backend responde siempre lo mismo para no filtrar qué cuentas hay.
  const pedirRecuperacion = async (event) => {
    event.preventDefault();
    const mail = correoRecuperacion.trim();
    if (!mail) { setAvisoAcceso({ type: 'error', message: 'Escribí el mail de tu cuenta.' }); return; }
    try {
      setAvisoAcceso({ type: 'idle', message: 'Enviando el link de recuperación...' });
      const r = await solicitarRecuperacion(mail);
      setAvisoAcceso({ type: 'success', message: r?.mensaje || 'Si el mail está registrado, te enviamos un link.' });
    } catch (error) { setAvisoAcceso({ type: 'error', message: error.message || 'No pudimos enviar el link.' }); }
  };

  // Guarda la nueva contraseña con el token del link (POST /restablecer).
  // Después limpia el token de la URL (para que un F5 no reenvíe un token ya
  // usado) y vuelve al login con un mensaje de éxito.
  const cambiarClave = async (event) => {
    event.preventDefault();
    if (!tokenRecuperacion) { setAvisoAcceso({ type: 'error', message: 'El link no es válido. Pedí uno nuevo.' }); return; }
    if (claveNueva.length < 8) { setAvisoAcceso({ type: 'error', message: 'La contraseña tiene que tener al menos 8 caracteres.' }); return; }
    try {
      setAvisoAcceso({ type: 'idle', message: 'Guardando la nueva contraseña...' });
      await restablecerPassword(tokenRecuperacion, claveNueva.trim());
      // history.replaceState borra el ?reset= sin recargar la página. El
      // try/catch cubre navegadores que bloquean history (sandbox/incógnito).
      try { history.replaceState(null, '', window.location.pathname); } catch {}
      setTokenRecuperacion(''); setClaveNueva(''); setCorreoRecuperacion('');
      setPantallaAcceso('ingreso');
      setAvisoAcceso({ type: 'success', message: 'Contraseña actualizada. Iniciá sesión con tu nueva clave.' });
    } catch (error) { setAvisoAcceso({ type: 'error', message: error.message || 'No pudimos cambiar la contraseña.' }); }
  };

  // ── Reserva de turno ───────────────────────────────
  // Es el paso final del turnero. Re-valida todo por las dudas
  // (nombre+teléfono, cuenta vinculada a la DB, día habilitado, hora libre),
  // llama a POST /turnos y después refresca la disponibilidad y los turnos.
  const registrarTurno = async (event) => {
    event.preventDefault();
    if (!nombreCliente.trim() || !telefonoCliente.trim()) { setAviso({ type: 'error', message: 'Completá tu nombre y teléfono para confirmar el turno.' }); return; }
    if (!/^[0-9]{6,20}$/.test(telefonoCliente.trim())) { setAviso({ type: 'error', message: 'El teléfono debe contener solo números (entre 6 y 20 dígitos).' }); return; }
    if (!currentUser?.idCliente) { setAviso({ type: 'error', message: 'Tu cuenta no está vinculada a un cliente de la base. Iniciá sesión con tu cuenta registrada.' }); return; }
    if (esDomingoOLunes) { setAviso({ type: 'error', message: 'No se pueden pedir turnos los domingos ni los lunes. Elegí de martes a sábado.' }); return; }
    if (fueraDeRango) { setAviso({ type: 'error', message: 'Solo se pueden pedir turnos desde hoy hasta dentro de un mes.' }); return; }
    if (!horaSeleccionada || horaEstaOcupada) { setAviso({ type: 'error', message: 'Elegí un horario disponible antes de confirmar.' }); return; }
    if (enviando) return;  // evita el doble envío con el botón
    try {
      setSubmitting(true);
      setAviso({ type: 'idle', message: 'Confirmando tu turno...' });
      await reservarTurno({ idCliente: currentUser.idCliente, idProfesional: profesionalSeleccionado, idServicio: servicioSeleccionado, fecha: fechaSeleccionada, horaInicio: horaSeleccionada, telefono: telefonoCliente.trim() }, token);
      setAviso({ type: 'success', message: `Turno confirmado para ${nombreCliente.trim()} con ${profesionalActual.name} (${servicioActual.name}, $${servicioActual.price.toLocaleString('es-AR')}) el ${fechaFormateada.label} ${fechaFormateada.date} a las ${horaSeleccionada}.` });
      // Repone los campos con los datos del usuario logueado y limpia la hora
      // elegida para no dejar seleccionado un slot que ya no está libre.
      setNombreCliente(currentUser?.name ?? ''); setTelefonoCliente(String(currentUser?.phone ?? '').replace(/\D/g, '')); setHoraSeleccionada('');
      // Refresca todo lo afectado por la nueva reserva:
      cargarDisponibilidad(); refrescarOcupados(); if (currentUser?.role === 'admin') await cargarTurnosAdmin(); else await cargarMisTurnos();
    } catch (error) { setAviso({ type: 'error', message: error.message || 'Error al reservar el turno.' }); }
    finally { setSubmitting(false); }  // siempre desbloquea el botón
  };

  // ── Datos derivados para vista del cliente ─────────
  const cantidadOcupados = horariosDelDia.length - horariosLibres.length;  // cuántos horarios del día están ocupados
  const emailUsuario = currentUser?.email ?? '';
  // Turnos del cliente logueado = los turnosConfirmados que son SUYOS
  //
  // OJO con el orden: la API los trae como `ORDER BY fecha DESC` (el más nuevo
  // primero), y turnosPendientes/turnosExpirados heredan ese orden. Sin este
  // sort, "el próximo turno" del banner era el MÁS LEJANO y la lista de
  // pendientes salía al revés. Se ordena por fecha + hora ascendente.
  const turnosDelUsuario = useMemo(
    () => turnosConfirmados.filter((b) => b.emailCliente === emailUsuario).slice().sort((l, r) => `${l.fecha}T${l.hora}`.localeCompare(`${r.fecha}T${r.hora}`)),
    [turnosConfirmados, emailUsuario]
  );
  // Confirmado = próximos / Expirado = pasados (según estadoDelTurno)
  const turnosPendientes = turnosDelUsuario.filter((b) => b.estado === 'Confirmado');
  const turnosExpirados = turnosDelUsuario.filter((b) => b.estado === 'Expirado'); const proximosTurnos = turnosPendientes.slice(0, 3);  // los 3 próximos para el banner

  // ── Cancelar y reprogramar turno (cliente) ─────────
  // Cancela el turno en la DB (estado → 'Cancelado') previa confirmación.
  // La regla de las >24 h de antelación la valida sePuedeCancelar en funciones.js.
  const anularTurno = async (bookingId) => {
    if (!window.confirm('¿Seguro que querés cancelar este turno?')) return;
    try { await cancelarTurno(bookingId, token); setAviso({ type: 'success', message: 'Turno cancelado correctamente.' }); cargarDisponibilidad(); refrescarOcupados(); if (currentUser?.role === 'admin') await cargarTurnosAdmin(); else await cargarMisTurnos(); }
    catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al cancelar el turno.' }); }
  };

  // Reprograma: cambia fecha y/o hora con un PATCH a la API y actualiza en
  // local el turno con sus datos de calendario recalculados.
  const reprogramarTurno = async (bookingId, fecha, hora) => {
    if (!window.confirm('¿Confirmás el nuevo día y horario?')) return;
    try {
      setAviso({ type: 'idle', message: 'Reprogramando tu turno...' });
      await actualizarTurno(bookingId, { fecha, horaInicio: hora }, token);
      setTurnosConfirmados((p) => p.map((b) => (b.id === bookingId ? { ...b, fecha, hora, ...datosDelDia(fecha) } : b)));
      cargarDisponibilidad(); refrescarOcupados();
      await cargarMisTurnos();
      setAviso({ type: 'success', message: 'Turno reprogramado correctamente.' });
    } catch (error) {
      if (error.status === 401) expulsarPorSesion();
      else setAviso({ type: 'error', message: error.message || 'Error al reprogramar el turno.' });
    }
  };

  // ── CRUD profesionales (agregar, actualizar, eliminar) ──
  // Divide 'Juan Pérez' → { nombre: 'Juan', apellido: 'Pérez' }
  // porque en la DB el nombre y el apellido son campos separados.
  const dividirNombre = (nombreCompleto) => {
    const partes = String(nombreCompleto).trim().split(/\s+/);
    return { nombre: partes[0] ?? '', apellido: partes.slice(1).join(' ') };
  };
  // Alta: crea el profesional, recarga las 2 listas y devuelve { ok }
  // para que el modal se cierre automáticamente si salió bien.
  const registrarProfesional = async (nombreCompleto, email, telefono) => {
    const { nombre, apellido } = dividirNombre(nombreCompleto);
    const tel = String(telefono ?? '').trim();
    if (tel && !/^[0-9]{6,20}$/.test(tel)) return { ok: false, error: 'El teléfono debe contener solo números (entre 6 y 20 dígitos).' };
    try {
      await crearProfesional({ nombre, apellido, email: email?.trim() || null, telefono: tel || null }, token);
      await cargarProfesionales();
      await cargarTodosProfesionales();
      return { ok: true };
    } catch (error) { if (error.status === 401) expulsarPorSesion(); return { ok: false, error: error.message || 'Error al agregar el profesional.' }; }
  };
  // Edita un profesional (misma lógica que el alta).
  const editarProfesional = async (id, nombreCompleto, email, telefono) => {
    const { nombre, apellido } = dividirNombre(nombreCompleto);
    const tel = String(telefono ?? '').trim();
    if (tel && !/^[0-9]{6,20}$/.test(tel)) return { ok: false, error: 'El teléfono debe contener solo números (entre 6 y 20 dígitos).' };
    try {
      await actualizarProfesional(id, { nombre, apellido, email: email?.trim() || null, telefono: tel || null }, token);
      await cargarProfesionales();
      await cargarTodosProfesionales();
      return { ok: true };
    } catch (error) { if (error.status === 401) expulsarPorSesion(); return { ok: false, error: error.message || 'Error al actualizar el profesional.' }; }
  };
  // Baja lógica (activo → 0): los turnos pasados se mantienen, pero ya no
  // recibe reservas nuevas.
  const borrarProfesional = async (id) => {
    if (!window.confirm('¿Eliminar a este profesional? Sus turnos se mantienen, pero ya no recibirá reservas nuevas.')) return { ok: false };
    try {
      await eliminarProfesional(id, token);
      await cargarProfesionales();
      await cargarTodosProfesionales();
      return { ok: true };
    } catch (error) { if (error.status === 401) expulsarPorSesion(); return { ok: false, error: error.message || 'Error al eliminar el profesional.' }; }
  };
  // Activar / desactivar (interruptor del checkbox en el panel de admin).
  const cambiarActivoProfesional = async (id, activo) => {
    try {
      await actualizarProfesional(id, { activo: !activo }, token);
      await cargarProfesionales();
      await cargarTodosProfesionales();
      return true;
    } catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al cambiar el estado del profesional.' }); return false; }
  };

  // ── CRUD servicios (agregar, actualizar, eliminar) ──
  // Los tres devuelven true/false para que el modal cierre o muestre error.
  const registrarServicio = async (name, price, durationMinutes) => {
    try {
      await crearServicio({ nombre: name, precio: price, duracion_minutos: durationMinutes }, token);
      await cargarServicios();
      return true;
    } catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al agregar el servicio.' }); return false; }
  };
  const editarServicio = async (id, name, price, durationMinutes) => {
    try {
      await actualizarServicio(id, { nombre: name, precio: price, duracion_minutos: durationMinutes }, token);
      await cargarServicios();
      return true;
    } catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al actualizar el servicio.' }); return false; }
  };
  // Borrado físico. Si el servicio tiene turnos asociados, el backend
  // responde error 547 (FK de SQL Server) y acá se muestra el aviso.
  const borrarServicio = async (id) => {
    if (!window.confirm('¿Eliminar este servicio del catálogo?')) return false;
    try {
      await eliminarServicio(id, token);
      await cargarServicios();
      return true;
    } catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al eliminar el servicio.' }); return false; }
  };

  // ── Guardar bloqueos y horarios laborales ──────────
  // Guarda los bloqueos del admin y RECARGA la lista desde la API para que
  // el calendario del cliente refleje el cambio al instante.
  const guardarBloqueosFecha = useCallback(async (idProfesional, fecha, body) => {
    try {
      await guardarBloqueos(idProfesional, { fecha, ...body }, token);
      const b = await obtenerBloqueos(token);
      if (Array.isArray(b)) setBloqueosPorFecha(b);
      return true;
    } catch (error) {
      if (error?.status === 401) expulsarPorSesion();
      return false;
    }
  }, [token, expulsarPorSesion]);
  // Igual que el anterior pero para el horario SEMANAL del profesional
  // (hasta 2 bloques por día). También recarga para reflejar el cambio.
  const guardarHorariosSemanales = useCallback(async (idProfesional, horarios) => {
    try {
      await guardarHorarios(idProfesional, horarios, token);
      const h = await obtenerHorarios(token);
      if (Array.isArray(h)) setHorarioLaboral(h);
      return true;
    } catch (error) {
      if (error?.status === 401) expulsarPorSesion();
      return false;
    }
  }, [token, expulsarPorSesion]);
  // ── CRUD turnos admin (actualizar, eliminar) ───────
  // Edición completa del turno: profesional, servicio, fecha, hora, estado
  // y datos del cliente. Solo envía los campos que vienen definidos.
  // Después actualiza la lista local con los nombres nuevos de barbero/
  // servicio y recarga todo por API para quedar sincronizado.
  const editarTurno = async (bookingId, updates) => {
    try {
      setAviso({ type: 'idle', message: 'Guardando el turno...' });
      await actualizarTurno(bookingId, {
        idProfesional: updates.idProfesional ? Number(updates.idProfesional) : undefined,
        idServicio: updates.idServicio ? Number(updates.idServicio) : undefined,
        fecha: updates.fecha || undefined,
        horaInicio: updates.hora || undefined,
        // 'confirmed' ya no se manda: no es un estado real (ver opcionesEstado
        // en Admin.jsx). Los valores válidos coinciden con los que valida el backend.
        estado: ['Confirmado', 'Completado', 'NoSePresento', 'Cancelado'].includes(updates.estado) ? updates.estado : undefined,
        nombreCliente: updates.nombreCliente !== undefined ? updates.nombreCliente : undefined,
        telefono: updates.telefonoCliente,
      }, token);
      setTurnosConfirmados((p) => p.map((b) => { if (b.id !== bookingId) return b; const nb = profesionales.find((x) => x.id === Number(updates.idProfesional)) ?? profesionales[0]; const ns = servicios.find((x) => x.id === Number(updates.idServicio)) ?? servicios[0]; return { ...b, ...updates, idProfesional: updates.idProfesional != null ? Number(updates.idProfesional) : b.idProfesional, nombreProfesional: nb?.name ?? b.nombreProfesional, nombreServicio: ns?.name ?? b.nombreServicio, precioServicio: ns?.price ?? b.precioServicio, ...datosDelDia(updates.fecha) }; }));
      await cargarTurnosAdmin(); refrescarOcupados();
      setAviso({ type: 'success', message: 'Turno actualizado en la base de datos.' });
      return true;
    } catch (error) {
      if (error.status === 401) expulsarPorSesion();
      else setAviso({ type: 'error', message: error.message || 'Error al actualizar el turno.' });
      return false;
    }
  };
  // Borrado definitivo del turno (delete físico en la DB, con confirmación).
  const borrarTurno = async (bookingId) => {
    if (!window.confirm('¿Eliminar este turno definitivamente?')) return;
    try {
      await eliminarTurno(bookingId, token);
      setTurnosConfirmados((p) => p.filter((b) => b.id !== bookingId));
      cargarDisponibilidad(); refrescarOcupados();
      await cargarTurnosAdmin();
      setAviso({ type: 'success', message: 'Turno eliminado definitivamente.' });
    } catch (error) {
      if (error.status === 401) expulsarPorSesion();
      else setAviso({ type: 'error', message: error.message || 'Error al eliminar el turno.' });
    }
  };
  // ── Navegación entre vistas (cliente, mis turnos) ──
  // Cambia la vista del cliente usando el hash de la URL (#mis-turnos).
  // history.pushState permite que el botón atrás del navegador funcione.
  const verMisTurnos = () => { setVista('mis-turnos'); try { history.pushState({ view: 'mis-turnos' }, '', '#mis-turnos'); } catch {} };
  const volverAlCliente = () => { setVista('cliente'); try { history.pushState({ view: 'cliente' }, '', window.location.pathname); } catch {} };

  // Escucha el evento 'popstate' (botón atrás/adelante del navegador) y
  // sincroniza la vista con el hash actual de la URL.
  useEffect(() => {
    const onPop = () => {
      const isMyBookings = window.location.hash === '#mis-turnos';
      setVista(isMyBookings ? 'mis-turnos' : 'cliente');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // ── Render de pantallas ────────────────────────────
  // 1) SIN SESIÓN  → IniciarSesion (login/registro) + botón WhatsApp.
  //    También si la URL trae ?reset=<token>: el link del mail tiene que
  //    mostrar la pantalla de nueva contraseña aunque haya sesión abierta.
  // 2) CLIENTE (y aún cargando datos) → pantalla "Cargando datos...".
  // 3) ADMIN       → Admin.jsx con todos los handlers del panel.
  // 4) CLIENTE     → 'mis-turnos' → MisTurnos (historial y cancelación)
  //                  → 'cliente'     → Inicio (el turnero de 5 pasos)
  if (!sesionIniciada || tokenRecuperacion) return (
    <>
      <IniciarSesion pantallaAcceso={pantallaAcceso} avisoAcceso={avisoAcceso} ingresarConGoogle={ingresarConGoogle} googleClientId={GOOGLE_CLIENT_ID} googleSinConfigurar={googleSinConfigurar} falloGoogle={falloGoogle} iniciarSesion={iniciarSesion} crearCuenta={crearCuenta} pedirRecuperacion={pedirRecuperacion} cambiarClave={cambiarClave} correoIngreso={correoIngreso} claveIngreso={claveIngreso} correoRecuperacion={correoRecuperacion} claveNueva={claveNueva} onMostrarIngreso={() => setPantallaAcceso('ingreso')} onMostrarRegistro={() => setPantallaAcceso('registro')} onMostrarRecuperar={() => setPantallaAcceso('recuperar')} formularioRegistro={formularioRegistro} setCorreoIngreso={setCorreoIngreso} setClaveIngreso={setClaveIngreso} setCorreoRecuperacion={setCorreoRecuperacion} setClaveNueva={setClaveNueva} setFormularioRegistro={setFormularioRegistro} />
      <WhatsApp />
    </>
  );
  // Mientras no lleguen los profesionales y servicios, mostramos un loading
  // (así el turnero no aparece vacío/roto en el primer render). Si alguna
  // request falló, mostramos cuál fue en vez de quedarnos girando en silencio.
  //
  // OJO: esta pantalla TIENE que ofrecer salida. Antes renderizaba solo un <p>
  // con el error: sin cabecera, sin botón de cerrar sesión, sin reintentar.
  // El que caía acá quedaba atrapado y lo único que le funcionaba era borrar
  // el localStorage a mano desde la consola del navegador. Por eso esta
  // pantalla ofrece siempre cerrar sesión y reintentar.
  if (currentUser?.role !== 'admin' && (profesionales.length === 0 || servicios.length === 0)) return (
    <main className="simple-page" style={{ display: 'grid', placeItems: 'center', alignContent: 'center', gap: '1.5rem', minHeight: '100svh', textAlign: 'center' }}>
      <div style={{ display: 'grid', gap: '0.65rem', maxWidth: '34rem' }}>
        <p role="alert" style={{ color: errorCarga ? 'var(--err)' : 'var(--text-mid)', margin: 0 }}>
          {errorCarga || 'Cargando datos...'}
        </p>
        {errorCarga && (
          <p style={{ color: 'var(--text-low)', fontSize: '0.92rem', margin: 0 }}>
            No pudimos cargar la agenda. Podés reintentar o cerrar sesión e entrar de nuevo.
          </p>
        )}
      </div>
      {errorCarga && (
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          {/* Reintentar: limpia el aviso de error y sube el contador
              intentoRecarga. El efecto de carga inicial depende de ese
              contador, así que con tocarlo se vuelven a pedir los 6 datos. */}
          <button
            type="button"
            onClick={() => { setErrorCarga(''); setIntentoRecarga((n) => n + 1); }}
            style={{ minHeight: '48px', padding: '0 1.6rem', borderRadius: 'var(--radius-sm)', border: 'none', background: 'var(--gold-gradient)', color: '#241a08', fontWeight: 700, cursor: 'pointer' }}
          >
            Reintentar
          </button>
          <button
            type="button"
            onClick={cerrarSesion}
            style={{ minHeight: '48px', padding: '0 1.6rem', borderRadius: 'var(--radius-sm)', background: 'var(--card-soft)', color: 'var(--text-hi)', border: '1px solid var(--line)', fontWeight: 600, cursor: 'pointer' }}
          >
            Cerrar sesión
          </button>
        </div>
      )}
    </main>
  );
  return (
    <>
      {/* Render principal: rol admin → panel de administración; si no, se mira
          `vista` para alternar entre Mis turnos y el turnero del cliente. */}
      {currentUser?.role === 'admin' ? (
        <Admin todosProfesionales={todosProfesionales} profesionales={profesionales} turnos={turnosConfirmados} currentUser={currentUser} bloqueosPorFecha={bloqueosPorFecha} errorCarga={errorCarga} horarioLaboral={horarioLaboral} onRegistrarProfesional={registrarProfesional} onRegistrarServicio={registrarServicio} onBorrarProfesional={borrarProfesional} onBorrarTurno={borrarTurno} onBorrarServicio={borrarServicio} onCerrarSesion={cerrarSesion} onGuardarBloqueos={guardarBloqueosFecha} onGuardarHorarios={guardarHorariosSemanales} onCambiarActivoProfesional={cambiarActivoProfesional} onEditarProfesional={editarProfesional} onEditarTurno={editarTurno} onEditarServicio={editarServicio} servicios={servicios} horariosFijos={horariosFijos} />
      ) : vista === 'mis-turnos' ? (
        <MisTurnos calendarMax={fechaAIso(calendarEnd)} calendarMin={initialCalendarDate} sePuedeCancelar={sePuedeCancelar} currentUser={currentUser} bloqueosPorFecha={bloqueosPorFecha} turnosExpirados={turnosExpirados} horarioLaboral={horarioLaboral} onVolver={volverAlCliente} onCancelarTurno={anularTurno} onReprogramarTurno={reprogramarTurno} turnosPendientes={turnosPendientes} turnosOcupados={turnosOcupados} horariosFijos={horariosFijos} />
      ) : (
        <Inicio horariosLibres={horariosLibres} profesionales={profesionales} profesionalActual={profesionalActual} servicioActual={servicioActual} diaActual={diaActual} nombreCliente={nombreCliente} telefonoCliente={telefonoCliente} bloqueosPorFecha={bloqueosPorFecha} horariosDelDia={horariosDelDia} horarioLaboral={horarioLaboral} aviso={aviso} registrarTurno={registrarTurno} cargandoDisponibilidad={cargandoDisponibilidad} proximosTurnos={proximosTurnos} cantidadOcupados={cantidadOcupados} onCerrarSesion={cerrarSesion} onVerMisTurnos={verMisTurnos} currentUser={currentUser} profesionalSeleccionado={profesionalSeleccionado} servicioSeleccionado={servicioSeleccionado} fechaSeleccionada={fechaSeleccionada} horaSeleccionada={horaSeleccionada} horaEstaOcupada={horaEstaOcupada} setNombreCliente={setNombreCliente} setTelefonoCliente={setTelefonoCliente} setProfesionalSeleccionado={setProfesionalSeleccionado} setServicioSeleccionado={setServicioSeleccionado} setFechaSeleccionada={cambiarFechaCalendario} setHoraSeleccionada={setHoraSeleccionada} servicios={servicios} enviando={enviando} horariosFijos={horariosFijos} horariosNoDisponibles={horariosNoDisponibles} turnosOcupados={turnosOcupados} diaCalendarMin={initialCalendarDate} diaCalendarMax={fechaAIso(calendarEnd)} />
      )}
      <WhatsApp />
    </>
  );
}
export default App;