import { useState } from 'react'; // Trae el estado local
import PieDePagina from '../comunes/PieDePagina'; // Pie de página
import BotonGoogle from './BotonGoogle'; // Botón de ingreso con Google
import logoTijera from '../../assets/logo-tijera.svg'; // Logo de la barbería
function IniciarSesion({ pantallaAcceso, avisoAcceso, iniciarSesion, crearCuenta, ingresarConGoogle, googleClientId, googleSinConfigurar, falloGoogle, pedirRecuperacion, cambiarClave, correoIngreso, claveIngreso, correoRecuperacion, claveNueva, onMostrarIngreso, onMostrarRegistro, onMostrarRecuperar, formularioRegistro, setCorreoIngreso, setClaveIngreso, setCorreoRecuperacion, setClaveNueva, setFormularioRegistro }) { // Recibe las props de login, registro y recuperación
  const esRegistro = pantallaAcceso === 'registro'; // True si estamos registrando
  const esRecuperar = pantallaAcceso === 'recuperar'; // True si pedimos recuperar la clave
  const esRestablecer = pantallaAcceso === 'restablecer'; // True si elegimos una clave nueva
  const titulo = esRegistro ? 'Creá tu cuenta' : esRecuperar ? 'Recuperá tu clave' : esRestablecer ? 'Elegí una nueva clave' : 'Iniciá sesión'; // Título según la pantalla
  const bajada = esRegistro // Texto para registro
    ? 'Completá tus datos para registrarte y después entrar al sistema de turnos.' // Explicación del registro
    : esRecuperar // Si es recuperación
      ? 'Te mandamos un link por mail para que puedas elegir una nueva contraseña.' // Explicación del mail
      : esRestablecer // Si es clave nueva
        ? 'El link es válido por 1 hora y una sola vez. Elegí una clave nueva para tu cuenta.' // Aclaración del link
        : 'Accedé con tu mail y contraseña para entrar al sistema de turnos.'; // Texto por defecto
  const [verClave, setVerClave] = useState(false); // Muestra u oculta la contraseña

  const aviso = ( // Arma el bloque del aviso
    // Caja con el estilo según el tipo de aviso
    <div className={`simple-feedback ${avisoAcceso.type}`} role="alert" aria-live="assertive">
      {/* Mensaje del aviso */}
      {avisoAcceso.message}
    </div> // Cierra la caja del aviso
  ); // Cierra el aviso
  return ( // Devuelve la pantalla completa
    // Contenedor principal
    <main className="simple-page auth-page">
      {/* Sección central */}
      <section className="simple-hero auth-shell">
        {/* Texto de presentación */}
        <div className="auth-copy">
          {/* Logo y nombre */}
          <a className="brand-lockup" href="/" onClick={(e) => e.preventDefault()}>
            {/* Marco del logo */}
            <span className="brand-mark" aria-hidden="true">
              {/* Imagen del logo */}
              <img src={logoTijera} alt="" width="30" height="30" />
            </span> {/* Cierra el marco */}
            {/* Nombre y eslogan */}
            <span className="brand-text"><strong>Barberia</strong><small>Qué cortecito</small></span>
          </a> {/* Cierra el enlace */}
          {/* Etiqueta */}
          <span className="simple-tag">Agendá online</span>
          {/* Título */}
          <h1>{titulo}</h1>
          {/* Bajada */}
          <p>{bajada}</p>
          {/* Lista de beneficios */}
          <ul className="auth-features">
            <li>Reservá tu turno online en menos de un minuto</li> {/* Reserva rápida */}
            <li>Elegí tu profesional y el servicio que quieras</li> {/* Elección libre */}
            <li>Cancelá con 24 h de anticipación sin costo</li> {/* Cancelación */}
          </ul> {/* Cierra la lista */}
        </div> {/* Cierra el texto */}
        {esRegistro ? (
          // Formulario para crear cuenta
          <form className="auth-card" onSubmit={crearCuenta}>
            {/* Encabezado del formulario */}
            <div className="auth-card-head"><div><h2>Crear cuenta</h2></div><p>Te pedimos los datos justos para dejar tu perfil listo.</p></div>
            {/* Aviso de error */}
            {aviso}
            {/* Campos del registro */}
            <div className="auth-fields register-fields">
              <input type="text" placeholder="Nombre" maxLength={100} value={formularioRegistro.nombre} onChange={(e) => setFormularioRegistro((p) => ({ ...p, nombre: e.target.value }))} /> {/* Nombre */}
              <input type="text" placeholder="Apellido" maxLength={100} value={formularioRegistro.apellido} onChange={(e) => setFormularioRegistro((p) => ({ ...p, apellido: e.target.value }))} /> {/* Apellido */}
              <input type="email" placeholder="Mail" maxLength={150} value={formularioRegistro.email} onChange={(e) => setFormularioRegistro((p) => ({ ...p, email: e.target.value }))} /> {/* Mail */}
              <input type="password" placeholder="Contraseña (mínimo 8 caracteres)" minLength={8} maxLength={72} value={formularioRegistro.password} onChange={(e) => setFormularioRegistro((p) => ({ ...p, password: e.target.value }))} /> {/* Contraseña */}
              {/* Celular: solo números */}
              <input
                type="tel"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={20}
                placeholder="WhatsApp (solo números)"
                value={formularioRegistro.telefono}
                onChange={(e) => setFormularioRegistro((p) => ({ ...p, telefono: e.target.value.replace(/\D/g, '') }))}
              />
            </div> {/* Cierra los campos */}
            <button className="auth-submit primary" type="submit">Crear cuenta</button> {/* Envía el registro */}
            <button className="auth-submit secondary" type="button" onClick={onMostrarIngreso}>Volver atrás</button> {/* Vuelve al login */}
          </form> {/* Cierra el formulario */}
        ) : esRecuperar ? (
          // Formulario para pedir la recuperación
          <form className="auth-card" onSubmit={pedirRecuperacion}>
            {/* Encabezado del formulario */}
            <div className="auth-card-head"><div><h2>¿Olvidaste tu contraseña?</h2></div><p>Escribí el mail de tu cuenta y te enviamos un link para elegir una nueva.</p></div>
            {/* Aviso de error */}
            {aviso}
            {/* Campos de recuperación */}
            <div className="auth-fields">
              <input type="email" placeholder="Mail" maxLength={150} value={correoRecuperacion} onChange={(e) => setCorreoRecuperacion(e.target.value)} /> {/* Mail de la cuenta */}
            </div> {/* Cierra los campos */}
            <button className="auth-submit primary" type="submit">Enviar link</button> {/* Pide el link */}
            <button className="auth-submit secondary" type="button" onClick={onMostrarIngreso}>Volver al login</button> {/* Vuelve al login */}
          </form> {/* Cierra el formulario */}
        ) : esRestablecer ? (
          // Formulario para elegir la nueva clave
          <form className="auth-card" onSubmit={cambiarClave}>
            {/* Encabezado del formulario */}
            <div className="auth-card-head"><div><h2>Nueva contraseña</h2></div><p>Elegí una clave de al menos 8 caracteres para tu cuenta.</p></div>
            {/* Aviso de error */}
            {aviso}
            {/* Campos de la nueva clave */}
            <div className="auth-fields">
              <input type={verClave ? 'text' : 'password'} placeholder="Nueva contraseña (mínimo 8 caracteres)" minLength={8} maxLength={72} value={claveNueva} onChange={(e) => setClaveNueva(e.target.value)} /> {/* Clave nueva */}
            </div> {/* Cierra los campos */}
            <label className="auth-toggle">
              {/* Muestra u oculta la clave */}
              <input type="checkbox" checked={verClave} onChange={(e) => setVerClave(e.target.checked)} />
              Mostrar contraseña
            </label> {/* Cierra el toggle */}
            <button className="auth-submit primary" type="submit">Guardar contraseña</button> {/* Guarda la clave */}
            <button className="auth-submit secondary" type="button" onClick={onMostrarIngreso}>Volver al login</button> {/* Vuelve al login */}
          </form> {/* Cierra el formulario */}
        ) : (
          // Formulario de ingreso
          <form className="auth-card" onSubmit={iniciarSesion}>
            {/* Encabezado del formulario */}
            <div className="auth-card-head"><div><h2>Entrá a tu cuenta</h2></div><p>Reservá y administrá tus turnos desde una sola pantalla.</p></div>
            {/* Aviso de error */}
            {aviso}
            {/* Campos de ingreso */}
            <div className="auth-fields">
              <input type="text" placeholder="Mail" maxLength={150} value={correoIngreso} onChange={(e) => setCorreoIngreso(e.target.value)} /> {/* Mail */}
              <input type={verClave ? 'text' : 'password'} placeholder="Contraseña" value={claveIngreso} onChange={(e) => setClaveIngreso(e.target.value)} /> {/* Contraseña */}
            </div> {/* Cierra los campos */}
            <label className="auth-toggle">
              {/* Muestra u oculta la clave */}
              <input type="checkbox" checked={verClave} onChange={(e) => setVerClave(e.target.checked)} />
              Mostrar contraseña
            </label> {/* Cierra el toggle */}
            <button className="auth-link" type="button" onClick={onMostrarRecuperar}>¿Olvidaste tu contraseña?</button> {/* Va a recuperar */}
            <button className="auth-submit primary" type="submit">Iniciar sesión</button> {/* Entra a la cuenta */}
            <button className="auth-submit secondary" type="button" onClick={onMostrarRegistro}>Registrarme</button> {/* Va a registrarse */}
            <span className="auth-divider">o</span> {/* Separador */}
            <BotonGoogle clientId={googleClientId} onCredential={ingresarConGoogle} onError={falloGoogle} onSinConfigurar={googleSinConfigurar} /> {/* Ingreso con Google */}
          </form> {/* Cierra el formulario */}
        )} {/* Cierra las pantallas */}
      </section> {/* Cierra la sección */}
      <PieDePagina /> {/* Pie de página */}
    </main> // Cierra el contenedor principal
  ); // Cierra el return
} // Cierra el componente
export default IniciarSesion; // Exporta el componente
