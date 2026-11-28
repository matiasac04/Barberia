// Acceso: ingreso, registro, recuperación y restablecer según pantallaAcceso.
import { useState } from 'react';
import PieDePagina from '../comunes/PieDePagina';
import BotonGoogle from './BotonGoogle';
import logoTijera from '../../assets/logo-tijera.svg';
// Recibe campos y handlers de App.jsx; la validación la hace App.jsx.
function IniciarSesion({ pantallaAcceso, avisoAcceso, iniciarSesion, crearCuenta, ingresarConGoogle, googleClientId, googleSinConfigurar, falloGoogle, pedirRecuperacion, cambiarClave, correoIngreso, claveIngreso, correoRecuperacion, claveNueva, onMostrarIngreso, onMostrarRegistro, onMostrarRecuperar, formularioRegistro, setCorreoIngreso, setClaveIngreso, setCorreoRecuperacion, setClaveNueva, setFormularioRegistro }) {
  // Banderas de la pantalla activa: solo una puede ser true.
  const esRegistro = pantallaAcceso === 'registro';
  const esRecuperar = pantallaAcceso === 'recuperar';
  const esRestablecer = pantallaAcceso === 'restablecer';
  // Título y bajada de la columna izquierda según la pantalla activa.
  const titulo = esRegistro ? 'Creá tu cuenta' : esRecuperar ? 'Recuperá tu clave' : esRestablecer ? 'Elegí una nueva clave' : 'Iniciá sesión';
  const bajada = esRegistro
    ? 'Completá tus datos para registrarte y después entrar al sistema de turnos.'
    : esRecuperar
      ? 'Te mandamos un link por mail para que puedas elegir una nueva contraseña.'
      : esRestablecer
        ? 'El link es válido por 1 hora y una sola vez. Elegí una clave nueva para tu cuenta.'
        : 'Accedé con tu mail y contraseña para entrar al sistema de turnos.';
  // verClave: password ↔ text para "Mostrar contraseña".
  const [verClave, setVerClave] = useState(false);

  // Aviso compartido; aria-live lo anuncia apenas cambia.
  const aviso = (
    <div className={`simple-feedback ${avisoAcceso.type}`} role="alert" aria-live="assertive">
      {avisoAcceso.message}
    </div>
  );
  // ── Render de ingreso o registro ────────────────────
  return (
    <main className="simple-page auth-page">
      <section className="simple-hero auth-shell">
        {/* Identidad y copy promocional. */}
        <div className="auth-copy">
          {/* Logo y nombre: preventDefault evita que el clic recargue la SPA. */}
          <a className="brand-lockup" href="/" onClick={(e) => e.preventDefault()}>
            <span className="brand-mark" aria-hidden="true">
              <img src={logoTijera} alt="" width="30" height="30" />
            </span>
            <span className="brand-text"><strong>Barberia</strong><small>Qué cortecito</small></span>
          </a>
          <span className="simple-tag">Agendá online</span>
          {/* Título y bajada cambian según la pantalla activa. */}
          <h1>{titulo}</h1>
          <p>{bajada}</p>
          <ul className="auth-features">
            <li>Reservá tu turno online en menos de un minuto</li>
            <li>Elegí tu profesional y el servicio que quieras</li>
            <li>Cancelá con 24 h de anticipación sin costo</li>
          </ul>
        </div>
        {/* Registro: crearCuenta valida y hace POST /registro. */}
        {esRegistro ? (
          <form className="auth-card" onSubmit={crearCuenta}>
            <div className="auth-card-head"><div><h2>Crear cuenta</h2></div><p>Te pedimos los datos justos para dejar tu perfil listo.</p></div>
            {aviso}
            <div className="auth-fields register-fields">
              {/* Spread (...p): no pisa los otros campos. */}
              <input type="text" placeholder="Nombre" maxLength={100} value={formularioRegistro.nombre} onChange={(e) => setFormularioRegistro((p) => ({ ...p, nombre: e.target.value }))} />
              <input type="text" placeholder="Apellido" maxLength={100} value={formularioRegistro.apellido} onChange={(e) => setFormularioRegistro((p) => ({ ...p, apellido: e.target.value }))} />
              <input type="email" placeholder="Mail" maxLength={150} value={formularioRegistro.email} onChange={(e) => setFormularioRegistro((p) => ({ ...p, email: e.target.value }))} />
              {/* Validación nativa de longitud; el backend la repite. */}
              <input type="password" placeholder="Contraseña (mínimo 8 caracteres)" minLength={8} maxLength={72} value={formularioRegistro.password} onChange={(e) => setFormularioRegistro((p) => ({ ...p, password: e.target.value }))} />
              {/* Teclado numérico; el replace descarta no dígitos. */}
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
            <button className="auth-submit primary" type="submit">Crear cuenta</button>
            {/* type="button" evita que actúe como submit; vuelve al login. */}
            <button className="auth-submit secondary" type="button" onClick={onMostrarIngreso}>Volver atrás</button>
          </form>
        ) : esRecuperar ? (
          // Recuperación: pide el mail y dispara POST /recuperar.
          <form className="auth-card" onSubmit={pedirRecuperacion}>
            <div className="auth-card-head"><div><h2>¿Olvidaste tu contraseña?</h2></div><p>Escribí el mail de tu cuenta y te enviamos un link para elegir una nueva.</p></div>
            {aviso}
            <div className="auth-fields">
              <input type="email" placeholder="Mail" maxLength={150} value={correoRecuperacion} onChange={(e) => setCorreoRecuperacion(e.target.value)} />
            </div>
            <button className="auth-submit primary" type="submit">Enviar link</button>
            <button className="auth-submit secondary" type="button" onClick={onMostrarIngreso}>Volver al login</button>
          </form>
        ) : esRestablecer ? (
          // Restablecer: token del link ?reset= guardado en App.jsx.
          <form className="auth-card" onSubmit={cambiarClave}>
            <div className="auth-card-head"><div><h2>Nueva contraseña</h2></div><p>Elegí una clave de al menos 8 caracteres para tu cuenta.</p></div>
            {aviso}
            <div className="auth-fields">
              <input type={verClave ? 'text' : 'password'} placeholder="Nueva contraseña (mínimo 8 caracteres)" minLength={8} maxLength={72} value={claveNueva} onChange={(e) => setClaveNueva(e.target.value)} />
            </div>
            <label className="auth-toggle">
              <input type="checkbox" checked={verClave} onChange={(e) => setVerClave(e.target.checked)} />
              Mostrar contraseña
            </label>
            <button className="auth-submit primary" type="submit">Guardar contraseña</button>
            <button className="auth-submit secondary" type="button" onClick={onMostrarIngreso}>Volver al login</button>
          </form>
        ) : (
          <form className="auth-card" onSubmit={iniciarSesion}>
            {/* Login: iniciarSesion → POST /login con Basic Auth. */}
            <div className="auth-card-head"><div><h2>Entrá a tu cuenta</h2></div><p>Reservá y administrá tus turnos desde una sola pantalla.</p></div>
            {aviso}
            <div className="auth-fields">
              <input type="text" placeholder="Mail" maxLength={150} value={correoIngreso} onChange={(e) => setCorreoIngreso(e.target.value)} />
              {/* type cambia según verClave: 'password' oculta, 'text' muestra. */}
              <input type={verClave ? 'text' : 'password'} placeholder="Contraseña" value={claveIngreso} onChange={(e) => setClaveIngreso(e.target.value)} />
            </div>
            {/* Checkbox que alterna verClave para mostrar la contraseña. */}
            <label className="auth-toggle">
              <input type="checkbox" checked={verClave} onChange={(e) => setVerClave(e.target.checked)} />
              Mostrar contraseña
            </label>
            {/* Link a la pantalla de recuperación (manda el link por mail). */}
            <button className="auth-link" type="button" onClick={onMostrarRecuperar}>¿Olvidaste tu contraseña?</button>
            <button className="auth-submit primary" type="submit">Iniciar sesión</button>
            <button className="auth-submit secondary" type="button" onClick={onMostrarRegistro}>Registrarme</button>
            <span className="auth-divider">o</span>
            {/* Sin Client ID, BotonGoogle avisa en vez de simular ingreso. */}
            <BotonGoogle clientId={googleClientId} onCredential={ingresarConGoogle} onError={falloGoogle} onSinConfigurar={googleSinConfigurar} />
          </form>
        )}
      </section>
      <PieDePagina />
    </main>
  );
}
export default IniciarSesion;