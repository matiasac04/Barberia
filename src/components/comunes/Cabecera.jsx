import logoTijera from '../../assets/logo-tijera.svg' // Importa el logo de la tijera
function Cabecera({ subtitle = 'Qué cortecito' }) { // Arma la cabecera con un subtítulo opcional
  return ( // Devuelve el encabezado
    // Arranca la barra superior
    <header className="brand-bar">
      {/* El logo lleva al inicio */}
      <a className="brand-lockup" href="/" onClick={(e) => e.preventDefault()}>
        {/* Marco decorativo del logo */}
        <span className="brand-mark" aria-hidden="true">
          {/* Imagen del logo */}
          <img src={logoTijera} alt="" width="26" height="26" />
        </span> {/* Cierra el marco */}
        {/* Nombre y subtítulo */}
        <span className="brand-text"><strong>Barberia</strong><small>{subtitle}</small></span>
      </a> {/* Cierra el enlace */}
    </header> // Cierra la barra
  ) // Cierra el return
} // Cierra el componente
export default Cabecera // Exporta el componente
