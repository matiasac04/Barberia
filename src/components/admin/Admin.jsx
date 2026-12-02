import { useEffect, useMemo, useState } from 'react';  // trae hooks para estado, efectos y cálculos
import { fechaAIso } from '../../utilidades/funciones';  // trae el helper para convertir fechas a iso
import Agenda from './Agenda';
import Turnos from './Turnos';
import PieDePagina from '../comunes/PieDePagina';
import Cabecera from '../comunes/Cabecera';
import Resumen from './Resumen';
import Profesionales from './Profesionales';
import Horarios from './Horarios';
import Servicios from './Servicios';

const etiquetasEstado = { Confirmado: 'Confirmado', Completado: 'Completado', NoSePresento: 'No se presentó', Cancelado: 'Cancelado', Expirado: 'Expirado' };  // texto que se muestra para cada estado
const clasesEstado = { Confirmado: 'status-confirmed', Completado: 'status-completed', NoSePresento: 'status-no-show', Cancelado: 'status-cancelled', Expirado: 'status-cancelled' };  // clase CSS por estado
const opcionesEstado = [  // opciones del selector de estado
  { value: 'Confirmado', label: 'Confirmado' },  // turno confirmado
  { value: 'Completado', label: 'Completado' },  // turno completado
  { value: 'NoSePresento', label: 'No se presentó' },  // cliente que no vino
  { value: 'Cancelado', label: 'Cancelado' },  // turno cancelado
];
const opcionesPestana = [  // pestañas del panel administrativo
  { id: 'resumen', label: 'Resumen' }, { id: 'profesionales', label: 'Profesionales' }, { id: 'servicios', label: 'Servicios' },  // resumen, profesionales y servicios
  { id: 'horarios', label: 'Horarios' }, { id: 'turnos', label: 'Turnos' }, { id: 'agenda', label: 'Agenda' },  // horarios, turnos y agenda
];
const leerPestanaDesdeHash = () => {  // lee la pestaña activa desde el # de la URL
  const m = window.location.hash.match(/^#admin\/([a-z]+)$/);  // busca un hash con formato #admin/xxx
  return m && opcionesPestana.some((t) => t.id === m[1]) ? m[1] : 'resumen'; // si es válida la usa, si no vuelve a resumen
};
const profesionalVacio = { id: '', name: '', email: '', telefono: '' };  // formulario vacío de profesional
const servicioVacio = { id: '', name: '', price: '', duracion: '' };  // formulario vacío de servicio
const crearFormularioTurno = (b) => ({ // arma el formulario del turno desde un turno existente
  nombreCliente: b?.nombreCliente ?? '', telefonoCliente: String(b?.telefonoCliente ?? '').replace(/\D/g, ''), idProfesional: b?.idProfesional ?? '',  // nombre, celular sin caracteres raros y profesional
  idServicio: b?.idServicio ?? '', fecha: b?.fecha ?? '', hora: b?.hora ?? '', estado: b?.estado === 'Expirado' ? 'Confirmado' : (b?.estado ?? 'Confirmado'), // servicio, fecha, hora y estado (expirado pasa a confirmado)
});

function Admin({ todosProfesionales, profesionales, turnos, currentUser, bloqueosPorFecha, errorCarga, avisoGlobal, horarioLaboral, onRegistrarProfesional, onRegistrarServicio, onBorrarProfesional, onBorrarTurno, onBorrarServicio, onCerrarSesion, onGuardarBloqueos, onGuardarHorarios, onCambiarActivoProfesional, onEditarProfesional, onEditarTurno, onEditarServicio, servicios, horariosFijos }) {  // componente principal del panel admin: recibe los datos y los handlers del App
  const [pestanaActiva, setPestanaActiva] = useState(leerPestanaDesdeHash);  // pestaña visible, se inicializa desde la URL
  const [formularioProfesional, setFormularioProfesional] = useState(profesionalVacio);  // datos del formulario de profesional
  const [formularioServicio, setFormularioServicio] = useState(servicioVacio);  // datos del formulario de servicio
  const [profesionalHorario, setProfesionalHorario] = useState(profesionales[0]?.id ?? '');  // profesional elegido en el panel de horarios
  const [fechaHorario, setFechaHorario] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return fechaAIso(d); });  // fecha elegida en horarios, arranca en hoy a medianoche
  const [turnoSeleccionadoId, setTurnoSeleccionadoId] = useState(turnos[0]?.id ?? '');  // id del turno que se está editando
  const [formularioTurno, setFormularioTurno] = useState(crearFormularioTurno(turnos[0]));  // datos del formulario de turno
  const [aviso, setAviso] = useState({ type: 'idle', message: 'Administrá profesionales, servicios, horarios y turnos desde aquí.' });  // mensaje de feedback del panel
  useEffect(() => { if (profesionales.length === 0) { setProfesionalHorario(''); return; } if (!profesionales.some((b) => String(b.id) === String(profesionalHorario))) setProfesionalHorario(profesionales[0].id); }, [profesionales, profesionalHorario]);  // si no hay profesionales limpia; si el elegido ya no existe toma el primero
  useEffect(() => { if (turnos.length === 0) { setTurnoSeleccionadoId(''); setFormularioTurno(crearFormularioTurno()); return; } const sel = turnos.find((b) => b.id === turnoSeleccionadoId) ?? turnos[0]; setTurnoSeleccionadoId(sel.id); setFormularioTurno(crearFormularioTurno(sel)); }, [turnos, turnoSeleccionadoId]);  // mantiene el turno elegido y su formulario al cambiar la lista
  useEffect(() => {  // sincroniza la pestaña con el historial del navegador
    const inicial = leerPestanaDesdeHash();  // pestaña inicial según la URL
    try { history.replaceState({ adminTab: inicial }, '', `#admin/${inicial}`); } catch {}  // deja el hash #admin/xxx en la URL
    const onPop = () => setPestanaActiva(leerPestanaDesdeHash());  // al ir hacia atrás, actualiza la pestaña
    window.addEventListener('popstate', onPop);  // escucha los botones atrás y adelante
    return () => window.removeEventListener('popstate', onPop);  // limpia el listener al desmontar
  }, []);  // se ejecuta una sola vez al montar
  const cambiarPestana = (id) => {  // cambia de pestaña y actualiza la URL
    if (id === pestanaActiva) return;  // si ya está activa, no hace nada
    setPestanaActiva(id);  // guarda la pestaña en el estado
    try { history.pushState({ adminTab: id }, '', `#admin/${id}`); } catch {}  // empuja el nuevo hash al historial
  };
  const conteoEstados = useMemo(() => turnos.reduce((a, b) => { a[b.estado] = (a[b.estado] ?? 0) + 1; return a; }, { Confirmado: 0, Completado: 0, NoSePresento: 0, Cancelado: 0, Expirado: 0 }), [turnos]);  // cuenta turnos por estado, se recalcula si cambian
  const guardarProfesional = async (e) => {  // guarda el profesional, ya sea alta o edición
    e.preventDefault();  // evita que el formulario recargue la página
    if (!formularioProfesional.name.trim()) { setAviso({ type: 'error', message: 'Escribí un nombre para guardar el profesional.' }); return; }  // valida que haya nombre
    if (formularioProfesional.name.trim().length > 100) { setAviso({ type: 'error', message: 'El nombre no puede superar los 100 caracteres.' }); return; }  // valida el largo del nombre
    if (!/\p{L}/u.test(formularioProfesional.name) || /\d/.test(formularioProfesional.name)) { setAviso({ type: 'error', message: 'El nombre del profesional debe contener letras y no números.' }); return; }  // valida que el nombre tenga letras
    if (!formularioProfesional.email.trim()) { setAviso({ type: 'error', message: 'Escribí un mail para guardar el profesional.' }); return; }
    if (formularioProfesional.email.trim().length > 150) { setAviso({ type: 'error', message: 'El mail no puede superar los 150 caracteres.' }); return; }  // valida el largo del mail
    // valida el formato del mail antes de guardar
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formularioProfesional.email.trim())) { setAviso({ type: 'error', message: 'El mail del profesional no es válido.' }); return; }
    let res;  // guarda la respuesta del backend
    if (formularioProfesional.id) {  // si tiene id, es una edición
      res = await onEditarProfesional(formularioProfesional.id, formularioProfesional.name.trim(), formularioProfesional.email, formularioProfesional.telefono);  // pide editar con los datos
      setAviso(res.ok ? { type: 'success', message: 'Profesional actualizado.' } : { type: 'error', message: res.error || 'No se pudo actualizar el profesional.' }); // avisa el resultado
    } else {  // si no tiene id, es un alta
      res = await onRegistrarProfesional(formularioProfesional.name.trim(), formularioProfesional.email, formularioProfesional.telefono);  // pide registrar el profesional
      setAviso(res.ok ? { type: 'success', message: 'Profesional agregado.' } : { type: 'error', message: res.error || 'No se pudo agregar el profesional.' }); // avisa el resultado
    }
    if (res.ok) setFormularioProfesional(profesionalVacio);  // si salió bien, limpia el formulario
  };
  const confirmarBorradoProfesional = async (id) => {  // pide borrar un profesional
    const res = await onBorrarProfesional(id);  // manda el borrado al backend
    if (res.ok) setFormularioProfesional(profesionalVacio);  // si borra, limpia el formulario
    else if (res.error) setAviso({ type: 'error', message: res.error });  // si falla, muestra el error
  };
  const guardarServicio = async (e) => {  // guarda el servicio, ya sea alta o edición
    e.preventDefault();  // evita que el formulario recargue la página
    const pv = Number(formularioServicio.price);  // precio como número
    const dv = Number(formularioServicio.duracion);  // duración como número
    if (!formularioServicio.name.trim() || Number.isNaN(pv) || pv <= 0) { setAviso({ type: 'error', message: 'Completá nombre y precio válido para guardar el servicio.' }); return; }  // valida nombre y precio
    if (Number.isNaN(dv) || dv <= 0 || !Number.isInteger(dv) || dv > 480) { setAviso({ type: 'error', message: 'Completá una duración válida (entre 1 y 480 minutos).' }); return; }  // valida la duración
    if (!/^\d+(?:\.\d{1,2})?$/.test(String(formularioServicio.price).trim()) || pv > 99999999.99) { setAviso({ type: 'error', message: 'El precio debe ser un número válido (máximo $99.999.999,99).' }); return; }  // valida formato y tope del precio
    let ok;
    if (formularioServicio.id) {  // si tiene id, es una edición
      ok = await onEditarServicio(formularioServicio.id, formularioServicio.name.trim(), pv, dv);  // pide editar con los datos
      if (ok) setAviso({ type: 'success', message: 'Servicio actualizado.' });  // avisa que se actualizó
    } else {  // si no tiene id, es un alta
      ok = await onRegistrarServicio(formularioServicio.name.trim(), pv, dv);  // pide registrar el servicio
      if (ok) setAviso({ type: 'success', message: 'Servicio agregado.' });  // avisa que se agregó
    }
    if (ok) setFormularioServicio(servicioVacio);  // si salió bien, limpia el formulario
  };
  const confirmarBorradoServicio = async (s) => { if (await onBorrarServicio(s.id)) setFormularioServicio(servicioVacio); };  // borra el servicio y limpia el formulario
  const guardarTurno = async (e) => {  // guarda los cambios del turno elegido
    e.preventDefault();  // evita que el formulario recargue la página
    if (!turnoSeleccionadoId) { setAviso({ type: 'error', message: 'No hay un turno seleccionado para editar.' }); return; }  // valida que haya un turno elegido
    if (!formularioTurno.nombreCliente.trim() || !formularioTurno.telefonoCliente.trim()) { setAviso({ type: 'error', message: 'Completá nombre y celular del turno.' }); return; }  // valida nombre y celular
    if (!/\p{L}/u.test(formularioTurno.nombreCliente) || /\d/.test(formularioTurno.nombreCliente)) { setAviso({ type: 'error', message: 'El nombre del cliente debe contener letras y no números.' }); return; }  // valida que el nombre tenga letras
    if (!/^[0-9]{6,20}$/.test(formularioTurno.telefonoCliente.trim())) { setAviso({ type: 'error', message: 'El teléfono debe contener solo números (entre 6 y 20 dígitos).' }); return; }  // valida el teléfono
    const ok = await onEditarTurno(turnoSeleccionadoId, formularioTurno);  // manda a editar el turno
    setAviso(ok ? { type: 'success', message: 'Turno actualizado en la base de datos.' } : { type: 'error', message: 'No se pudo actualizar el turno. Revisá la conexión y que la sesión siga activa.' }); // avisa si se pudo o no
  };
  const turnoSeleccionado = turnos.find((b) => b.id === turnoSeleccionadoId) ?? turnos[0] ?? null;  // turno que se está editando
  const cargarProfesionalEnForm = (b) => setFormularioProfesional({ id: b.id, name: b.name, email: b.email ?? '', telefono: String(b.telefono ?? '').replace(/\D/g, '') });  // carga un profesional en el formulario para editarlo
  const cargarServicioEnForm = (s) => setFormularioServicio({ id: s.id, name: s.name, price: String(s.price), duracion: s.durationMinutes != null ? String(s.durationMinutes) : '' }); // carga un servicio en el formulario para editarlo
  const cargarTurnoEnForm = (b) => { setTurnoSeleccionadoId(b.id); setFormularioTurno(crearFormularioTurno(b)); };  // selecciona un turno y lo carga en el formulario
  return (  // devuelve la página del panel
    <main className="simple-page admin-page"> {/* contenedor principal */}
      <Cabecera subtitle="Panel administrativo" /> {/* BUSCAR TEXTO: subtítulo del panel · subtitulo del panel */}
      <section className="simple-card client-topbar admin-topbar"> {/* barra superior del panel */}
        <div><h2>Panel de administración</h2><p>Controlá la operación de la barbería.{currentUser ? ` Sesión activa: ${currentUser.usuario}.` : ''}</p></div> {/* BUSCAR TEXTO: título y usuario con sesión activa · titulo y usuario con sesion activa · Panel de administracion */}
        <button type="button" className="client-logout" onClick={onCerrarSesion}>{/* BUSCAR BOTON: Cerrar sesión · Cerrar sesion · boton cerrar sesion */}Cerrar sesión</button>
      </section>
      {errorCarga && <div className="simple-feedback error admin-feedback">{errorCarga} Los paneles de abajo se muestran igual, pero esos datos están vacíos o desactualizados.</div>} {/* aviso si falló la carga */}
      <section className="simple-card admin-tabs"> {/* pestañas del panel */}
        {opcionesPestana.map((t) => <button key={t.id} type="button" aria-pressed={pestanaActiva === t.id} className={`admin-tab ${pestanaActiva === t.id ? 'selected' : ''}`} onClick={() => cambiarPestana(t.id)}>{t.label}</button>)}{/* botón por pestaña, resalta la activa */}
      </section>
      <section className="admin-content"> {/* contenido de la pestaña activa */}
        {pestanaActiva === 'resumen' && <Resumen opcionesEstado={opcionesEstado} conteoEstados={conteoEstados} />} {/* muestra el resumen */}
        {pestanaActiva === 'profesionales' && <Profesionales todosProfesionales={todosProfesionales} formularioProfesional={formularioProfesional} profesionales={profesionales} profesionalVacio={profesionalVacio} onCambioFormularioProfesional={setFormularioProfesional} onGuardarProfesional={guardarProfesional} onCancelarEdicionProfesional={() => setFormularioProfesional(profesionalVacio)} onBorrarProfesional={confirmarBorradoProfesional} onEmpezarEdicionProfesional={cargarProfesionalEnForm} onCambiarActivoProfesional={onCambiarActivoProfesional} />} {/* muestra el panel de profesionales con sus handlers */}
        {pestanaActiva === 'servicios' && <Servicios servicioVacio={servicioVacio} onCancelarEdicionServicio={() => setFormularioServicio(servicioVacio)} onBorrarServicio={confirmarBorradoServicio} onCambioFormularioServicio={setFormularioServicio} onGuardarServicio={guardarServicio} onEmpezarEdicionServicio={cargarServicioEnForm} formularioServicio={formularioServicio} servicios={servicios} />} {/* muestra el panel de servicios */}
        {pestanaActiva === 'horarios' && <Horarios profesionales={profesionales} bloqueosPorFecha={bloqueosPorFecha} horarioLaboral={horarioLaboral} onGuardarBloqueos={onGuardarBloqueos} onGuardarHorarios={onGuardarHorarios} profesionalHorario={profesionalHorario} fechaHorario={fechaHorario} setProfesionalHorario={setProfesionalHorario} setFechaHorario={setFechaHorario} horariosFijos={horariosFijos} />} {/* muestra el panel de horarios */}
        {pestanaActiva === 'turnos' && <Turnos profesionales={profesionales} formularioTurno={formularioTurno} etiquetasEstado={etiquetasEstado} clasesEstado={clasesEstado} opcionesEstado={opcionesEstado} turnos={turnos} onCambioFormularioTurno={setFormularioTurno} onGuardarTurno={guardarTurno} onBorrarTurno={onBorrarTurno} onEmpezarEdicionTurno={cargarTurnoEnForm} servicios={servicios} turnoSeleccionado={turnoSeleccionado} />} {/* muestra el panel de turnos */}
        {pestanaActiva === 'agenda' && <Agenda turnos={turnos} profesionales={profesionales} etiquetasEstado={etiquetasEstado} clasesEstado={clasesEstado} />} {/* muestra la agenda */}
      </section>
      {avisoGlobal?.type !== 'idle' && avisoGlobal?.message && (  // si hay aviso global, lo muestra
        <div className={`simple-feedback ${avisoGlobal.type} admin-feedback`}>{avisoGlobal.message}</div>
      )}
      <div className={`simple-feedback ${aviso.type} admin-feedback`}>{aviso.message}</div> {/* mensaje del propio panel */}
      <PieDePagina /> {/* pie de página */}
    </main>
  );
}
export default Admin;  // exporta el componente para usarlo en el App





