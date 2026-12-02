import { useState } from 'react'; // Trae el estado local
import PieDePagina from '../comunes/PieDePagina'; // Pie de página
import BotonGoogle from './BotonGoogle'; // Botón de ingreso con Google
import logoTijera from '../../assets/logo-tijera.svg'; // Logo de la barbería
function IniciarSesion({ pantallaAcceso, avisoAcceso, iniciarSesion, crearCuenta, ingresarConGoogle, googleClientId, googleSinConfigurar, falloGoogle, pedirRecuperacion, cambiarClave, correoIngreso, claveIngreso, correoRecuperacion, claveNueva, onMostrarIngreso, onMostrarRegistro, onMostrarRecuperar, formularioRegistro, setCorreoIngreso, setClaveIngreso, setCorreoRecuperacion, setClaveNueva, setFormularioRegistro }) { // Recibe las props de login, registro y recuperación
  const esRegistro = pantallaAcceso === 'registro'; // True si estamos registrando
  const esRecuperar = pantallaAcceso === 'recuperar'; // True si pedimos recuperar la clave
  const esRestablecer = pantallaAcceso === 'restablecer'; // True si elegimos una clave nueva
  const titulo = esRegistro ? 'Creá tu cuenta' : esRecuperar ? 'Recuperá tu clave' : esRestablecer ? 'Elegí una nueva clave' : 'Iniciá sesión'; // BUSCAR TEXTO: título según la pantalla · titulo segun la pantalla
  const bajada = esRegistro ? 'Completá tus datos para registrarte y después entrar al sistema de turnos.' : esRecuperar ? 'Te mandamos un link por mail para que puedas elegir una nueva contraseña.' : esRestablecer ? 'El link es válido por 1 hora y una sola vez. Elegí una clave nueva para tu cuenta.' : 'Accedé con tu mail y contraseña para entrar al sistema de turnos.'; // BUSCAR TEXTO: bajada según la pantalla · bajada segun la pantalla
  const [verClave, setVerClave] = useState(false); // Muestra u oculta la contraseña
  const tipoClave = verClave ? 'text' : 'password'; // tipo de input para la clave

  const aviso = ( // Arma el bloque del aviso
    // Caja con el estilo según el tipo de aviso
    <div className={`simple-feedback ${avisoAcceso.type}`} role="alert" aria-live="assertive">
      {/* Mensaje del aviso */}
      {avisoAcceso.message}
    </div>
  );
  const formulario = esRegistro ? (
      <form className="auth-card" onSubmit={crearCuenta}>
        {/* Encabezado del formulario */}
        <div className="auth-card-head"><div><h2>{/* BUSCAR TEXTO: Crear cuenta */}Crear cuenta</h2></div><p>{/* BUSCAR TEXTO: Te pedimos los datos justos para dejar tu perfil listo. */}Te pedimos los datos justos para dejar tu perfil listo.</p></div>
        {/* Aviso de error */}
        {aviso}
        {/* Campos del registro */}
        <div className="auth-fields register-fields">
          <input type="text" placeholder="Nombre" maxLength={100} value={formularioRegistro.nombre} onChange={(e) => setFormularioRegistro((p) => ({ ...p, nombre: e.target.value }))} /> {/* BUSCAR TEXTO: campo Nombre */}
          <input type="text" placeholder="Apellido" maxLength={100} value={formularioRegistro.apellido} onChange={(e) => setFormularioRegistro((p) => ({ ...p, apellido: e.target.value }))} /> {/* BUSCAR TEXTO: campo Apellido */}
          <input type="email" placeholder="Mail" maxLength={150} value={formularioRegistro.email} onChange={(e) => setFormularioRegistro((p) => ({ ...p, email: e.target.value }))} /> {/* BUSCAR TEXTO: campo Mail */}
          <input type="password" placeholder="Contraseña (mínimo 8 caracteres)" minLength={8} maxLength={72} value={formularioRegistro.password} onChange={(e) => setFormularioRegistro((p) => ({ ...p, password: e.target.value }))} /> {/* BUSCAR TEXTO: campo Contraseña (mínimo 8 caracteres) · campo Contrasena (minimo 8 caracteres) · Contrasena (minimo 8 caracteres) */}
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
        </div>
        <button className="auth-submit primary" type="submit">Crear cuenta</button> {/* BUSCAR BOTON: Envía el registro · Envia el registro · boton crear cuenta */}
        <button className="auth-submit secondary" type="button" onClick={onMostrarIngreso}>Volver atrás</button> {/* BUSCAR BOTON: Vuelve al login · Volver atras · boton volver atras */}
      </form>
  ) : esRecuperar ? (
      <form className="auth-card" onSubmit={pedirRecuperacion}>
        {/* Encabezado del formulario */}
        <div className="auth-card-head"><div><h2>{/* BUSCAR TEXTO: ¿Olvidaste tu contraseña? · Olvidaste tu contrasena? */}¿Olvidaste tu contraseña?</h2></div><p>{/* BUSCAR TEXTO: Escribí el mail de tu cuenta y te enviamos un link para elegir una nueva. · Escribi el mail de tu cuenta y te enviamos un link para elegir una nueva. */}Escribí el mail de tu cuenta y te enviamos un link para elegir una nueva.</p></div>
        {/* Aviso de error */}
        {aviso}
        {/* Campos de recuperación */}
        <div className="auth-fields">
          <input type="email" placeholder="Mail" maxLength={150} value={correoRecuperacion} onChange={(e) => setCorreoRecuperacion(e.target.value)} /> {/* BUSCAR TEXTO: campo Mail */}
        </div>
        <button className="auth-submit primary" type="submit">Enviar link</button> {/* BUSCAR BOTON: Pide el link · boton enviar link */}
        <button className="auth-submit secondary" type="button" onClick={onMostrarIngreso}>Volver al login</button> {/* BUSCAR BOTON: Vuelve al login · boton volver al login */}
      </form>
  ) : esRestablecer ? (
      <form className="auth-card" onSubmit={cambiarClave}>
        {/* Encabezado del formulario */}
        <div className="auth-card-head"><div><h2>{/* BUSCAR TEXTO: Nueva contraseña · Nueva contrasena */}Nueva contraseña</h2></div><p>{/* BUSCAR TEXTO: Elegí una clave de al menos 8 caracteres para tu cuenta. · Elegi una clave de al menos 8 caracteres para tu cuenta. */}Elegí una clave de al menos 8 caracteres para tu cuenta.</p></div>
        {/* Aviso de error */}
        {aviso}
        {/* Campos de la nueva clave */}
        <div className="auth-fields">
          <input type={tipoClave} placeholder="Nueva contraseña (mínimo 8 caracteres)" minLength={8} maxLength={72} value={claveNueva} onChange={(e) => setClaveNueva(e.target.value)} /> {/* BUSCAR TEXTO: campo Nueva contraseña (mínimo 8 caracteres) · campo Nueva contrasena (minimo 8 caracteres) · Nueva contrasena (minimo 8 caracteres) */}
        </div>
        <label className="auth-toggle">
          {/* Muestra u oculta la clave */}
          <input type="checkbox" checked={verClave} onChange={(e) => setVerClave(e.target.checked)} />
          {/* BUSCAR TEXTO: Mostrar contraseña · Mostrar contrasena */}Mostrar contraseña
        </label>
        <button className="auth-submit primary" type="submit">Guardar contraseña</button> {/* BUSCAR BOTON: Guarda la clave · Guardar contrasena · boton guardar contrasena */}
        <button className="auth-submit secondary" type="button" onClick={onMostrarIngreso}>Volver al login</button> {/* BUSCAR BOTON: Vuelve al login · boton volver al login */}
      </form>
  ) : (
      <form className="auth-card" onSubmit={iniciarSesion}>
        {/* Encabezado del formulario */}
        <div className="auth-card-head"><div><h2>{/* BUSCAR TEXTO: Entrá a tu cuenta · Entra a tu cuenta */}Entrá a tu cuenta</h2></div><p>{/* BUSCAR TEXTO: Reservá y administrá tus turnos desde una sola pantalla. · Reserva y administra tus turnos desde una sola pantalla. */}Reservá y administrá tus turnos desde una sola pantalla.</p></div>
        {/* Aviso de error */}
        {aviso}
        {/* Campos de ingreso */}
        <div className="auth-fields">
          <input type="text" placeholder="Mail" maxLength={150} value={correoIngreso} onChange={(e) => setCorreoIngreso(e.target.value)} /> {/* BUSCAR TEXTO: campo Mail */}
          <input type={tipoClave} placeholder="Contraseña" value={claveIngreso} onChange={(e) => setClaveIngreso(e.target.value)} /> {/* BUSCAR TEXTO: campo Contraseña · campo Contrasena · Contrasena */}
        </div>
        <label className="auth-toggle">
          {/* Muestra u oculta la clave */}
          <input type="checkbox" checked={verClave} onChange={(e) => setVerClave(e.target.checked)} />
          {/* BUSCAR TEXTO: Mostrar contraseña · Mostrar contrasena */}Mostrar contraseña
        </label>
        <button className="auth-link" type="button" onClick={onMostrarRecuperar}>¿Olvidaste tu contraseña?</button> {/* BUSCAR BOTON: Va a recuperar · Olvidaste tu contrasena? · boton olvidaste tu contrasena? */}
        <button className="auth-submit primary" type="submit">Iniciar sesión</button> {/* BUSCAR BOTON: Entra a la cuenta · Iniciar sesion · boton iniciar sesion */}
        <button className="auth-submit secondary" type="button" onClick={onMostrarRegistro}>Registrarme</button> {/* BUSCAR BOTON: Va a registrarse · boton registrarme */}
        <span className="auth-divider">o</span> {/* Separador */}
        <BotonGoogle clientId={googleClientId} onCredential={ingresarConGoogle} onError={falloGoogle} onSinConfigurar={googleSinConfigurar} /> {/* Ingreso con Google */}
      </form>
  ); // formulario que corresponde según la pantalla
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
            </span>
            {/* Nombre y eslogan */}
            <span className="brand-text"><strong>{/* BUSCAR TEXTO: Barberia */}Barberia</strong><small>{/* BUSCAR TEXTO: Qué cortecito · Que cortecito */}Qué cortecito</small></span>
          </a>
          {/* Etiqueta */}
          <span className="simple-tag">{/* BUSCAR TEXTO: Agendá online · Agenda online */}Agendá online</span>
          {/* Título */}
          <h1>{titulo}</h1>
          {/* Bajada */}
          <p>{bajada}</p>
          {/* Lista de beneficios */}
          <ul className="auth-features">
            <li>Reservá tu turno online en menos de un minuto</li> {/* BUSCAR TEXTO: Reserva rápida · Reserva rapida · Reserva tu turno online en menos de un minuto */}
            <li>Elegí tu profesional y el servicio que quieras</li> {/* BUSCAR TEXTO: Elección libre · Eleccion libre · Elegi tu profesional y el servicio que quieras */}
            <li>Cancelá con 24 h de anticipación sin costo</li> {/* BUSCAR TEXTO: Cancelación · Cancelacion · Cancela con 24 h de anticipacion sin costo */}
          </ul>
        </div>
        {formulario}
      </section>
      <PieDePagina /> {/* Pie de página */}
    </main>
  );
}
export default IniciarSesion; // Exporta el componente
