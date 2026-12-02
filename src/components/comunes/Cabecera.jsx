import logoTijera from '../../assets/logo-tijera.svg'
function Cabecera({ subtitle = 'Qué cortecito' }) { // BUSCAR TEXTO: subtítulo por defecto ("Qué cortecito") · subtitulo por defecto ("Que cortecito")
  return ( // Devuelve el encabezado
    // Arranca la barra superior
    <header className="brand-bar">
      {/* El logo lleva al inicio */}
      <a className="brand-lockup" href="/" onClick={(e) => e.preventDefault()}>
        {/* Marco decorativo del logo */}
        <span className="brand-mark" aria-hidden="true">
          {/* Imagen del logo */}
          <img src={logoTijera} alt="" width="26" height="26" />
        </span>
        {/* Nombre y subtítulo */}
        <span className="brand-text"><strong>{/* BUSCAR TEXTO: Barberia */}Barberia</strong><small>{subtitle}</small></span>
      </a>
    </header>
  )
}
export default Cabecera // Exporta el componente
