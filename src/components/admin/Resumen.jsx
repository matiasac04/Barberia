// Resumen: tarjetas por estado; el conteo lo calcula Admin.jsx.
function Resumen({ opcionesEstado, conteoEstados }) {
  return (
    <article className="simple-card admin-panel">
      <h2>Resumen operativo</h2>
      <p className="admin-note">Desde este panel podés dar de alta profesionales y servicios, modificar turnos, cambiar su estado y revisar la agenda.</p>
      <div className="admin-status-grid">
        {/* Sin tarjeta de Expirado: no está en opcionesEstado. */}
        {opcionesEstado.map((s) => (
          <div key={s.value} className="admin-status-card">{/* Conteo ya calculado en Admin. */}<strong>{s.label}</strong><span>{conteoEstados[s.value] ?? 0} turnos</span></div>
        ))}
      </div>
    </article>
  );
}
export default Resumen;