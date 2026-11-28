// Profesionales: alta/edición y baja lógica (activo = 0, sin borrar turnos).
function Profesionales({ todosProfesionales, profesionales, formularioProfesional, onCambioFormularioProfesional, onGuardarProfesional, onBorrarProfesional, onEmpezarEdicionProfesional, onCancelarEdicionProfesional, onCambiarActivoProfesional }) {
  // ── Separar activos de desactivados ────────────────
  // Fallback a activos si no viene la lista completa.
  const fuente = Array.isArray(todosProfesionales) && todosProfesionales.length > 0 ? todosProfesionales : profesionales;
  // Activos: reciben reservas nuevas.
  const activos = fuente.filter((b) => b.activo !== false);
  // Desactivados: conservan historial, van plegados.
  const desactivados = fuente.filter((b) => b.activo === false);
  return (
    <article className="simple-card admin-panel">
      <h2>Profesionales</h2>
      <p className="admin-note">Agregá, editá o eliminá a los profesionales que atienden la barbería. Si eliminás uno, deja de recibir reservas nuevas.</p>
      {/* Con id = edición; sin id = alta. */}
      <form className="admin-form" onSubmit={onGuardarProfesional}>
        <input type="text" placeholder="Nombre del profesional" maxLength={100} value={formularioProfesional.name} onChange={(e) => onCambioFormularioProfesional((p) => ({ ...p, name: e.target.value }))} />
        <input type="email" placeholder="Email" maxLength={150} value={formularioProfesional.email} onChange={(e) => onCambioFormularioProfesional((p) => ({ ...p, email: e.target.value }))} />
        <input
          type="tel"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={20}
          placeholder="Teléfono (solo números)"
          value={formularioProfesional.telefono}
          onChange={(e) => onCambioFormularioProfesional((p) => ({ ...p, telefono: e.target.value.replace(/\D/g, '') }))}
        />
        <div className="admin-actions-row">
          {/* Texto según modo. */}
          <button className="simple-submit" type="submit">{formularioProfesional.id ? 'Guardar cambios' : 'Agregar profesional'}</button>
          {/* Cancelar: solo en edición. */}
          {formularioProfesional.id ? <button className="auth-submit secondary" type="button" onClick={onCancelarEdicionProfesional}>Cancelar</button> : null}
        </div>
      </form>
      {/* Lista de profesionales activos */}
      <div className="admin-list">
        {activos.map((b) => (
          <div key={b.id} className="admin-row">
            <div>
              <strong>{b.name}</strong>
              <span>ID: {b.id}</span>
              {b.email ? <span> · {b.email}</span> : null}
              {b.telefono ? <span> · {b.telefono}</span> : null}
            </div>
            <div className="admin-row-actions">
              {/* Carga el form para editar. */}
              <button type="button" className="auth-submit tertiary" onClick={() => onEmpezarEdicionProfesional(b)}>Editar</button>
              {/* Baja lógica: activo = 0. */}
              <button type="button" className="booking-cancel" onClick={() => onBorrarProfesional(b.id)}>Eliminar</button>
            </div>
          </div>
        ))}
        {activos.length === 0 ? <p className="admin-empty">No hay profesionales activos. Agregá uno arriba.</p> : null}
      </div>
      {/* Desactivados: reactivar o editar. */}
      {desactivados.length > 0 ? (
        <details className="admin-inactive-block">
          <summary>Profesionales desactivados ({desactivados.length})</summary>
          <div className="admin-list">
            {desactivados.map((b) => (
              <div key={b.id} className="admin-row admin-row-inactivo">
                <div>
                  <strong>{b.name}</strong>
                  <span>ID: {b.id} · Inactivo</span>
                  {b.email ? <span> · {b.email}</span> : null}
                  {b.telefono ? <span> · {b.telefono}</span> : null}
                </div>
                <div className="admin-row-actions">
                  {/* Convención: pasar false guarda activo = true. */}
                  <button type="button" className="auth-submit tertiary" onClick={() => onCambiarActivoProfesional(b.id, false)}>Reactivar</button>
                  {/* Editar también en inactivos. */}
                  <button type="button" className="auth-submit tertiary" onClick={() => onEmpezarEdicionProfesional(b)}>Editar</button>
                </div>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </article>
  );
}
export default Profesionales;