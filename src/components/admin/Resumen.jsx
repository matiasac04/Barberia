function Resumen({ opcionesEstado, conteoEstados }) { // panel de resumen: recibe los estados y sus conteos
  return ( // devuelve el panel armado
    <article className="simple-card admin-panel">{/* tarjeta contenedora del resumen */}
      <h2>Resumen operativo</h2>{/* título del panel */}
      <p className="admin-note">Desde este panel podés dar de alta profesionales y servicios, modificar turnos, cambiar su estado y revisar la agenda.</p>{/* texto de ayuda */}
      <div className="admin-status-grid">{/* grilla de tarjetas por estado */}
        {opcionesEstado.map((s) => ( // recorre cada estado para mostrar su cantidad
          <div key={s.value} className="admin-status-card"><strong>{s.label}</strong><span>{conteoEstados[s.value] ?? 0} turnos</span></div>{/* tarjeta con etiqueta y total */}
        ))}{/* cierra el recorrido de estados */}
      </div>{/* cierra la grilla */}
    </article>{/* cierra el panel */}
  ); // termina el return
} // cierra el componente
export default Resumen; // exporta el componente para usarlo en Admin
