// Mis turnos: pendientes, expirados, cancelar y reprogramar.
import { useState } from 'react';
import Calendario from './Calendario';
import PieDePagina from '../comunes/PieDePagina';
import Cabecera from '../comunes/Cabecera';
import { formatoCuentaRegresiva, horariosLibresDelDia, patronDelDia } from '../../utilidades/funciones';
const esDiaCerrado = (ds) => !patronDelDia(new Date(`${ds}T00:00:00`));
// Recibe turnos ya separados; el estado de reprogramación es local.
function MisTurnos({ calendarMax, calendarMin, sePuedeCancelar, currentUser, bloqueosPorFecha, turnosExpirados, horarioLaboral, onVolver, onCancelarTurno, onReprogramarTurno, turnosPendientes, turnosOcupados, horariosFijos }) {
  // ── Estado de reprogramación ──────────────────────
  // turnoAReprogramar / fechaReprogramar / horaReprogramar.
  const [turnoAReprogramar, setTurnoAReprogramar] = useState('');
  const [fechaReprogramar, setFechaReprogramar] = useState('');
  const [horaReprogramar, setHoraReprogramar] = useState('');
  // ── Render de la pantalla ─────────────────────────
  return (
    <main className="simple-page">
      <Cabecera subtitle="Mis turnos" />
      <section className="simple-card client-topbar">
        <div><h2>Mis turnos</h2><p>Revisá tus turnos pendientes y los ya expirados.{currentUser ? ` Cuenta: ${currentUser.email}.` : ''}</p></div>
        <button type="button" className="client-logout" onClick={onVolver}>Volver al turnero</button>
      </section>
      {/* Aviso de la regla de negocio: cancelar/reprogramar solo con >24h. */}
      <p className="bookings-note">Podés cancelar o reprogramar un turno pendiente siempre que falten más de 24 horas hasta la hora reservada.</p>
      <section className="simple-layout bookings-layout">
        {/* Panel de turnos pendientes (próximos). */}
        <article className="simple-card bookings-panel">
          <div className="simple-section-head"><h2>Turnos pendientes</h2><span>{turnosPendientes.length}</span></div>
          {turnosPendientes.length > 0 ? (
            <div className="recent-list bookings-list">
              {turnosPendientes.map((b) => {
                // reprogramando: ¿es este el turno que se está editando?
                const reprogramando = turnoAReprogramar === b.id;
                // horariosLibres solo se calculan si ya hay fecha elegida.
                const horariosLibres = fechaReprogramar ? horariosLibresDelDia(turnosOcupados, b.idProfesional, fechaReprogramar, horariosFijos, bloqueosPorFecha, horarioLaboral, b.duracion) : [];
                return (
                  <div key={b.id} className="booking-item">
                    <div><strong>{b.nombreCliente}</strong><span>{b.nombreProfesional} · {b.nombreServicio} · {b.etiquetaDia} {b.fechaDia} · {b.hora}</span></div>
                    {/* Cuenta regresiva hasta el turno. */}
                    <span className="booking-countdown">{formatoCuentaRegresiva(b)}</span>
                    <div className="booking-actions">
                      {/* >24 h habilita cancelar/reprogramar; si no, bloquea. */}
                      {sePuedeCancelar(b) ? (
                        <>
                          {/* Toggle: abre/cierra el panel con la fecha actual. */}
                          <button type="button" className={`booking-rebook ${reprogramando ? 'active' : ''}`} onClick={() => { if (reprogramando) { setTurnoAReprogramar(''); setFechaReprogramar(''); setHoraReprogramar(''); } else { setTurnoAReprogramar(b.id); setFechaReprogramar(b.fecha); setHoraReprogramar(''); } }}>{reprogramando ? 'Cancelar reprogramación' : 'Reprogramar'}</button>
                          {/* Cancelar: App.jsx confirma antes del PATCH. */}
                          <button type="button" className="booking-cancel" onClick={() => onCancelarTurno(b.id)}>Cancelar turno</button>
                        </>
                      ) : <span className="booking-lock" title="Faltan menos de 24 horas hasta el turno; no se puede cancelar ni reprogramar">Bloqueado · menos de 24 hs</span>}
                    </div>
                    {/* Panel visible solo para el turno en edición. */}
                    {reprogramando ? (
                      <div className="reschedule-panel">
                        <h4>Nueva fecha</h4>
                        {/* Cambiar de día limpia la hora: los libres cambian. */}
                        <Calendario selectedDate={fechaReprogramar} onSelectDate={(ds) => { setFechaReprogramar(ds); setHoraReprogramar(''); }} minDate={calendarMin} maxDate={calendarMax} totalSlots={horariosFijos.length} getFreeCount={(ds) => (esDiaCerrado(ds) ? null : horariosLibresDelDia(turnosOcupados, b.idProfesional, ds, horariosFijos, bloqueosPorFecha, horarioLaboral, b.duracion).length)} />
                        <h4>Nuevo horario</h4>
                        {horariosLibres.length > 0 ? (
                          <div className="reschedule-slots">
                            {/* Muestra solo los horarios libres (no los ocupados). */}
                            {horariosLibres.map((s) => <button key={s} type="button" className={`simple-chip ${horaReprogramar === s ? 'selected' : ''}`} onClick={() => setHoraReprogramar(s)}>{s}</button>)}
                          </div>
                        ) : <p className="slots-empty">No quedan horarios libres para este profesional ese día. Probá otra fecha.</p>}
                        {/* Confirmar: deshabilitado si no hay hora elegida o
                            si la fecha+hora son idénticas al turno actual (no
                            tendría sentido reprogramar al mismo slot). */}
                        <button className="simple-submit reschedule-save" type="button" disabled={!horaReprogramar || (fechaReprogramar === b.fecha && horaReprogramar === b.hora)} onClick={() => { onReprogramarTurno(b.id, fechaReprogramar, horaReprogramar); setTurnoAReprogramar(''); setFechaReprogramar(''); setHoraReprogramar(''); }}>Confirmar reprogramación</button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : <p className="bookings-empty">No tenés turnos pendientes. Reservá uno desde el turnero.</p>}
        </article>
        {/* Panel de turnos expirados: historial de turnos que ya pasaron.
            No tiene acciones (solo consulta). */}
        <article className="simple-card bookings-panel">
          <div className="simple-section-head"><h2>Turnos expirados</h2><span>{turnosExpirados.length}</span></div>
          {turnosExpirados.length > 0 ? (
            <div className="recent-list bookings-list">
              {turnosExpirados.map((b) => <div key={b.id}><strong>{b.nombreCliente}</strong><span>{b.nombreProfesional} · {b.nombreServicio} · {b.etiquetaDia} {b.fechaDia} · {b.hora}</span></div>)}
            </div>
          ) : <p className="bookings-empty">Los turnos que ya pasaron quedan guardados acá.</p>}
        </article>
      </section>
      <PieDePagina />
    </main>
  );
}
export default MisTurnos;