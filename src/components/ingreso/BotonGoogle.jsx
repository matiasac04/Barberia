// ═══════════════════════════════════════════════════════════════════
// BotonGoogle.jsx — botón oficial de Google Identity Services (GIS)
// ═══════════════════════════════════════════════════════════════════
// ¿QUÉ HACE?
//  1. Carga UNA sola vez el script https://accounts.google.com/gsi/client.
//  2. Inicializa GIS con el client_id que viene de VITE_GOOGLE_CLIENT_ID.
//  3. Pide a Google que pinte su botón ("Continuar con Google") adentro de
//     un div que React NO administra por dentro (por eso no lleva children).
//  4. Cuando el usuario elige una cuenta, Google devuelve un `credential`
//     (un JWT firmado por Google) y se lo pasa a App.jsx, que lo manda al
//     backend. Acá NUNCA se decodifica ni se confía en ese token: solo se
//     reenvía para que el servidor lo verifique (ver server/rutas/rutasSesion.js).
//
// Si no hay client_id configurado, se muestra un botón equivalente: al tocarlo
// avisa que falta configurar Google, en vez de simular un ingreso.
import { useEffect, useRef, useState } from 'react';

const ID_SCRIPT = 'google-identity-services';
const URL_SCRIPT = 'https://accounts.google.com/gsi/client';

// cargarScript(): inyecta el script de Google una sola vez y devuelve una
// promesa que se resuelve cuando window.google.accounts.id ya existe.
// Si el script ya estaba (por un render anterior), espera a que cargue.
function cargarScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let script = document.getElementById(ID_SCRIPT);
    if (!script) {
      script = document.createElement('script');
      script.id = ID_SCRIPT;
      script.src = URL_SCRIPT;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', () => {
      if (window.google?.accounts?.id) resolve();
      else reject(new Error('Google no se cargó correctamente. Recargá la página.'));
    });
    script.addEventListener('error', () => reject(new Error('No se pudo cargar Google. Revisá tu conexión.')));
  });
}

function BotonGoogle({ clientId, onCredential, onError, onSinConfigurar }) {
  const contenedor = useRef(null);
  // Los callbacks se guardan en un ref para no volver a inicializar Google
  // en cada render (App.jsx puede recrear las funciones al cambiar de estado).
  const callbacks = useRef({ onCredential, onError });
  callbacks.current = { onCredential, onError };
  const [estado, setEstado] = useState(clientId ? 'cargando' : 'sin-configurar');

  useEffect(() => {
    if (!clientId) return;  // sin ID, se muestra el botón de "sin configurar"
    let cancelado = false;
    setEstado('cargando');
    cargarScript()
      .then(() => {
        if (cancelado || !contenedor.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          // respuesta.credential es el ID token de Google. NO se guarda acá.
          callback: (respuesta) => {
            if (respuesta?.credential) callbacks.current.onCredential(respuesta.credential);
            else callbacks.current.onError('Google no devolvió los datos de la cuenta. Volvé a intentar.');
          },
          // Se dispara si la ventana emergente falla o el usuario la cierra.
          error_callback: (error) => {
            const mensaje = error?.type === 'popup_closed_by_user'
              ? 'Cerraste la ventana de Google antes de terminar el ingreso.'
              : 'No se pudo completar el ingreso con Google. Volvé a intentar.';
            callbacks.current.onError(mensaje);
          },
        });
        // El div queda vacío en JSX: Google mete su iframe y sus estilos ahí.
        // El ancho se ajusta al card: en celular un botón fijo de 320 px se
        // saldría del formulario.
        const ancho = Math.min(320, Math.floor(contenedor.current.clientWidth) || 320);
        window.google.accounts.id.renderButton(contenedor.current, {
          theme: 'outline', size: 'large', text: 'continue_with', locale: 'es', width: ancho,
        });
        setEstado('listo');
      })
      .catch((error) => {
        if (!cancelado) { setEstado('error'); callbacks.current.onError(error.message); }
      });
    return () => { cancelado = true; };
  }, [clientId]);

  // Sin Client ID: botón visual igual al de siempre, pero avisa en vez de entrar.
  if (!clientId) return (
    <button className="auth-submit google" type="button" onClick={onSinConfigurar}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09z" />
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
        <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84z" />
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.51 6.16-4.51z" />
      </svg>
      Continuar con Google
    </button>
  );

  return (
    <div className="google-slot">
      <div ref={contenedor} className="google-slot-boton" aria-busy={estado === 'cargando'} />
      {estado === 'cargando' && <span className="google-slot-estado">Cargando Google...</span>}
      {/* El error se reporta una sola vez, con onError, en el aviso del card. */}
    </div>
  );
}

export default BotonGoogle;
