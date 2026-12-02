function Servicios({ onCancelarEdicionServicio, onBorrarServicio, onCambioFormularioServicio, onGuardarServicio, onEmpezarEdicionServicio, formularioServicio, servicios }) { // panel de servicios: recibe el formulario, la lista y los handlers
  return ( // devuelve el panel
    <article className="simple-card admin-panel">{/* tarjeta contenedora */}
      <h2>Servicios</h2>{/* BUSCAR TEXTO: título · titulo */}
      <p className="admin-note">Mantené el catálogo actualizado; los precios se muestran en pesos (ARS).</p>{/* BUSCAR TEXTO: explicación del panel · explicacion del panel · Mantene el catalogo actualizado; los precios se muestran en pesos (ARS). */}
      <form className="admin-form admin-service-form" onSubmit={onGuardarServicio}>{/* al enviar, guarda el servicio */}
        <input type="text" placeholder="Nombre del servicio" value={formularioServicio.name} onChange={(e) => onCambioFormularioServicio((p) => ({ ...p, name: e.target.value }))} />{/* BUSCAR TEXTO: campo Nombre del servicio */}
        <div className="admin-inline-grid">{/* precio y duración en la misma fila */}
          <input type="number" min="1" max="99999999.99" step="0.01" placeholder="Precio ($)" value={formularioServicio.price} onChange={(e) => onCambioFormularioServicio((p) => ({ ...p, price: e.target.value }))} />{/* BUSCAR TEXTO: campo Precio ($) */}
          <input type="number" min="1" max="480" step="1" placeholder="Duración (min)" value={formularioServicio.duracion} onChange={(e) => onCambioFormularioServicio((p) => ({ ...p, duracion: e.target.value }))} />{/* BUSCAR TEXTO: campo Duración (min) · campo Duracion (min) · Duracion (min) */}
        </div>
        <div className="admin-actions-row">{/* fila de botones */}
          <button className="simple-submit" type="submit">{formularioServicio.id ? 'Guardar cambios' : 'Agregar servicio'}</button>{/* guarda o agrega según corresponda */}
          {formularioServicio.id ? <button className="auth-submit secondary" type="button" onClick={onCancelarEdicionServicio}>Cancelar</button> : null}{/* BUSCAR BOTON: cancelar sólo al editar · cancelar solo al editar · boton cancelar */}
        </div>
      </form>
      <div className="admin-list">{/* catálogo de servicios */}
        {servicios.map((s) => ( // recorre cada servicio
          <div key={s.id} className="admin-row">{/* fila del servicio */}
            <div><strong>{s.name}</strong><span>${Number(s.price || 0).toLocaleString('es-AR')} · {s.durationMinutes ?? 0} min</span></div>{/* nombre, precio y duración */}
            <div className="admin-row-actions">{/* botones de la fila */}
              <button type="button" className="auth-submit tertiary" onClick={() => onEmpezarEdicionServicio(s)}>Editar</button>{/* BUSCAR BOTON: carga el servicio en el formulario · boton editar */}
              <button type="button" className="booking-cancel" onClick={() => onBorrarServicio(s)}>Eliminar</button>{/* BUSCAR BOTON: borra el servicio · boton eliminar */}
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}
export default Servicios; // exporta el componente para usarlo en Admin
