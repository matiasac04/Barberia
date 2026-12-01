
function FiltrosTurnos({ profesionales, etiquetasEstado, filtroProfesional, setFiltroProfesional, filtroEstado, setFiltroEstado, filtroFecha, setFiltroFecha, incluirCancelado = true }) { // filtros reutilizables: recibe los valores y sus setters
  const estados = Object.entries(etiquetasEstado).filter(([value]) => incluirCancelado || value !== 'Cancelado'); // estados disponibles, saca cancelados si se pide
  const hayFiltros = filtroProfesional !== 'todos' || filtroEstado !== 'todos' || Boolean(filtroFecha); // mira si hay algún filtro activo
  const limpiar = () => { setFiltroProfesional('todos'); setFiltroEstado('todos'); setFiltroFecha(''); }; // vuelve los filtros a su valor inicial
  return ( // devuelve la barra de filtros
    <div className="admin-schedule-toolbar">{/* barra de filtros */}
      <div className="admin-select-group">{/* filtro por profesional */}
        <label>Profesional</label>{/* etiqueta */}
        <select value={filtroProfesional} onChange={(e) => setFiltroProfesional(e.target.value)}>{/* elige profesional */}
          <option value="todos">Todos los profesionales</option>{/* opción sin filtro */}
          {profesionales.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}{/* opción por profesional */}
        </select>{/* cierra el selector */}
      </div>{/* cierra el filtro */}
      <div className="admin-select-group">{/* filtro por estado */}
        <label>Estado</label>{/* etiqueta */}
        <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>{/* elige estado */}
          <option value="todos">Todos los estados</option>{/* opción sin filtro */}
          {estados.map(([value, label]) => <option key={value} value={value}>{label}</option>)}{/* opción por estado */}
        </select>{/* cierra el selector */}
      </div>{/* cierra el filtro */}
      <div className="admin-select-group">{/* filtro por fecha */}
        <label>Fecha</label>{/* etiqueta */}
        <input type="date" value={filtroFecha} onChange={(e) => setFiltroFecha(e.target.value)} />{/* elige fecha */}
      </div>{/* cierra el filtro */}
      <div className="admin-select-group">{/* botón de limpieza */}
        <button type="button" className="auth-submit secondary" onClick={limpiar} disabled={!hayFiltros}>Limpiar filtros</button>{/* limpia los filtros, disabled si no hay ninguno */}
      </div>{/* cierra el botón */}
    </div>{/* cierra la barra */}
  ); // termina el return
} // cierra el componente
export default FiltrosTurnos; // exporta el componente para reutilizarlo
