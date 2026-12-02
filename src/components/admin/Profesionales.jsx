function Profesionales({ todosProfesionales, profesionales, formularioProfesional, onCambioFormularioProfesional, onGuardarProfesional, onBorrarProfesional, onEmpezarEdicionProfesional, onCancelarEdicionProfesional, onCambiarActivoProfesional }) {  // panel de profesionales: recibe listas, formulario y handlers
  const fuente = Array.isArray(todosProfesionales) && todosProfesionales.length > 0 ? todosProfesionales : profesionales; // elige la lista completa o la de respaldo
  const activos = fuente.filter((b) => b.activo !== false);  // separa los profesionales activos
  const desactivados = fuente.filter((b) => b.activo === false);  // separa los desactivados
  return (  // devuelve el panel
    <article className="simple-card admin-panel"> {/* tarjeta contenedora */}
      <h2>Profesionales</h2> {/* BUSCAR TEXTO: título · titulo */}
      <p className="admin-note">Agregá, editá o eliminá a los profesionales que atienden la barbería. Si eliminás uno, deja de recibir reservas nuevas.</p> {/* BUSCAR TEXTO: explicación del panel · explicacion del panel · Agrega, edita o elimina a los profesionales que atienden la barberia. Si eliminas uno, deja de recibir reservas nuevas. */}
      <form className="admin-form" onSubmit={onGuardarProfesional}> {/* al enviar, guarda el profesional */}
        <input type="text" placeholder="Nombre del profesional" maxLength={100} value={formularioProfesional.name} onChange={(e) => onCambioFormularioProfesional((p) => ({ ...p, name: e.target.value }))} /> {/* BUSCAR TEXTO: campo Nombre del profesional */}
        <input type="email" placeholder="Email (obligatorio)" maxLength={150} required value={formularioProfesional.email} onChange={(e) => onCambioFormularioProfesional((p) => ({ ...p, email: e.target.value }))} />{/* BUSCAR TEXTO: campo Email (obligatorio) */}
        <input  // teléfono: se cargan sólo números
          type="tel"  // tipo teléfono
          inputMode="numeric"  // teclado numérico
          pattern="[0-9]*"  // acepta sólo dígitos
          maxLength={20}  // hasta 20 caracteres
          placeholder="Teléfono (solo números)"  // texto guía
          value={formularioProfesional.telefono}  // valor del formulario
          onChange={(e) => onCambioFormularioProfesional((p) => ({ ...p, telefono: e.target.value.replace(/\D/g, '') }))}  // saca lo que no sea número
        />
        <div className="admin-actions-row"> {/* fila de botones */}
          <button className="simple-submit" type="submit">{formularioProfesional.id ? 'Guardar cambios' : 'Agregar profesional'}</button>{/* guarda o agrega según corresponda */}
          {formularioProfesional.id ? <button className="auth-submit secondary" type="button" onClick={onCancelarEdicionProfesional}>Cancelar</button> : null}{/* BUSCAR BOTON: cancelar sólo al editar · cancelar solo al editar · boton cancelar */}
        </div>
      </form>
      <div className="admin-list"> {/* lista de profesionales activos */}
        {activos.map((b) => (  // recorre los activos
          <div key={b.id} className="admin-row"> {/* fila por profesional */}
            <div> {/* datos del profesional */}
              <strong>{b.name}</strong> {/* nombre */}
              <span>ID: {b.id}</span> {/* identificador */}
              {b.email ? <span> · {b.email}</span> : null}{/* mail si existe */}
              {b.telefono ? <span> · {b.telefono}</span> : null}{/* teléfono si existe */}
            </div>
            <div className="admin-row-actions"> {/* botones de la fila */}
              <button type="button" className="auth-submit tertiary" onClick={() => onEmpezarEdicionProfesional(b)}>Editar</button> {/* BUSCAR BOTON: carga el profesional en el formulario · boton editar */}
              <button type="button" className="booking-cancel" onClick={() => onBorrarProfesional(b.id)}>Eliminar</button> {/* BUSCAR BOTON: pide borrar el profesional · boton eliminar */}
            </div>
          </div>
        ))}
        {activos.length === 0 ? <p className="admin-empty">No hay profesionales activos. Agregá uno arriba.</p> : null}{/* BUSCAR TEXTO: aviso si no hay activos · No hay profesionales activos. Agrega uno arriba. */}
      </div>
      {desactivados.length > 0 ? (  // muestra el bloque sólo si hay desactivados
        <details className="admin-inactive-block"> {/* bloque plegable de inactivos */}
          <summary>Profesionales desactivados ({desactivados.length})</summary> {/* título del bloque */}
          <div className="admin-list"> {/* lista de desactivados */}
            {desactivados.map((b) => (  // recorre los desactivados
              <div key={b.id} className="admin-row admin-row-inactivo"> {/* fila del inactivo */}
                <div> {/* datos del profesional */}
                  <strong>{b.name}</strong> {/* nombre */}
                  <span>ID: {b.id} · Inactivo</span> {/* identificador y estado */}
                  {b.email ? <span> · {b.email}</span> : null}{/* mail si existe */}
                  {b.telefono ? <span> · {b.telefono}</span> : null}{/* teléfono si existe */}
                </div>
                <div className="admin-row-actions"> {/* botones de la fila */}
                  <button type="button" className="auth-submit tertiary" onClick={() => onCambiarActivoProfesional(b.id, false)}>Reactivar</button> {/* BUSCAR BOTON: pide reactivar al profesional · boton reactivar */}
                  <button type="button" className="auth-submit tertiary" onClick={() => onEmpezarEdicionProfesional(b)}>Editar</button> {/* BUSCAR BOTON: carga el profesional en el formulario · boton editar */}
                </div>
              </div>
            ))}
          </div>
        </details>
      ) : null}{/* cierra el bloque de inactivos */}
    </article>
  );
}
export default Profesionales;  // exporta el componente para usarlo en Admin




