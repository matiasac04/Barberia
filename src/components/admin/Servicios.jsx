function Servicios({ onCancelarEdicionServicio, onBorrarServicio, onCambioFormularioServicio, onGuardarServicio, onEmpezarEdicionServicio, formularioServicio, servicios }) { // panel de servicios: recibe el formulario, la lista y los handlers
  return ( // devuelve el panel
    <article className="simple-card admin-panel">{/* tarjeta contenedora */}
      <h2>Servicios</h2>{/* título */}
      <p className="admin-note">Mantené el catálogo actualizado; los precios se muestran en pesos (ARS).</p>{/* explicación del panel */}
      <form className="admin-form admin-service-form" onSubmit={onGuardarServicio}>{/* al enviar, guarda el servicio */}
        <input type="text" placeholder="Nombre del servicio" value={formularioServicio.name} onChange={(e) => onCambioFormularioServicio((p) => ({ ...p, name: e.target.value }))} />{/* nombre: actualiza el formulario */}
        <div className="admin-inline-grid">{/* precio y duración en la misma fila */}
          <input type="number" min="1" max="99999999.99" step="0.01" placeholder="Precio ($)" value={formularioServicio.price} onChange={(e) => onCambioFormularioServicio((p) => ({ ...p, price: e.target.value }))} />{/* precio en pesos */}
          <input type="number" min="1" max="480" step="1" placeholder="Duración (min)" value={formularioServicio.duracion} onChange={(e) => onCambioFormularioServicio((p) => ({ ...p, duracion: e.target.value }))} />{/* duración en minutos */}
        </div>{/* cierra la fila */}
        <div className="admin-actions-row">{/* fila de botones */}
          <button className="simple-submit" type="submit">{formularioServicio.id ? 'Guardar cambios' : 'Agregar servicio'}</button>{/* guarda o agrega según corresponda */}
          {formularioServicio.id ? <button className="auth-submit secondary" type="button" onClick={onCancelarEdicionServicio}>Cancelar</button> : null}{/* cancelar sólo al editar */}
        </div>{/* cierra la fila */}
      </form>{/* cierra el formulario */}
      <div className="admin-list">{/* catálogo de servicios */}
        {servicios.map((s) => ( // recorre cada servicio
          <div key={s.id} className="admin-row">{/* fila del servicio */}
            <div><strong>{s.name}</strong><span>${Number(s.price || 0).toLocaleString('es-AR')} · {s.durationMinutes ?? 0} min</span></div>{/* nombre, precio y duración */}
            <div className="admin-row-actions">{/* botones de la fila */}
              <button type="button" className="auth-submit tertiary" onClick={() => onEmpezarEdicionServicio(s)}>Editar</button>{/* carga el servicio en el formulario */}
              <button type="button" className="booking-cancel" onClick={() => onBorrarServicio(s)}>Eliminar</button>{/* borra el servicio */}
            </div>{/* cierra los botones */}
          </div>{/* cierra la fila */}
        ))}{/* cierra el recorrido */}
      </div>{/* cierra el catálogo */}
    </article>{/* cierra el panel */}
  ); // termina el return
} // cierra el componente
export default Servicios; // exporta el componente para usarlo en Admin
