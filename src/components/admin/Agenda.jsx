import { useMemo, useState } from 'react'; // trae hooks para el estado y los cálculos memorizados
import FiltrosTurnos from './FiltrosTurnos'; // importa los filtros reutilizables

const pesoEstado = (estado) => (estado === 'Confirmado' ? 0 : estado === 'Expirado' ? 2 : 1); // peso para ordenar: confirmados, otros, expirados

function Agenda({ turnos, profesionales, etiquetasEstado, clasesEstado }) { // panel de agenda: recibe turnos, profesionales y etiquetas de estado
  const [filtroProfesional, setFiltroProfesional] = useState('todos'); // filtro por profesional, 'todos' por defecto
  const [filtroEstado, setFiltroEstado] = useState('todos'); // filtro por estado, 'todos' por defecto
  const [filtroFecha, setFiltroFecha] = useState(''); // filtro por fecha, vacío por defecto
  const profesionalesPorId = useMemo(() => new Map(profesionales.map((b) => [String(b.id), b])), [profesionales]); // mapa para buscar el profesional por id
  const gruposAgenda = useMemo(() => { // arma los turnos agrupados por fecha
    const filtrados = (Array.isArray(turnos) ? turnos : []).filter((b) => // filtra los turnos
      b.estado !== 'Cancelado' && // saca los cancelados
      (filtroProfesional === 'todos' || String(b.idProfesional) === String(filtroProfesional)) && // coincide con el profesional elegido
      (filtroEstado === 'todos' || b.estado === filtroEstado) && // coincide con el estado elegido
      (!filtroFecha || b.fecha === filtroFecha) // coincide con la fecha elegida
    ); // cierra el filtrado
    const grupos = new Map(); // mapa de fecha a lista de turnos
    filtrados.forEach((b) => { const e = grupos.get(b.fecha) ?? []; e.push(b); grupos.set(b.fecha, e); }); // agrupa los turnos por fecha
    const lista = [...grupos.entries()]; // pasa el mapa a una lista de pares
    lista.forEach(([, turnosDia]) => turnosDia.sort((l, r) => pesoEstado(l.estado) - pesoEstado(r.estado) || String(l.hora).localeCompare(String(r.hora)))); // ordena cada día por estado y hora
    lista.sort(([fechaA, turnosA], [fechaB, turnosB]) => { // ordena los días entre sí
      const pesoA = Math.min(...turnosA.map((t) => pesoEstado(t.estado))); // mejor peso del día A
      const pesoB = Math.min(...turnosB.map((t) => pesoEstado(t.estado))); // mejor peso del día B
      if (pesoA !== pesoB) return pesoA - pesoB; // primero los días con turnos más urgentes
      return pesoA === 0 ? fechaA.localeCompare(fechaB) : fechaB.localeCompare(fechaA); // confirmados en orden ascendente, otros en descendente
    }); // cierra el orden de días
    return lista; // devuelve los días ordenados
  }, [turnos, filtroProfesional, filtroEstado, filtroFecha]); // se recalcula si cambian los turnos o los filtros
  return ( // devuelve el panel
    <article className="simple-card admin-panel">{/* tarjeta contenedora */}
      <h2>Agenda</h2>{/* título */}
      <p className="admin-note">Filtrá por profesional, estado o fecha. Primero los turnos pendientes y al final los expirados.</p>{/* explicación del panel */}
      <FiltrosTurnos profesionales={profesionales} etiquetasEstado={etiquetasEstado} incluirCancelado={false} filtroProfesional={filtroProfesional} setFiltroProfesional={setFiltroProfesional} filtroEstado={filtroEstado} setFiltroEstado={setFiltroEstado} filtroFecha={filtroFecha} setFiltroFecha={setFiltroFecha} />{/* filtros, sin incluir cancelados */}
      <div className="admin-agenda-list">{/* agenda agrupada por día */}
        {gruposAgenda.map(([fecha, turnosDia]) => ( // recorre cada día
          <section key={fecha} className="admin-agenda-day">{/* sección del día */}
            <h3>{fecha}</h3>{/* fecha del día */}
            <div className="admin-list">{/* turnos del día */}
              {turnosDia.map((b) => { // recorre los turnos del día
                const p = profesionalesPorId.get(String(b.idProfesional)); // busca el profesional por id
                return ( // devuelve la fila del turno
                  <div key={b.id} className="admin-row admin-booking-row">{/* fila del turno */}
                    <div>{/* datos del turno */}
                      <strong>{p?.name ?? `Profesional #${b.idProfesional}`}</strong>{/* nombre del profesional */}
                      <span>{b.nombreCliente} · {b.nombreServicio} · {b.hora}</span>{/* cliente, servicio y hora */}
                      <span className={`booking-status ${clasesEstado[b.estado] ?? 'status-cancelled'}`}>{etiquetasEstado[b.estado] ?? b.estado}</span>{/* estado con su clase y etiqueta */}
                    </div>{/* cierra los datos */}
                    <div className="admin-row-actions">{/* precio del servicio */}
                      <span className="admin-booking-price">${Number(b.precioServicio ?? 0).toLocaleString('es-AR')}</span>{/* precio en pesos argentinos */}
                    </div>{/* cierra el precio */}
                  </div>{/* cierra la fila */}
                ); // termina la fila
              })}{/* cierra el recorrido de turnos */}
            </div>{/* cierra la lista del día */}
          </section>{/* cierra la sección del día */}
        ))}{/* cierra el recorrido de días */}
        {gruposAgenda.length === 0 ? <p className="admin-empty">No hay turnos para mostrar con esos filtros.</p> : null}{/* aviso si no hay turnos */}
      </div>{/* cierra la agenda */}
    </article>{/* cierra el panel */}
  ); // termina el return
} // cierra el componente
export default Agenda; // exporta el componente para usarlo en Admin
