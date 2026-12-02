import { useEffect, useState } from 'react'; // trae hooks para el estado y los efectos
import { DIAS_ATENCION, bloqueosDeLaFecha, patronDelDia, horariosDeLaSemana, fechaAIso } from '../../utilidades/funciones'; // trae helpers de fechas y horarios

const today = new Date(); // fecha de hoy
const minIso = fechaAIso(today); // fecha mínima permitida en el calendario
const maxDate = new Date(today); maxDate.setDate(maxDate.getDate() + 30); // fecha máxima: hoy más 30 días
const maxIso = fechaAIso(maxDate); // fecha máxima en formato iso

const DIAS = [ // días laborables con su número y etiqueta
  { day: 2, label: 'Martes' }, // martes
  { day: 3, label: 'Miércoles' }, // miércoles
  { day: 4, label: 'Jueves' }, // jueves
  { day: 5, label: 'Viernes' }, // viernes
  { day: 6, label: 'Sábado' }, // sábado
];

const armarFormularioSemanal = (idProfesional, horarioLaboral) => { // arma el formulario semanal del profesional
  const rows = (Array.isArray(horarioLaboral) ? horarioLaboral : []).filter((r) => String(r.idProfesional) === String(idProfesional)); // filtra los horarios guardados del profesional
  const form = {}; // objeto donde se arma el formulario
  DIAS_ATENCION.forEach((day) => { // recorre los días de atención
    const dayRows = rows.filter((r) => Number(r.diaSemana) === day && r.horaEntrada != null && r.horaSalida != null); // horarios válidos de ese día
    const ranges = dayRows.slice(0, 2).map((r) => ({ in: r.horaEntrada, out: r.horaSalida })); // toma hasta dos rangos de entrada y salida
    while (ranges.length < 2) ranges.push({ in: '', out: '' }); // completa con rangos vacíos hasta llegar a dos
    form[day] = { off: dayRows.length === 0, ranges }; // guarda el día: descanso si no tiene horarios
  });
  return form; // devuelve el formulario armado
};

function Horarios({ profesionales, bloqueosPorFecha, horarioLaboral, onGuardarBloqueos, onGuardarHorarios, profesionalHorario, setProfesionalHorario, fechaHorario, setFechaHorario, horariosFijos }) { // panel de horarios: recibe profesional, fecha, horarios y handlers
  const [aviso, setAviso] = useState(null); // mensaje de feedback para el usuario
  const [formularioSemanal, setFormularioSemanal] = useState(() => armarFormularioSemanal(profesionalHorario, horarioLaboral)); // formulario con los rangos por día
  const [guardando, setGuardando] = useState(false); // bandera mientras se guarda

  useEffect(() => { if (profesionalHorario) setFormularioSemanal(armarFormularioSemanal(profesionalHorario, horarioLaboral)); }, [profesionalHorario, horarioLaboral]); // recarga el form si cambia el profesional o los horarios

  if (!profesionalHorario || !Array.isArray(profesionales) || profesionales.length === 0) return <article className="simple-card admin-panel"><h2>{/* BUSCAR TEXTO: Horarios */}Horarios</h2><p className="admin-note">{/* BUSCAR TEXTO: Agregá un profesional para gestionar sus horarios. · Agrega un profesional para gestionar sus horarios. */}Agregá un profesional para gestionar sus horarios.</p></article>; // si no hay profesional, pide agregar uno

  const patronDia = patronDelDia(new Date(`${fechaHorario}T00:00:00`)); // patrón de atención del día elegido
  const cerrado = !patronDia; // domingo o lunes: día cerrado
  const horariosDelDia = patronDia ? horariosDeLaSemana(horarioLaboral, profesionalHorario, patronDia, horariosFijos) : []; // horarios posibles de ese día
  const bloqueos = bloqueosDeLaFecha(bloqueosPorFecha, profesionalHorario, fechaHorario, horariosDelDia); // bloqueos guardados para la fecha
  const diaTomado = bloqueos.length > 0 && horariosDelDia.length > 0 && bloqueos.length === horariosDelDia.length; // verdadero si todos los horarios están bloqueados

  const actualizarRango = (day, idx, field, value) => setFormularioSemanal((p) => ({ ...p, [day]: { ...p[day], ranges: p[day].ranges.map((r, i) => (i === idx ? { ...r, [field]: value } : r)) } })); // cambia la entrada o salida de un rango
  const toggleOff = (day) => setFormularioSemanal((p) => { const off = !p[day].off; return { ...p, [day]: { ...p[day], off, ranges: off ? [{ in: '', out: '' }, { in: '', out: '' }] : p[day].ranges } }; }); // al marcar descanso, limpia las dos franjas

  const guardarSemanal = async () => { // valida y guarda el horario semanal
    const horarios = []; // lista de rangos a guardar
    for (const day of DIAS_ATENCION) { // recorre cada día
      const d = formularioSemanal[day]; // datos del día
      if (!d || d.off) continue; // salta los días de descanso
      for (const r of d.ranges) { // recorre los rangos del día
        if (!r.in && !r.out) continue; // salta los rangos vacíos
        if (!r.in || !r.out) { // valida que no falte entrada o salida
          setAviso({ type: 'error', message: `En ${DIAS.find((w) => w.day === day)?.label} cargaste un bloque incompleto: completá entrada y salida o vaciá ambos campos.` }); // avisa el bloque incompleto
          return false; // corta porque hay error
        }
        if (r.out <= r.in) { // valida que la salida sea posterior a la entrada
          setAviso({ type: 'error', message: `En ${DIAS.find((w) => w.day === day)?.label} la salida debe ser posterior a la entrada.` }); // avisa el error
          return false; // corta porque hay error
        }
        horarios.push({ diaSemana: day, horaEntrada: r.in, horaSalida: r.out }); // agrega el rango válido
      }
    }
    setGuardando(true); // muestra el estado de guardando
    const ok = await onGuardarHorarios(profesionalHorario, horarios); // guarda los horarios en el backend
    setGuardando(false);
    setAviso(ok ? { type: 'success', message: 'Horario semanal guardado.' } : { type: 'error', message: 'No se pudieron guardar los horarios semanales. Revisá que estés conectado y con el servidor activo.' }); // avisa el resultado
    return ok; // devuelve si salió bien
  };

  const editar = async (body) => { // guarda los bloqueos de la fecha
    const ok = await onGuardarBloqueos(profesionalHorario, fechaHorario, body); // manda los bloqueos al backend
    setAviso(ok ? { type: 'success', message: 'Bloqueos guardados.' } : { type: 'error', message: 'No se pudieron guardar los cambios. Revisá que estés conectado y con el servidor activo.' }); // avisa el resultado
    return ok; // devuelve si salió bien
  };
  const toggleDia = async () => { await editar(diaTomado ? { slots: [] } : { diaCompleto: true }); }; // bloquea o desbloquea todo el día
  const toggleSlot = async (slot) => { // bloquea o libera un horario suelto
    const tiene = bloqueos.includes(slot); // mira si ya está bloqueado
    await editar({ slots: tiene ? bloqueos.filter((s) => s !== slot) : [...bloqueos, slot] }); // quita o agrega el horario a la lista
  };

  return ( // devuelve el panel
    <article className="simple-card admin-panel">{/* tarjeta contenedora */}
      <h2>Horarios</h2>{/* BUSCAR TEXTO: título · titulo */}
      <p className="admin-note">Definí el horario semanal de cada profesional y bloqueá días puntuales cuando lo necesites.</p>{/* BUSCAR TEXTO: explicación del panel · explicacion del panel · Defini el horario semanal de cada profesional y bloquea dias puntuales cuando lo necesites. */}
      <div className="admin-schedule-toolbar">{/* barra de selección */}
        <div className="admin-select-group">{/* selector de profesional */}
          <label>Profesional</label>{/* BUSCAR TEXTO: etiqueta */}
          <select value={profesionalHorario} onChange={(e) => setProfesionalHorario(e.target.value)}>{/* elige profesional */}
            {profesionales.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}{/* opción por profesional */}
          </select>
        </div>
      </div>
      {aviso ? <div className={`simple-feedback ${aviso.type} admin-feedback`}>{aviso.message}</div> : null}{/* mensaje de feedback si hay */}

      <h3 className="admin-subtitle">Horario semanal</h3>{/* BUSCAR TEXTO: título de la sección · titulo de la seccion */}
      <p className="admin-note">Cada día puede tener hasta dos bloques (mañana y tarde) de 30 minutos en adelante. Desactivá el día si el profesional no trabaja.</p>{/* BUSCAR TEXTO: ayuda de la sección · ayuda de la seccion · Cada dia puede tener hasta dos bloques (manana y tarde) de 30 minutos en adelante. Desactiva el dia si el profesional no trabaja. */}
      <div className="weekly-horarios">{/* grilla semanal */}
        {DIAS.map(({ day, label }) => { // recorre los días laborables
          const d = formularioSemanal[day]; // datos del día
          return ( // devuelve la tarjeta del día
            <div key={day} className={`weekly-day ${d?.off ? 'weekly-day-off' : ''}`}>{/* tarjeta del día */}
              <div className="weekly-day-head">{/* encabezado del día */}
                <label className="weekly-toggle">{/* etiqueta del interruptor */}
                  <input type="checkbox" checked={!d?.off} onChange={() => toggleOff(day)} />{/* prende o apaga el día */}
                  {label}{/* nombre del día */}
                </label>
              </div>
              <div className="weekly-ranges">{/* rangos del día */}
                {(d?.ranges ?? []).map((r, i) => ( // recorre los rangos
                  <div key={i} className="weekly-range">{/* fila del rango */}
                    <input type="time" disabled={d?.off} value={r.in} onChange={(e) => actualizarRango(day, i, 'in', e.target.value)} />{/* hora de entrada */}
                    <span>a</span>{/* separador entre horas */}
                    <input type="time" disabled={d?.off} value={r.out} onChange={(e) => actualizarRango(day, i, 'out', e.target.value)} />{/* hora de salida */}
                  </div>
                ))}
              </div>
              {d?.off ? <span className="weekly-off-badge">Descanso</span> : null}{/* BUSCAR TEXTO: marca el día de descanso · marca el dia de descanso */}
            </div>
          );
        })}
      </div>
      <div className="admin-form-actions">{/* botones de acciones */}
        <button type="button" className="simple-submit" disabled={guardando} onClick={guardarSemanal}>{guardando ? 'Guardando...' : 'Guardar horario semanal'}</button>{/* guarda el horario semanal */}
        {!guardando && <button type="button" className="simple-submit secondary" onClick={() => { setFormularioSemanal(armarFormularioSemanal(profesionalHorario, horarioLaboral)); setAviso(null); }}>Descartar cambios</button>}{/* BUSCAR BOTON: vuelve a los datos guardados · boton descartar cambios */}
      </div>

      <h3 className="admin-subtitle">Bloqueos puntuales</h3>{/* BUSCAR TEXTO: título de la sección · titulo de la seccion */}
      <p className="admin-note">Elegí un día y bloqueá horarios sueltos o tomate el día completo. Los bloqueos se guardan y no se pueden reservar.</p>{/* BUSCAR TEXTO: ayuda de la sección · ayuda de la seccion · Elegi un dia y bloquea horarios sueltos o tomate el dia completo. Los bloqueos se guardan y no se pueden reservar. */}
      <div className="admin-schedule-toolbar">{/* barra de selección */}
        <div className="admin-select-group">{/* selector de fecha */}
          <label>Día</label>{/* BUSCAR TEXTO: etiqueta · Dia */}
          <input type="date" min={minIso} max={maxIso} value={fechaHorario} onChange={(e) => e.target.value && setFechaHorario(e.target.value)} />{/* elige día entre hoy y 30 días */}
        </div>
      </div>
      {cerrado ? ( // si es domingo o lunes
        <p className="admin-note">{/* BUSCAR TEXTO: Este día es domingo o lunes, la barbería está cerrada. Elegí un día de martes a sábado. · Este dia es domingo o lunes, la barberia esta cerrada. Elegi un dia de martes a sabado. */}Este día es domingo o lunes, la barbería está cerrada. Elegí un día de martes a sábado.</p>
      ) : ( // si hay atención ese día
        <> {/* fragmento con los bloqueos */}
          {diaTomado ? ( // si todo el día está bloqueado
            <div className="admin-day-off">{/* aviso de día tomado */}
              <p>Día tomado: todos los horarios están bloqueados.</p>{/* BUSCAR TEXTO: texto del aviso · Dia tomado: todos los horarios estan bloqueados. */}
              <button type="button" className="simple-submit" onClick={toggleDia}>Desbloquear todo el día</button>{/* BUSCAR BOTON: libera todo el día · libera todo el dia · Desbloquear todo el dia · boton desbloquear todo el dia */}
            </div>
          ) : ( // si no está tomado
            <button type="button" className="simple-submit" onClick={toggleDia}>{/* BUSCAR BOTON: Bloquear todo el día · Bloquear todo el dia · boton bloquear todo el dia */}Bloquear todo el día</button>
          )}{/* cierra el condicional */}
          <p className="admin-note">Tocá un horario para bloquearlo o liberarlo puntualmente.</p>{/* BUSCAR TEXTO: ayuda para horarios sueltos · Toca un horario para bloquearlo o liberarlo puntualmente. */}
          <div className="chip-grid admin-hours-grid">{/* grilla de horarios */}
            {horariosDelDia.map((slot) => { // recorre los horarios del día
              const blocked = bloqueos.includes(slot); // mira si ese horario está bloqueado
              return <button key={slot} type="button" className={`simple-chip ${blocked ? 'occupied' : 'selected'}`} onClick={() => toggleSlot(slot)}>{slot}<small>{blocked ? 'Bloqueado' : 'Libre'}</small></button>; // botón que bloquea o libera el horario
            })}
          </div>
        </>
      )}
    </article>
  );
}
export default Horarios; // exporta el componente para usarlo en Admin
