// Agenda del admin: turnos agrupados por fecha, sin cancelados.
import { useMemo, useState } from 'react';
import FiltrosTurnos from './FiltrosTurnos';
import { fechaAIso } from '../../utilidades/funciones';

// Orden: Confirmado (0), intermedios (1), Expirado (2).
const pesoEstado = (estado) => (estado === 'Confirmado' ? 0 : estado === 'Expirado' ? 2 : 1);

function Agenda({ turnos, profesionales, etiquetasEstado, clasesEstado }) {
  // Filtros compartidos con Turnos; en Agenda se ocultan cancelados vía incluirCancelado={false}
  const [filtroProfesional, setFiltroProfesional] = useState('todos');
  const [filtroEstado, setFiltroEstado] = useState('todos');
  // Por defecto muestra la agenda del día actual
  const [filtroFecha, setFiltroFecha] = useState(() => fechaAIso(new Date()));
  // Mapa para resolver nombre del profesional sin hacer find por cada turno
  const profesionalesPorId = useMemo(() => new Map(profesionales.map((b) => [String(b.id), b])), [profesionales]);
  // Agrupa por fecha: días con pendientes primero, expirados al final.
  const gruposAgenda = useMemo(() => {
    // Los cancelados nunca entran en la agenda.
    const filtrados = (Array.isArray(turnos) ? turnos : []).filter((b) =>
      b.estado !== 'Cancelado' &&
      (filtroProfesional === 'todos' || String(b.idProfesional) === String(filtroProfesional)) &&
      (filtroEstado === 'todos' || b.estado === filtroEstado) &&
      (!filtroFecha || b.fecha === filtroFecha)
    );
    // Agrupa por fecha
    const grupos = new Map();
    filtrados.forEach((b) => { const e = grupos.get(b.fecha) ?? []; e.push(b); grupos.set(b.fecha, e); });
    const lista = [...grupos.entries()];
    // Dentro del día: peso de estado y luego hora.
    lista.forEach(([, turnosDia]) => turnosDia.sort((l, r) => pesoEstado(l.estado) - pesoEstado(r.estado) || String(l.hora).localeCompare(String(r.hora))));
    // Días con pendientes: fecha ascendente; sin pendientes: descendente.
    lista.sort(([fechaA, turnosA], [fechaB, turnosB]) => {
      const pesoA = Math.min(...turnosA.map((t) => pesoEstado(t.estado)));
      const pesoB = Math.min(...turnosB.map((t) => pesoEstado(t.estado)));
      if (pesoA !== pesoB) return pesoA - pesoB;
      return pesoA === 0 ? fechaA.localeCompare(fechaB) : fechaB.localeCompare(fechaA);
    });
    return lista;
  }, [turnos, filtroProfesional, filtroEstado, filtroFecha]);
  return (
    <article className="simple-card admin-panel">
      <h2>Agenda</h2>
      <p className="admin-note">Filtrá por profesional, estado o fecha. Primero los turnos pendientes y al final los expirados.</p>
      {/* Sin cancelados en esta vista. */}
      <FiltrosTurnos profesionales={profesionales} etiquetasEstado={etiquetasEstado} incluirCancelado={false} filtroProfesional={filtroProfesional} setFiltroProfesional={setFiltroProfesional} filtroEstado={filtroEstado} setFiltroEstado={setFiltroEstado} filtroFecha={filtroFecha} setFiltroFecha={setFiltroFecha} />
      <div className="admin-agenda-list">
        {/* Grupos ya ordenados por prioridad. */}
        {gruposAgenda.map(([fecha, turnosDia]) => (
          <section key={fecha} className="admin-agenda-day">
            <h3>{fecha}</h3>
            <div className="admin-list">
              {turnosDia.map((b) => {
                // Nombre desde el mapa (fallback si el turno no lo trae).
                const p = profesionalesPorId.get(String(b.idProfesional));
                return (
                  <div key={b.id} className="admin-row admin-booking-row">
                    <div>
                      <strong>{p?.name ?? `Profesional #${b.idProfesional}`}</strong>
                      {/* Cliente, servicio y hora. */}
                      <span>{b.nombreCliente} · {b.nombreServicio} · {b.hora}</span>
                      {/* Estado con etiqueta/clase de props. */}
                      <span className={`booking-status ${clasesEstado[b.estado] ?? 'status-cancelled'}`}>{etiquetasEstado[b.estado] ?? b.estado}</span>
                    </div>
                    <div className="admin-row-actions">
                      {/* Precio en ARS. */}
                      <span className="admin-booking-price">${Number(b.precioServicio ?? 0).toLocaleString('es-AR')}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        {/* Sin resultados con esos filtros. */}
        {gruposAgenda.length === 0 ? <p className="admin-empty">No hay turnos para mostrar con esos filtros.</p> : null}
      </div>
    </article>
  );
}
export default Agenda;
