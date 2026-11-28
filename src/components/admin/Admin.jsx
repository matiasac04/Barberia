// Panel admin: navegación por pestañas, estado de formularios y delegación.
import { useEffect, useMemo, useState } from 'react';
import { fechaAIso } from '../../utilidades/funciones';
import Agenda from './Agenda';
import Turnos from './Turnos';
import PieDePagina from '../comunes/PieDePagina';
import Cabecera from '../comunes/Cabecera';
import Resumen from './Resumen';
import Profesionales from './Profesionales';
import Horarios from './Horarios';
import Servicios from './Servicios';

// ── Constantes de formularios y opciones ──────────────
// Estados en español: 'Expirado' es derivado, no va en el select.
const etiquetasEstado = { Confirmado: 'Confirmado', Completado: 'Completado', NoSePresento: 'No se presentó', Cancelado: 'Cancelado', Expirado: 'Expirado' };
const clasesEstado = { Confirmado: 'status-confirmed', Completado: 'status-completed', NoSePresento: 'status-no-show', Cancelado: 'status-cancelled', Expirado: 'status-cancelled' };
const opcionesEstado = [
  { value: 'Confirmado', label: 'Confirmado' },
  { value: 'Completado', label: 'Completado' },
  { value: 'NoSePresento', label: 'No se presentó' },
  { value: 'Cancelado', label: 'Cancelado' },
];
const opcionesPestana = [
  { id: 'resumen', label: 'Resumen' }, { id: 'profesionales', label: 'Profesionales' }, { id: 'servicios', label: 'Servicios' },
  { id: 'horarios', label: 'Horarios' }, { id: 'turnos', label: 'Turnos' }, { id: 'agenda', label: 'Agenda' },
];
// Lee la pestaña del hash de la URL (#admin/<pestana>). Si no es válida, cae en 'resumen'.
const leerPestanaDesdeHash = () => {
  const m = window.location.hash.match(/^#admin\/([a-z]+)$/);
  return m && opcionesPestana.some((t) => t.id === m[1]) ? m[1] : 'resumen';
};
const profesionalVacio = { id: '', name: '', email: '', telefono: '' };
const servicioVacio = { id: '', name: '', price: '', duracion: '' };
const crearFormularioTurno = (b) => ({
  nombreCliente: b?.nombreCliente ?? '', telefonoCliente: String(b?.telefonoCliente ?? '').replace(/\D/g, ''), idProfesional: b?.idProfesional ?? '',
  // Expirado es un estado derivado (no existe en la BD): se muestra como
  // Confirmado para que el <select> nunca quede en blanco al editar.
  idServicio: b?.idServicio ?? '', fecha: b?.fecha ?? '', hora: b?.hora ?? '', estado: b?.estado === 'Expirado' ? 'Confirmado' : (b?.estado ?? 'Confirmado'),
});

function Admin({ todosProfesionales, profesionales, turnos, currentUser, bloqueosPorFecha, errorCarga, avisoGlobal, horarioLaboral, onRegistrarProfesional, onRegistrarServicio, onBorrarProfesional, onBorrarTurno, onBorrarServicio, onCerrarSesion, onGuardarBloqueos, onGuardarHorarios, onCambiarActivoProfesional, onEditarProfesional, onEditarTurno, onEditarServicio, servicios, horariosFijos }) {
  // ── Estado de formularios y selección ─────────────
  // Pestaña activa sincronizada con hash (#admin/<pestana>)
  const [pestanaActiva, setPestanaActiva] = useState(leerPestanaDesdeHash);
  // Formularios de alta/edición
  const [formularioProfesional, setFormularioProfesional] = useState(profesionalVacio);
  const [formularioServicio, setFormularioServicio] = useState(servicioVacio);
  // Contexto para horarios: profesional y fecha seleccionados
  const [profesionalHorario, setProfesionalHorario] = useState(profesionales[0]?.id ?? '');
  // Fecha para bloqueos puntuales (hoy por defecto, normalizada a 00:00)
  const [fechaHorario, setFechaHorario] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return fechaAIso(d); });
  // Selección y formulario para edición de turnos
  const [turnoSeleccionadoId, setTurnoSeleccionadoId] = useState(turnos[0]?.id ?? '');
  const [formularioTurno, setFormularioTurno] = useState(crearFormularioTurno(turnos[0]));
  // Aviso global para feedback de acciones CRUD
  const [aviso, setAviso] = useState({ type: 'idle', message: 'Administrá profesionales, servicios, horarios y turnos desde aquí.' });
  // Reselecciona el primero válido si el profesional elegido desapareció.
  useEffect(() => { if (profesionales.length === 0) { setProfesionalHorario(''); return; } if (!profesionales.some((b) => String(b.id) === String(profesionalHorario))) setProfesionalHorario(profesionales[0].id); }, [profesionales, profesionalHorario]);
  // Reselecciona el primer turno válido y recarga el formulario.
  useEffect(() => { if (turnos.length === 0) { setTurnoSeleccionadoId(''); setFormularioTurno(crearFormularioTurno()); return; } const sel = turnos.find((b) => b.id === turnoSeleccionadoId) ?? turnos[0]; setTurnoSeleccionadoId(sel.id); setFormularioTurno(crearFormularioTurno(sel)); }, [turnos, turnoSeleccionadoId]);
  // ── Navegación por historial ──────────────────────
  // Pestaña ↔ hash: normaliza la URL al montar y escucha 'popstate'.
  useEffect(() => {
    const inicial = leerPestanaDesdeHash();
    try { history.replaceState({ adminTab: inicial }, '', `#admin/${inicial}`); } catch {}
    const onPop = () => setPestanaActiva(leerPestanaDesdeHash());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const cambiarPestana = (id) => {
    if (id === pestanaActiva) return;
    setPestanaActiva(id);
    try { history.pushState({ adminTab: id }, '', `#admin/${id}`); } catch {}
  };
  // ── Datos derivados (conteo por estado) ───────────
  // Conteo para el Resumen; incluye Expirado aunque no sea editable.
  const conteoEstados = useMemo(() => turnos.reduce((a, b) => { a[b.estado] = (a[b.estado] ?? 0) + 1; return a; }, { Confirmado: 0, Completado: 0, NoSePresento: 0, Cancelado: 0, Expirado: 0 }), [turnos]);
  // ── Handlers de formularios ───────────────────────
  const guardarProfesional = async (e) => {
    e.preventDefault();
    if (!formularioProfesional.name.trim()) { setAviso({ type: 'error', message: 'Escribí un nombre para guardar el profesional.' }); return; }
    if (formularioProfesional.name.trim().length > 100) { setAviso({ type: 'error', message: 'El nombre no puede superar los 100 caracteres.' }); return; }
    if (formularioProfesional.email.trim().length > 150) { setAviso({ type: 'error', message: 'El mail no puede superar los 150 caracteres.' }); return; }
    let res;
    if (formularioProfesional.id) {
      // Modo edición: llama onEditarProfesional y muestra feedback
      res = await onEditarProfesional(formularioProfesional.id, formularioProfesional.name.trim(), formularioProfesional.email, formularioProfesional.telefono);
      setAviso(res.ok ? { type: 'success', message: 'Profesional actualizado.' } : { type: 'error', message: res.error || 'No se pudo actualizar el profesional.' });
    } else {
      // Modo alta: llama onRegistrarProfesional
      res = await onRegistrarProfesional(formularioProfesional.name.trim(), formularioProfesional.email, formularioProfesional.telefono);
      setAviso(res.ok ? { type: 'success', message: 'Profesional agregado.' } : { type: 'error', message: res.error || 'No se pudo agregar el profesional.' });
    }
    if (res.ok) setFormularioProfesional(profesionalVacio);
  };
  const confirmarBorradoProfesional = async (id) => {
    const res = await onBorrarProfesional(id);
    if (res.ok) setFormularioProfesional(profesionalVacio);
    else if (res.error) setAviso({ type: 'error', message: res.error });
  };
  const guardarServicio = async (e) => {
    e.preventDefault();
    const pv = Number(formularioServicio.price);
    const dv = Number(formularioServicio.duracion);
    if (!formularioServicio.name.trim() || Number.isNaN(pv) || pv <= 0) { setAviso({ type: 'error', message: 'Completá nombre y precio válido para guardar el servicio.' }); return; }
    if (Number.isNaN(dv) || dv <= 0 || !Number.isInteger(dv) || dv > 480) { setAviso({ type: 'error', message: 'Completá una duración válida (entre 1 y 480 minutos).' }); return; }
    if (!/^\d+(?:\.\d{1,2})?$/.test(String(formularioServicio.price).trim()) || pv > 99999999.99) { setAviso({ type: 'error', message: 'El precio debe ser un número válido (máximo $99.999.999,99).' }); return; }
    let ok;
    if (formularioServicio.id) {
      // Modo edición de servicio
      ok = await onEditarServicio(formularioServicio.id, formularioServicio.name.trim(), pv, dv);
      if (ok) setAviso({ type: 'success', message: 'Servicio actualizado.' });
    } else {
      // Modo alta de servicio
      ok = await onRegistrarServicio(formularioServicio.name.trim(), pv, dv);
      if (ok) setAviso({ type: 'success', message: 'Servicio agregado.' });
    }
    if (ok) setFormularioServicio(servicioVacio);
  };
  const confirmarBorradoServicio = async (s) => { if (await onBorrarServicio(s.id)) setFormularioServicio(servicioVacio); };
  const guardarTurno = async (e) => {
    e.preventDefault();
    if (!turnoSeleccionadoId) { setAviso({ type: 'error', message: 'No hay un turno seleccionado para editar.' }); return; }
    if (!formularioTurno.nombreCliente.trim() || !formularioTurno.telefonoCliente.trim()) { setAviso({ type: 'error', message: 'Completá nombre y celular del turno.' }); return; }
    if (!/^[0-9]{6,20}$/.test(formularioTurno.telefonoCliente.trim())) { setAviso({ type: 'error', message: 'El teléfono debe contener solo números (entre 6 y 20 dígitos).' }); return; }
    // Llama a PATCH /turnos/:id vía onEditarTurno; recibe boolean
    const ok = await onEditarTurno(turnoSeleccionadoId, formularioTurno);
    setAviso(ok ? { type: 'success', message: 'Turno actualizado en la base de datos.' } : { type: 'error', message: 'No se pudo actualizar el turno. Revisá la conexión y que la sesión siga activa.' });
  };
  // ── Render del panel ──────────────────────────────
  // Turno seleccionado para el formulario de edición (usa id para mantener sincronización)
  const turnoSeleccionado = turnos.find((b) => b.id === turnoSeleccionadoId) ?? turnos[0] ?? null;
  // Carga registro en formulario para modo edición
  const cargarProfesionalEnForm = (b) => setFormularioProfesional({ id: b.id, name: b.name, email: b.email ?? '', telefono: String(b.telefono ?? '').replace(/\D/g, '') });
  const cargarServicioEnForm = (s) => setFormularioServicio({ id: s.id, name: s.name, price: String(s.price), duracion: s.durationMinutes != null ? String(s.durationMinutes) : '' });
  const cargarTurnoEnForm = (b) => { setTurnoSeleccionadoId(b.id); setFormularioTurno(crearFormularioTurno(b)); };
  return (
    <main className="simple-page admin-page">
      <Cabecera subtitle="Panel administrativo" />
      <section className="simple-card client-topbar admin-topbar">
        <div><h2>Panel de administración</h2><p>Controlá la operación de la barbería.{currentUser ? ` Sesión activa: ${currentUser.usuario}.` : ''}</p></div>
        <button type="button" className="client-logout" onClick={onCerrarSesion}>Cerrar sesión</button>
      </section>
      {/* El panel se dibuja siempre: el aviso avisa si la carga falló. */}
      {errorCarga && <div className="simple-feedback error admin-feedback">{errorCarga} Los paneles de abajo se muestran igual, pero esos datos están vacíos o desactualizados.</div>}
      <section className="simple-card admin-tabs">
        {/* Pestañas: cambia la activa y actualiza el hash. */}
        {opcionesPestana.map((t) => <button key={t.id} type="button" aria-pressed={pestanaActiva === t.id} className={`admin-tab ${pestanaActiva === t.id ? 'selected' : ''}`} onClick={() => cambiarPestana(t.id)}>{t.label}</button>)}
      </section>
      <section className="admin-content">
        {/* Cada panel recibe datos y handlers; App hace las llamadas a la API. */}
        {pestanaActiva === 'resumen' && <Resumen opcionesEstado={opcionesEstado} conteoEstados={conteoEstados} />}
        {pestanaActiva === 'profesionales' && <Profesionales todosProfesionales={todosProfesionales} formularioProfesional={formularioProfesional} profesionales={profesionales} profesionalVacio={profesionalVacio} onCambioFormularioProfesional={setFormularioProfesional} onGuardarProfesional={guardarProfesional} onCancelarEdicionProfesional={() => setFormularioProfesional(profesionalVacio)} onBorrarProfesional={confirmarBorradoProfesional} onEmpezarEdicionProfesional={cargarProfesionalEnForm} onCambiarActivoProfesional={onCambiarActivoProfesional} />}
        {pestanaActiva === 'servicios' && <Servicios servicioVacio={servicioVacio} onCancelarEdicionServicio={() => setFormularioServicio(servicioVacio)} onBorrarServicio={confirmarBorradoServicio} onCambioFormularioServicio={setFormularioServicio} onGuardarServicio={guardarServicio} onEmpezarEdicionServicio={cargarServicioEnForm} formularioServicio={formularioServicio} servicios={servicios} />}
        {pestanaActiva === 'horarios' && <Horarios profesionales={profesionales} bloqueosPorFecha={bloqueosPorFecha} horarioLaboral={horarioLaboral} onGuardarBloqueos={onGuardarBloqueos} onGuardarHorarios={onGuardarHorarios} profesionalHorario={profesionalHorario} fechaHorario={fechaHorario} setProfesionalHorario={setProfesionalHorario} setFechaHorario={setFechaHorario} horariosFijos={horariosFijos} />}
        {pestanaActiva === 'turnos' && <Turnos profesionales={profesionales} formularioTurno={formularioTurno} etiquetasEstado={etiquetasEstado} clasesEstado={clasesEstado} opcionesEstado={opcionesEstado} turnos={turnos} onCambioFormularioTurno={setFormularioTurno} onGuardarTurno={guardarTurno} onBorrarTurno={onBorrarTurno} onEmpezarEdicionTurno={cargarTurnoEnForm} servicios={servicios} turnoSeleccionado={turnoSeleccionado} />}
        {pestanaActiva === 'agenda' && <Agenda turnos={turnos} profesionales={profesionales} etiquetasEstado={etiquetasEstado} clasesEstado={clasesEstado} />}
      </section>
      {/* App también avisa cuando falla un guardado/borrado (ej. 409 al borrar
          un servicio con turnos). Antes esos errores quedaban invisibles. */}
      {avisoGlobal?.type !== 'idle' && avisoGlobal?.message && (
        <div className={`simple-feedback ${avisoGlobal.type} admin-feedback`}>{avisoGlobal.message}</div>
      )}
      <div className={`simple-feedback ${aviso.type} admin-feedback`}>{aviso.message}</div>
      <PieDePagina />
    </main>
  );
}
export default Admin;