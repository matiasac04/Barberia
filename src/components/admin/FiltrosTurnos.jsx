// Filtros compartidos por Turnos y Agenda; Agenda oculta los cancelados.

function FiltrosTurnos({ profesionales, etiquetasEstado, filtroProfesional, setFiltroProfesional, filtroEstado, setFiltroEstado, filtroFecha, setFiltroFecha, incluirCancelado = true }) {
  // Sin 'Cancelado' cuando incluirCancelado es false.
  const estados = Object.entries(etiquetasEstado).filter(([value]) => incluirCancelado || value !== 'Cancelado');
  // Estado inicial = sin filtros (todas las fechas). Así "Limpiar" vuelve al
  // punto de partida y queda deshabilitado; antes compareaba con hoy y seguía
  // habilitado para siempre después de limpiar.
  const hayFiltros = filtroProfesional !== 'todos' || filtroEstado !== 'todos' || Boolean(filtroFecha);
  // Fecha '' = sin filtro de fecha en los paneles.
  const limpiar = () => { setFiltroProfesional('todos'); setFiltroEstado('todos'); setFiltroFecha(''); };
  return (
    <div className="admin-schedule-toolbar">
      {/* Profesional por id. */}
      <div className="admin-select-group">
        <label>Profesional</label>
        <select value={filtroProfesional} onChange={(e) => setFiltroProfesional(e.target.value)}>
          <option value="todos">Todos los profesionales</option>
          {profesionales.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      {/* Etiquetas desde Admin.jsx. */}
      <div className="admin-select-group">
        <label>Estado</label>
        <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
          <option value="todos">Todos los estados</option>
          {estados.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {/* Fecha ISO exacta. */}
      <div className="admin-select-group">
        <label>Fecha</label>
        <input type="date" value={filtroFecha} onChange={(e) => setFiltroFecha(e.target.value)} />
      </div>
      {/* Limpiar: deshabilitado en el estado inicial. */}
      <div className="admin-select-group">
        <button type="button" className="auth-submit secondary" onClick={limpiar} disabled={!hayFiltros}>Limpiar filtros</button>
      </div>
    </div>
  );
}
export default FiltrosTurnos;
