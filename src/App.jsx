// App.jsx — estado global, llamadas a la API y elección de pantalla.
// Reglas: dom/lun cerrados, ventana hoy..+30 días, slots de 30', >24 h para cancelar.

// ── Imports ──────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';  // Hooks de React
import './App.css';  // Estilos globales de la app
// Componentes de pantalla:
import Admin from './components/admin/Admin';                 // Panel de administración
import Inicio from './components/cliente/Inicio';             // Turnero del cliente
import IniciarSesion from './components/ingreso/IniciarSesion'; // Login y registro
import MisTurnos from './components/cliente/MisTurnos';       // Historial "Mis turnos"
import WhatsApp from './components/comunes/WhatsApp';        // Botón flotante de WhatsApp
// Datos semilla (respaldo de arranque, la DB es la fuente real):
import { horariosFijos } from './datos/semilla';
// API (ver src/servicios/api.js):
import { actualizarProfesional, actualizarServicio, actualizarTurno, cancelarTurno, crearProfesional, crearServicio, eliminarProfesional, eliminarServicio, eliminarTurno, guardarBloqueos, guardarHorarios, loginCliente, loginConGoogle, obtenerBloqueos, obtenerHorarios, obtenerProfesionales, obtenerServicios, obtenerTurnos, obtenerTurnosCliente, obtenerTurnosDisponibles, obtenerTurnosOcupados, registrarCliente, reservarTurno, restablecerPassword, solicitarRecuperacion, verificarToken } from './servicios/api';
// Utilidades de fechas/horarios (ver src/utilidades/funciones.js):
import { sePuedeCancelar, formatoFecha, bloqueosDeLaFecha, patronDelDia, horariosDeLaSemana, horariosPasados, esDiaCerrado, estadoDelTurno, datosDelDia, fechaAIso, horaAMinutos, minutosAHora } from './utilidades/funciones';

// ── Constantes de calendario ─────────────────────────
// Ventana de reservas: hoy 00:00 → hoy+30 23:59:59.
const today = new Date(), calendarStart = new Date(today), calendarEnd = new Date(today);
calendarStart.setHours(0, 0, 0, 0); calendarEnd.setDate(calendarEnd.getDate() + 30); calendarEnd.setHours(23, 59, 59, 999);
// Fecha inicial en 'YYYY-MM-DD', como la espera el backend.
const initialCalendarDate = fechaAIso(calendarStart);
// VITE_* se inyecta en el build; el mismo ID debe estar en el backend.
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

function App() {
  // ── Estado global ────────────────────────────────
  // sesionIniciada se deriva de token + currentUser.
  const [vista, setVista] = useState('cliente');
  // Lazy init: lee localStorage una vez; el catch cubre navegadores que lo bloquean.
  const [token, setToken] = useState(() => { try { return localStorage.getItem('token') ?? ''; } catch { return ''; } });
  const [currentUser, setCurrentUser] = useState(() => { try { return JSON.parse(localStorage.getItem('currentUser') ?? 'null'); } catch { return null; } });
  const sesionIniciada = Boolean(token && currentUser);

  // ?reset=<token> abre directamente "restablecer" (link del mail).
  const [pantallaAcceso, setPantallaAcceso] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('reset') ? 'restablecer' : 'ingreso'; } catch { return 'ingreso'; }
  });
  const [correoIngreso, setCorreoIngreso] = useState(''); const [claveIngreso, setClaveIngreso] = useState('');
  // tokenRecuperacion vive en memoria + URL; correo/clave son campos del form.
  const [tokenRecuperacion, setTokenRecuperacion] = useState(() => { try { return new URLSearchParams(window.location.search).get('reset') ?? ''; } catch { return ''; } });
  const [correoRecuperacion, setCorreoRecuperacion] = useState('');
  const [claveNueva, setClaveNueva] = useState('');
  const [formularioRegistro, setFormularioRegistro] = useState({ nombre: '', apellido: '', email: '', telefono: '', password: '' });
  // Mensaje que se muestra en la pantalla de ingreso (idle/error/success)
  const [avisoAcceso, setAvisoAcceso] = useState({ type: 'idle', message: 'Primero iniciá sesión para acceder al turnero.' });

  // Catálogos: activos para el turnero, todos para el admin.
  const [profesionales, setProfesionales] = useState([]);
  const [todosProfesionales, setTodosProfesionales] = useState([]);
  const [servicios, setServicios] = useState([]);

  // Selección del turnero: profesional, servicio, fecha, hora y contacto.
  const [profesionalSeleccionado, setProfesionalSeleccionado] = useState(null);
  const [servicioSeleccionado, setServicioSeleccionado] = useState(null);
  const [fechaSeleccionada, setFechaSeleccionada] = useState(initialCalendarDate);
  const [horaSeleccionada, setHoraSeleccionada] = useState('09:00');
  const [nombreCliente, setNombreCliente] = useState(''); const [telefonoCliente, setTelefonoCliente] = useState('');

  // Turnos: los del cliente o todos los del negocio (admin).
  const [turnosConfirmados, setTurnosConfirmados] = useState([]);

  // aviso: mensaje de éxito/error/idle en el turnero.
  // enviando: flag que evita el doble envío del formulario.
  const [aviso, setAviso] = useState({ type: 'idle', message: 'Elegí profesional, día y horario para reservar.' });
  const [enviando, setSubmitting] = useState(false);

  // Disponibilidad: ocupados API, bloqueos, horario laboral y rango del mes.
  const [horariosOcupadosApi, setHorariosOcupadosApi] = useState([]);
  const [cargandoDisponibilidad, setLoadingAvailability] = useState(true);
  const [bloqueosPorFecha, setBloqueosPorFecha] = useState([]);
  const [horarioLaboral, setHorarioLaboral] = useState([]);
  const [rangoReservado, setBookedRange] = useState([]);
  // Fallos de la carga inicial; vacío = todo bien.
  const [errorCarga, setErrorCarga] = useState('');
  // intentoRecarga dispara de nuevo la carga inicial.
  const [intentoRecarga, setIntentoRecarga] = useState(0);

  // ── Sincronización de selección ───────────────────
  // Si la selección ya no existe, se fuerza el primero de la lista.
  useEffect(() => { if (profesionales.length > 0 && !profesionales.some((b) => b.id === profesionalSeleccionado)) setProfesionalSeleccionado(profesionales[0].id); }, [profesionales, profesionalSeleccionado]);
  // Mismo mecanismo para el servicio elegido.
  useEffect(() => { if (servicios.length > 0 && !servicios.some((s) => s.id === servicioSeleccionado)) setServicioSeleccionado(servicios[0].id); }, [servicioSeleccionado, servicios]);
  // Precarga nombre/teléfono del usuario al loguearse.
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

  // GET /verificar al arrancar; expulsa solo si el server dice 401/403.
  useEffect(() => {
    let cancelado = false;
    if (!token || !currentUser) return;
    verificarToken(token)
      .then(() => { if (cancelado) return; setAvisoAcceso({ type: 'success', message: currentUser.role === 'admin' ? 'Bienvenido administrador.' : `Sesión iniciada con ${currentUser.email}.` }); })
      // OJO: un error de red o el cold start de Vercel no significa sesión
      // vencida. Solo expulsamos si el servidor dice 401/403 de verdad.
      .catch((error) => { if (!cancelado && (error?.status === 401 || error?.status === 403)) expulsarPorSesion(); });
    return () => { cancelado = true; };  // evita setState si el componente se desmontó antes
  }, [token, currentUser, expulsarPorSesion]);

  // ── Carga de datos desde la API ───────────────────
  // Profesionales activos mapeados a { id, name, email, telefono }.
  const cargarProfesionales = useCallback(async () => {
    if (!token) return;
    try {
      const p = await obtenerProfesionales(token);
      if (Array.isArray(p)) setProfesionales(p.map((x) => ({ id: x.idProfesional, name: String(x.nombre).trim(), email: x.email ?? '', telefono: x.telefono ?? '' })));
    } catch (error) { console.warn('No se pudieron obtener los profesionales:', error); }
  }, [token]);

  // Todos los profesionales (con flag activo) para el panel admin.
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
      if (Array.isArray(s)) setServicios(s.map((x) => ({ id: x.idServicio, name: x.nombre, price: x.precio, durationMinutes: x.duracion_minutos })));
    } catch (error) { console.warn('No se pudieron obtener los servicios:', error); }
  }, []);

  // ── Carga inicial ─────────────────────────────────────
  // Seis pedidos con allSettled: si falla uno, los demás cargan igual.
  // Depende de token: los endpoints internos exigen sesión.
  useEffect(() => {
    if (!token) return;
    let cancelado = false;
    // valor(): rechazada → null y aviso por consola.
    const valor = (resultado, etiqueta) => {
      if (resultado.status === 'rejected') { console.warn(`[carga inicial] Falló ${etiqueta}:`, resultado.reason); return null; }
      return resultado.value;
    };
    Promise.allSettled([obtenerProfesionales(token), obtenerProfesionales(token, true), obtenerServicios(), obtenerBloqueos(token), obtenerHorarios(token), obtenerTurnosOcupados(initialCalendarDate, fechaAIso(calendarEnd), token)])
      .then(([rp, rpa, rs, rb, rh, ro]) => {
        if (cancelado) return;
        const fallidas = [];
        // ?? (push, null): anota la falla cuando valor() devolvió null.
        const p = valor(rp, 'profesionales') ?? (fallidas.push('profesionales'), null);
        const pa = valor(rpa, 'todos los profesionales') ?? (fallidas.push('todos los profesionales'), null);
        const s = valor(rs, 'servicios') ?? (fallidas.push('servicios'), null);
        const b = valor(rb, 'bloqueos') ?? (fallidas.push('bloqueos'), null);
        const h = valor(rh, 'horarios') ?? (fallidas.push('horarios'), null);
        const o = valor(ro, 'turnos ocupados') ?? (fallidas.push('turnos ocupados'), null);
        if (Array.isArray(p)) setProfesionales(p.map((x) => ({ id: x.idProfesional, name: String(x.nombre).trim(), email: x.email ?? '', telefono: x.telefono ?? '' })));
        if (Array.isArray(pa)) setTodosProfesionales(pa.map((x) => ({ id: x.idProfesional, name: String(x.nombre).trim(), email: x.email ?? '', telefono: x.telefono ?? '', activo: x.activo !== false })));
        if (Array.isArray(s)) setServicios(s.map((x) => ({ id: x.idServicio, name: x.nombre, price: x.precio, durationMinutes: x.duracion_minutos })));
        if (Array.isArray(b)) setBloqueosPorFecha(b);
        if (Array.isArray(h)) setHorarioLaboral(h);
        if (Array.isArray(o)) setBookedRange(o);
        // Catálogo vacío también frenaba la app en "Cargando datos..." sin
        // botón de reintento: lo tratamos como aviso cargable.
        if (Array.isArray(p) && p.length === 0) fallidas.push('profesionales');
        if (Array.isArray(s) && s.length === 0) fallidas.push('servicios');
        setErrorCarga(fallidas.length ? `No se pudo cargar: ${fallidas.join(', ')}. Revisá que el backend esté corriendo y que haya profesionales y servicios en la base.` : '');
      });
      return () => { cancelado = true; };
    }, [token, intentoRecarga]);

  // Refresca los ocupados del mes tras reservar/cancelar/reprogramar.
  const refrescarOcupados = useCallback(() => {
    if (!token) return;
    obtenerTurnosOcupados(initialCalendarDate, fechaAIso(calendarEnd), token)
      .then((o) => { if (Array.isArray(o)) setBookedRange(o); })
      .catch((error) => { if (error?.status === 401) expulsarPorSesion(); });
  }, [token, expulsarPorSesion]);

  // TIME crudo de tedious = Date/1970; el back ya lo convierte a 'HH:MM'.
  // Antes se normalizaba a '' en silencio y el calendario salía todo libre: avisar.
  const normalizarHoraApi = useCallback((valor) => {
    if (!valor) return '';
    const s = String(valor).trim();
    const hhmmss = s.includes('T') ? s.split('T')[1].replace('Z', '') : s;
    const p = hhmmss.slice(0, 8).split(':');
    if (!p[1]) { console.warn('[horaApi] No se pudo normalizar la hora que llegó del backend:', valor); return ''; }
    return `${p[0].padStart(2, '0')}:${p[1].padStart(2, '0')}`;
  }, []);

  // finDelTurno: usa horaFin del back; si falta, suma duración (o 30').
  const finDelTurno = useCallback((inicio, horaFin, duracion) => {
    const fin = normalizarHoraApi(horaFin);
    if (fin) return fin;
    const ini = normalizarHoraApi(inicio);
    if (!ini) return '';
    const dur = Number(duracion) > 0 ? Number(duracion) : 30;
    return minutosAHora(horaAMinutos(ini) + dur);
  }, [normalizarHoraApi]);

  // horasDelIntervalo: slots de 30' desde el inicio hasta antes del fin.
  const horasDelIntervalo = useCallback((inicio, horaFin, duracion) => {
    const ini = normalizarHoraApi(inicio);
    const fin = finDelTurno(inicio, horaFin, duracion);
    if (!ini || !fin) return [];
    const horas = [];
    for (let m = horaAMinutos(ini); m < horaAMinutos(fin); m += 30) horas.push(minutosAHora(m));
    return horas;
  }, [normalizarHoraApi, finDelTurno]);

  // Ocupados de fecha+barbero, expandidos a todos los slots de cada turno.
  // idPedido evita que una respuesta vieja pise la del día/barbero actual.
  const idPedidoDisponibilidad = useRef(0);
  const cargarDisponibilidad = useCallback(() => {
    if (!token || !fechaSeleccionada || !profesionalSeleccionado) return;  // falta sesión o falta elegir algo
    const idPedido = ++idPedidoDisponibilidad.current;
    setLoadingAvailability(true);  // prende el indicador de carga
    obtenerTurnosDisponibles(fechaSeleccionada, profesionalSeleccionado, token)
      .then((r) => {
        if (idPedido !== idPedidoDisponibilidad.current) return;
        const horas = (r?.turnosOcupados ?? []).flatMap((t) => horasDelIntervalo(t.horaInicio, t.horaFin, t.duracionReal));
        setHorariosOcupadosApi([...new Set(horas)]);
      })
      // Antes un error dejaba todo "libre" y podía llevar a una doble reserva.
      .catch((error) => { if (idPedido === idPedidoDisponibilidad.current && error?.status === 401) expulsarPorSesion(); })
      .finally(() => { if (idPedido === idPedidoDisponibilidad.current) setLoadingAvailability(false); });
  }, [token, fechaSeleccionada, profesionalSeleccionado, horasDelIntervalo, expulsarPorSesion]);
  // Vuelve a consultar al cambiar día, barbero o token.
  useEffect(() => { cargarDisponibilidad(); }, [cargarDisponibilidad]);

  // Turnos del cliente mapeados a la UI con estadoDelTurno.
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
  // Carga inicial de "Mis turnos" (el admin usa cargarTurnosAdmin).
  useEffect(() => { if (sesionIniciada && currentUser?.role !== 'admin') cargarMisTurnos(); }, [sesionIniciada, cargarMisTurnos, currentUser?.role]);
  // Auto-refresco: cada 20 s y al volver a la pestaña, solo con pestaña visible.
  useEffect(() => {
    if (!sesionIniciada || currentUser?.role === 'admin') return;
    const onVisible = () => { if (document.visibilityState === 'visible') cargarMisTurnos(); };
    document.addEventListener('visibilitychange', onVisible);
    const id = setInterval(() => { if (document.visibilityState === 'visible') cargarMisTurnos(); }, 20000);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [sesionIniciada, currentUser?.role, cargarMisTurnos]);

  // Admin: todos los turnos con nombre de cliente, barbero y servicio.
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
  // Espejo del effect del cliente, solo para rol admin.
  useEffect(() => { if (sesionIniciada && currentUser?.role === 'admin') cargarTurnosAdmin(); }, [sesionIniciada, cargarTurnosAdmin, currentUser?.role]);

  // ── Disponibilidad del día (horarios libres/ocupados) ──
  // Intervalos [inicio, fin) por barbero/fecha; los cancelados no ocupan.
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

  // Slots ocupados por barbero/fecha: un turno largo bloquea todo su rango.
  const turnosOcupados = useMemo(() => {
    const snap = {};  // el mapa arranca vacío; lo llenan los intervalos de abajo
    const meter = (idProfesional, dayKey, time) => {  // marca una hora como ocupada
      if (idProfesional == null || dayKey == null || !time) return;
      // ?? (=) crea el sub-objeto del barbero la primera vez.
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
  // Profesional/servicio elegido, con el primero de la lista como respaldo.
  const profesionalActual = profesionales.find((b) => b.id === profesionalSeleccionado) ?? profesionales[0] ?? null;
  const servicioActual = servicios.find((s) => s.id === servicioSeleccionado) ?? servicios[0] ?? null;
  // Duración del servicio (mínimo 30' si no cargó el catálogo).
  const duracionServicioSeleccionado = Number(servicioActual?.durationMinutes) > 0 ? Number(servicioActual.durationMinutes) : 30;
  // T00:00:00 ancla medianoche local; sin ella, UTC−3 corría el día.
  const diaSeleccionado = new Date(`${fechaSeleccionada}T00:00:00`);
  const patronDiaSeleccionado = patronDelDia(diaSeleccionado);  // 'weekday' | 'saturday' | null
  const fechaFormateada = formatoFecha(diaSeleccionado);     // { label, date }
  // Día para la cabecera del turnero; 'dom' si está cerrado.
  const diaActual = { id: patronDiaSeleccionado ?? 'dom', label: fechaFormateada.label, date: fechaFormateada.date };
  // Horarios de la DB; si no hay, respaldo de semilla.js.
  const horariosDelDia = patronDiaSeleccionado ? horariosDeLaSemana(horarioLaboral, profesionalSeleccionado, patronDiaSeleccionado, horariosFijos) : [];
  // Lo bloqueado = turnos ya tomados + bloqueos puntuales que cargó el admin
  const horariosBloqueadosLocales = patronDiaSeleccionado ? [...(turnosOcupados[profesionalSeleccionado]?.[fechaSeleccionada] ?? []), ...bloqueosDeLaFecha(bloqueosPorFecha, profesionalSeleccionado, fechaSeleccionada, horariosDelDia)] : horariosDelDia;
  // Hoy: se grisean los pasados (el back también los rechaza con 400).
  const horariosPasadosHoy = horariosPasados(fechaSeleccionada, horariosDelDia);
  const horariosNoDisponibles = (() => {
    const ocupados = new Set([...horariosBloqueadosLocales, ...horariosOcupadosApi, ...horariosPasadosHoy]);
    // Bloquea inicios cuyo servicio se solapa hacia adelante con otro turno.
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
  // Auto-ajuste: si no hay libres, limpia; si no está, toma el primero.
  useEffect(() => { if (horariosLibres.length === 0) { setHoraSeleccionada(''); return; } if (!horariosLibres.includes(horaSeleccionada)) setHoraSeleccionada(horariosLibres[0]); }, [horariosLibres, horaSeleccionada]);
  // horaEstaOcupada habilita/deshabilita el botón de confirmar.
  const horaEstaOcupada = horaSeleccionada ? horariosNoDisponibles.includes(horaSeleccionada) : true;
  // Reglas de negocio aplicadas al día seleccionado:
  const esDomingoOLunes = esDiaCerrado(diaSeleccionado.getDay());  // ¿cerrado ese día?
  const fueraDeRango = diaSeleccionado < calendarStart || diaSeleccionado > calendarEnd;  // ¿fuera de hoy +30?

  // ── Selección de fecha (validaciones) ──────────────
  // Valida rango y día hábil; si falla, no cambia la fecha seleccionada.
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
    // Catch vacío: el logout funciona aunque storage/history estén bloqueados.
    try { localStorage.removeItem('token'); localStorage.removeItem('currentUser'); history.replaceState(null, '', window.location.pathname); } catch {}
    setVista('cliente'); setPantallaAcceso('ingreso'); setCorreoIngreso(''); setClaveIngreso('');
    setFormularioRegistro({ nombre: '', apellido: '', email: '', telefono: '', password: '' });
    setAvisoAcceso({ type: 'idle', message: 'Primero iniciá sesión para acceder al turnero.' });
  };

  // POST /login: role admin → panel; role client → turnero. Guarda el JWT.
  const iniciarSesion = async (event) => {
    event.preventDefault();
    // OJO: la clave NO se recorta. El server guarda/verifica lo que el usuario
    // escribió; recortarla acá rompía contraseñas con espacios reales.
    const cred = correoIngreso.trim(), pass = claveIngreso;
    if (!cred || !pass) { setAvisoAcceso({ type: 'error', message: 'Completá usuario/mail y contraseña para iniciar sesión.' }); return; }
    try {
      setAvisoAcceso({ type: 'idle', message: 'Iniciando sesión...' });
      const r = await loginCliente(cred, pass);
      if (r?.role === 'admin') {
        // idCliente null en el admin: señal para no dejar reservar turnos.
        const admin = { idCliente: null, idAdmin: r.admin?.idAdmin ?? null, name: r.admin?.nombre ?? 'Administrador', email: r.admin?.email ?? cred, role: 'admin', usuario:r.admin?.usuario ?? '' };
        setToken(r.token); setCurrentUser(admin);
        // Persiste en localStorage con try/catch (storage bloqueado no rompe el login).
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
  // credential de Google → el back lo verifica y devuelve nuestro JWT.
  // El token de Google nunca se guarda ni se decodifica en el navegador.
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
  // Sin Client ID: avisa en vez de simular una sesión.
  const googleSinConfigurar = () => {
    setAvisoAcceso({
      type: 'error',
      message: 'Falta configurar VITE_GOOGLE_CLIENT_ID (front) y GOOGLE_CLIENT_ID (back). Mientras tanto, entrá con tu mail y contraseña.',
    });
  };
  // Errores del script de Google o de la ventana emergente (popup).
  const falloGoogle = (mensaje) => setAvisoAcceso({ type: 'error', message: mensaje });

  // Registro: POST /registro, vuelve al login con el mail pre-cargado.
  const crearCuenta = async (event) => {
    event.preventDefault(); const { nombre, apellido, email, telefono, password } = formularioRegistro;
    if (!nombre.trim() || !apellido.trim() || !email.trim() || !password.trim() || !telefono.trim()) { setAvisoAcceso({ type: 'error', message: 'Completá nombre, apellido, mail, contraseña y whatsapp para registrarte.' }); return; }
    if (!/^[0-9]{6,20}$/.test(telefono.trim())) { setAvisoAcceso({ type: 'error', message: 'El teléfono debe contener solo números (entre 6 y 20 dígitos).' }); return; }
    // Mínimo de 8 igual al server. La clave se envía tal cual se escribió.
    if (password.length < 8) { setAvisoAcceso({ type: 'error', message: 'La contraseña tiene que tener al menos 8 caracteres.' }); return; }
    try {
      setAvisoAcceso({ type: 'idle', message: 'Creando tu cuenta...' });
      await registrarCliente({ nombre: nombre.trim(), apellido: apellido.trim(), email: email.trim(), telefono: telefono.trim(), password });
      setPantallaAcceso('ingreso'); setCorreoIngreso(email.trim()); setClaveIngreso('');
      setAvisoAcceso({ type: 'success', message: `¡Cuenta creada! Ya podés iniciar sesión con ${email.trim()}.` });
    } catch (error) { setAvisoAcceso({ type: 'error', message: error.message || 'Error al registrar el cliente.' }); }
  };

  // ── Recuperación de contraseña ─────────────────────
  // POST /recuperar: respuesta pareja exista o no la cuenta.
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

  // POST /restablecer con el token del mail; después limpia el ?reset= de la URL.
  const cambiarClave = async (event) => {
    event.preventDefault();
    if (!tokenRecuperacion) { setAvisoAcceso({ type: 'error', message: 'El link no es válido. Pedí uno nuevo.' }); return; }
    if (claveNueva.length < 8) { setAvisoAcceso({ type: 'error', message: 'La contraseña tiene que tener al menos 8 caracteres.' }); return; }
    try {
      setAvisoAcceso({ type: 'idle', message: 'Guardando la nueva contraseña...' });
      await restablecerPassword(tokenRecuperacion, claveNueva);
      // replaceState limpia ?reset= sin recargar; catch por history bloqueado.
      try { history.replaceState(null, '', window.location.pathname); } catch {}
      setTokenRecuperacion(''); setClaveNueva(''); setCorreoRecuperacion('');
      setPantallaAcceso('ingreso');
      setAvisoAcceso({ type: 'success', message: 'Contraseña actualizada. Iniciá sesión con tu nueva clave.' });
    } catch (error) { setAvisoAcceso({ type: 'error', message: error.message || 'No pudimos cambiar la contraseña.' }); }
  };

  // ── Reserva de turno ───────────────────────────────
  // Re-valida y llama a POST /turnos; después refresca agenda y turnos.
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
      // Repone el contacto y limpia la hora elegida.
      setNombreCliente(currentUser?.name ?? ''); setTelefonoCliente(String(currentUser?.phone ?? '').replace(/\D/g, '')); setHoraSeleccionada('');
      // Refresca todo lo afectado por la nueva reserva:
      cargarDisponibilidad(); refrescarOcupados(); if (currentUser?.role === 'admin') await cargarTurnosAdmin(); else await cargarMisTurnos();
    } catch (error) {
      if (error?.status === 401) expulsarPorSesion();
      else setAviso({ type: 'error', message: error.message || 'Error al reservar el turno.' });
    }
    finally { setSubmitting(false); }  // siempre desbloquea el botón
  };

  // ── Datos derivados para vista del cliente ─────────
  const cantidadOcupados = horariosDelDia.length - horariosLibres.length;  // cuántos horarios del día están ocupados
  const emailUsuario = currentUser?.email ?? '';
  // Orden ascendente: la API trae fecha DESC y el "próximo" salía el más lejano.
  const turnosDelUsuario = useMemo(
    () => turnosConfirmados.filter((b) => b.emailCliente === emailUsuario).slice().sort((l, r) => `${l.fecha}T${l.hora}`.localeCompare(`${r.fecha}T${r.hora}`)),
    [turnosConfirmados, emailUsuario]
  );
  // Confirmado = próximos / Expirado = pasados (según estadoDelTurno)
  const turnosPendientes = turnosDelUsuario.filter((b) => b.estado === 'Confirmado');
  const turnosExpirados = turnosDelUsuario.filter((b) => b.estado === 'Expirado'); const proximosTurnos = turnosPendientes.slice(0, 3);  // los 3 próximos para el banner

  // ── Cancelar y reprogramar turno (cliente) ─────────
  // Cancela con baja lógica; >24 h lo valida sePuedeCancelar (y el back).
  const anularTurno = async (bookingId) => {
    if (!window.confirm('¿Seguro que querés cancelar este turno?')) return;
    try { await cancelarTurno(bookingId, token); setAviso({ type: 'success', message: 'Turno cancelado correctamente.' }); cargarDisponibilidad(); refrescarOcupados(); if (currentUser?.role === 'admin') await cargarTurnosAdmin(); else await cargarMisTurnos(); }
    catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al cancelar el turno.' }); }
  };

  // Reprograma con PATCH y recalcula los datos del día en local.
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
  // 'Juan Pérez' → { nombre, apellido } para la DB.
  const dividirNombre = (nombreCompleto) => {
    const partes = String(nombreCompleto).trim().split(/\s+/);
    return { nombre: partes[0] ?? '', apellido: partes.slice(1).join(' ') };
  };
  // Alta: crea, recarga las 2 listas y devuelve { ok } para cerrar el modal.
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
  // Baja lógica: mantiene turnos pasados, no recibe nuevos.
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
  // Borrado físico; FK con turnos → error 547 de SQL (se muestra el aviso).
  const borrarServicio = async (id) => {
    if (!window.confirm('¿Eliminar este servicio del catálogo?')) return false;
    try {
      await eliminarServicio(id, token);
      await cargarServicios();
      return true;
    } catch (error) { if (error.status === 401) expulsarPorSesion(); else setAviso({ type: 'error', message: error.message || 'Error al eliminar el servicio.' }); return false; }
  };

  // ── Guardar bloqueos y horarios laborales ──────────
  // Guarda bloqueos y recarga /bloqueos para reflejar el cambio al instante.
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
  // Horario semanal: igual, recarga /horarios.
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
  // Edición parcial: actualiza nombres en local y recarga por API.
  const editarTurno = async (bookingId, updates) => {
    try {
      setAviso({ type: 'idle', message: 'Guardando el turno...' });
      await actualizarTurno(bookingId, {
        idProfesional: updates.idProfesional ? Number(updates.idProfesional) : undefined,
        idServicio: updates.idServicio ? Number(updates.idServicio) : undefined,
        fecha: updates.fecha || undefined,
        horaInicio: updates.hora || undefined,
        // 'confirmed' no es estado real: se filtran los 4 que acepta el back.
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
  // Navegación con hash #mis-turnos + pushState para el botón atrás.
  const verMisTurnos = () => { setVista('mis-turnos'); try { history.pushState({ view: 'mis-turnos' }, '', '#mis-turnos'); } catch {} };
  const volverAlCliente = () => { setVista('cliente'); try { history.pushState({ view: 'cliente' }, '', window.location.pathname); } catch {} };

  // popstate sincroniza la vista con el hash de la URL.
  useEffect(() => {
    const onPop = () => {
      const isMyBookings = window.location.hash === '#mis-turnos';
      setVista(isMyBookings ? 'mis-turnos' : 'cliente');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // ── Render de pantallas ────────────────────────────
  // Sin sesión (o ?reset=) → IniciarSesion. Cargando → loading/error.
  // Admin → panel; cliente → MisTurnos o Inicio según `vista`.
  if (!sesionIniciada || tokenRecuperacion) return (
    <>
      <IniciarSesion pantallaAcceso={pantallaAcceso} avisoAcceso={avisoAcceso} ingresarConGoogle={ingresarConGoogle} googleClientId={GOOGLE_CLIENT_ID} googleSinConfigurar={googleSinConfigurar} falloGoogle={falloGoogle} iniciarSesion={iniciarSesion} crearCuenta={crearCuenta} pedirRecuperacion={pedirRecuperacion} cambiarClave={cambiarClave} correoIngreso={correoIngreso} claveIngreso={claveIngreso} correoRecuperacion={correoRecuperacion} claveNueva={claveNueva} onMostrarIngreso={() => setPantallaAcceso('ingreso')} onMostrarRegistro={() => setPantallaAcceso('registro')} onMostrarRecuperar={() => setPantallaAcceso('recuperar')} formularioRegistro={formularioRegistro} setCorreoIngreso={setCorreoIngreso} setClaveIngreso={setClaveIngreso} setCorreoRecuperacion={setCorreoRecuperacion} setClaveNueva={setClaveNueva} setFormularioRegistro={setFormularioRegistro} />
      <WhatsApp />
    </>
  );
  // Loading/error: siempre ofrece reintentar y cerrar sesión (antes atrapaba al user).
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
          {/* Reintentar: sube intentoRecarga y se repite la carga. */}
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
      {/* Admin → panel; cliente → MisTurnos o Inicio según `vista`. */}
      {currentUser?.role === 'admin' ? (
        <Admin todosProfesionales={todosProfesionales} profesionales={profesionales} turnos={turnosConfirmados} currentUser={currentUser} bloqueosPorFecha={bloqueosPorFecha} errorCarga={errorCarga} avisoGlobal={aviso} horarioLaboral={horarioLaboral} onRegistrarProfesional={registrarProfesional} onRegistrarServicio={registrarServicio} onBorrarProfesional={borrarProfesional} onBorrarTurno={borrarTurno} onBorrarServicio={borrarServicio} onCerrarSesion={cerrarSesion} onGuardarBloqueos={guardarBloqueosFecha} onGuardarHorarios={guardarHorariosSemanales} onCambiarActivoProfesional={cambiarActivoProfesional} onEditarProfesional={editarProfesional} onEditarTurno={editarTurno} onEditarServicio={editarServicio} servicios={servicios} horariosFijos={horariosFijos} />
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