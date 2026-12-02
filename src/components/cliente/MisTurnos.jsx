import { useState } from 'react';
import Calendario from './Calendario';
import PieDePagina from '../comunes/PieDePagina';
import Cabecera from '../comunes/Cabecera';
import { formatoCuentaRegresiva, horariosLibresDelDia, horariosDeLaSemana, patronDelDia } from '../../utilidades/funciones';
const esDiaCerrado = (ds) => !patronDelDia(new Date(`${ds}T00:00:00`));
function MisTurnos({ calendarMax, calendarMin, sePuedeCancelar, currentUser, bloqueosPorFecha, turnosExpirados, horarioLaboral, onVolver, onCancelarTurno, onReprogramarTurno, turnosPendientes, turnosOcupados, horariosFijos }) {
  const [turnoAReprogramar, setTurnoAReprogramar] = useState('');
  const [fechaReprogramar, setFechaReprogramar] = useState('');
  const [horaReprogramar, setHoraReprogramar] = useState('');
  return (
    <main className="simple-page">
      <Cabecera subtitle="Mis turnos" />
      <section className="simple-card client-topbar">
        <div><h2>{/* BUSCAR TEXTO: Mis turnos */}Mis turnos</h2>{/* título */}<p>Revisá tus turnos pendientes y los ya expirados.{currentUser ? ` Cuenta: ${currentUser.email}.` : ''}</p></div>
        <button type="button" className="client-logout" onClick={onVolver}>{/* BUSCAR BOTON: Volver al turnero · boton volver al turnero */}Volver al turnero</button>
      </section>
      <p className="bookings-note">{/* BUSCAR TEXTO: Podés cancelar o reprogramar un turno pendiente siempre que falten más de 24 horas hasta la hora reservada. · Podes cancelar o reprogramar un turno pendiente siempre que falten mas de 24 horas hasta la hora reservada. */}Podés cancelar o reprogramar un turno pendiente siempre que falten más de 24 horas hasta la hora reservada.</p>
      <section className="simple-layout bookings-layout">
        <article className="simple-card bookings-panel">
          <div className="simple-section-head"><h2>{/* BUSCAR TEXTO: Turnos pendientes */}Turnos pendientes</h2>{/* título */}<span>{turnosPendientes.length}</span></div>
          {turnosPendientes.length > 0 ? (
            <div className="recent-list bookings-list">
              {turnosPendientes.map((b) => {
                const reprogramando = turnoAReprogramar === b.id;
                const horariosLibres = fechaReprogramar ? horariosLibresDelDia(turnosOcupados, b.idProfesional, fechaReprogramar, horariosFijos, bloqueosPorFecha, horarioLaboral, b.duracion) : [];
                return (
                  <div key={b.id} className="booking-item">
                    <div><strong>{b.nombreCliente}</strong><span>{b.nombreProfesional} · {b.nombreServicio} · {b.etiquetaDia} {b.fechaDia} · {b.hora}</span></div>
                    <span className="booking-countdown">{formatoCuentaRegresiva(b)}</span>
                    <div className="booking-actions">
                      {sePuedeCancelar(b) ? (
                        <>
                          <button type="button" className={`booking-rebook ${reprogramando ? 'active' : ''}`} onClick={() => { if (reprogramando) { setTurnoAReprogramar(''); setFechaReprogramar(''); setHoraReprogramar(''); } else { setTurnoAReprogramar(b.id); setFechaReprogramar(b.fecha); setHoraReprogramar(''); } }}>{reprogramando ? 'Cancelar reprogramación' : 'Reprogramar'}</button>
                          <button type="button" className="booking-cancel" onClick={() => onCancelarTurno(b.id)}>{/* BUSCAR BOTON: Cancelar turno · boton cancelar turno */}Cancelar turno</button>
                        </>
                      ) : <span className="booking-lock" title="Faltan menos de 24 horas hasta el turno; no se puede cancelar ni reprogramar">{/* BUSCAR TEXTO: Bloqueado · menos de 24 hs */}Bloqueado · menos de 24 hs</span>}
                    </div>
                    {reprogramando ? (
                      <div className="reschedule-panel">
                        <h4>Nueva fecha</h4>{/* BUSCAR TEXTO: título · titulo */}
                        <Calendario selectedDate={fechaReprogramar} onSelectDate={(ds) => { setFechaReprogramar(ds); setHoraReprogramar(''); }} minDate={calendarMin} maxDate={calendarMax} totalSlots={horariosFijos.length} getFreeCount={(ds) => (esDiaCerrado(ds) ? null : horariosLibresDelDia(turnosOcupados, b.idProfesional, ds, horariosFijos, bloqueosPorFecha, horarioLaboral, b.duracion).length)} getTotalSlots={(ds) => { const p = patronDelDia(new Date(`${ds}T00:00:00`)); return p ? horariosDeLaSemana(horarioLaboral, b.idProfesional, p, horariosFijos).length : 0; }} />
                        <h4>Nuevo horario</h4>{/* BUSCAR TEXTO: título · titulo */}
                        {horariosLibres.length > 0 ? (
                          <div className="reschedule-slots">
                            {horariosLibres.map((s) => <button key={s} type="button" className={`simple-chip ${horaReprogramar === s ? 'selected' : ''}`} onClick={() => setHoraReprogramar(s)}>{s}</button>)}
                          </div>
                        ) : <p className="slots-empty">{/* BUSCAR TEXTO: No quedan horarios libres para este profesional ese día. Probá otra fecha. · No quedan horarios libres para este profesional ese dia. Proba otra fecha. */}No quedan horarios libres para este profesional ese día. Probá otra fecha.</p>}
                        <button className="simple-submit reschedule-save" type="button" disabled={!horaReprogramar || (fechaReprogramar === b.fecha && horaReprogramar === b.hora)} onClick={() => { onReprogramarTurno(b.id, fechaReprogramar, horaReprogramar); setTurnoAReprogramar(''); setFechaReprogramar(''); setHoraReprogramar(''); }}>{/* BUSCAR BOTON: Confirmar reprogramación · Confirmar reprogramacion · boton confirmar reprogramacion */}Confirmar reprogramación</button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : <p className="bookings-empty">{/* BUSCAR TEXTO: No tenés turnos pendientes. Reservá uno desde el turnero. · No tenes turnos pendientes. Reserva uno desde el turnero. */}No tenés turnos pendientes. Reservá uno desde el turnero.</p>}
        </article>
        <article className="simple-card bookings-panel">
          <div className="simple-section-head"><h2>{/* BUSCAR TEXTO: Turnos expirados */}Turnos expirados</h2>{/* título */}<span>{turnosExpirados.length}</span></div>
          {turnosExpirados.length > 0 ? (
            <div className="recent-list bookings-list">
              {turnosExpirados.map((b) => <div key={b.id}><strong>{b.nombreCliente}</strong><span>{b.nombreProfesional} · {b.nombreServicio} · {b.etiquetaDia} {b.fechaDia} · {b.hora}</span></div>)}
            </div>
          ) : <p className="bookings-empty">{/* BUSCAR TEXTO: Los turnos que ya pasaron quedan guardados acá. · Los turnos que ya pasaron quedan guardados aca. */}Los turnos que ya pasaron quedan guardados acá.</p>}
        </article>
      </section>
      <PieDePagina />
    </main>
  );
}
export default MisTurnos;