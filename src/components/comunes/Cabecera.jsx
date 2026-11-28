// Cabecera compartida: logo + nombre + subtítulo.
import logoTijera from '../../assets/logo-tijera.svg'
// Recibe un prop opcional subtitle; si no se pasa, usa "Qué cortecito".
function Cabecera({ subtitle = 'Qué cortecito' }) {
  return (
    <header className="brand-bar">
      {/* href="/" pero preventDefault: la SPA maneja la navegación. */}
      <a className="brand-lockup" href="/" onClick={(e) => e.preventDefault()}>
        {/* Decorativo: el texto de al lado describe la marca. */}
        <span className="brand-mark" aria-hidden="true">
          {/* alt="" vacío: también es decorativo (la marca está en texto). */}
          <img src={logoTijera} alt="" width="26" height="26" />
        </span>
        {/* Nombre visible: "Barberia" + subtítulo contextual de la pantalla. */}
        <span className="brand-text"><strong>Barberia</strong><small>{subtitle}</small></span>
      </a>
    </header>
  )
}
export default Cabecera
