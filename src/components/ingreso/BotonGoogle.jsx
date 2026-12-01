import { useEffect, useRef, useState } from 'react'; // Trae los hooks de React

const ID_SCRIPT = 'google-identity-services'; // Id del script de Google en el DOM
const URL_SCRIPT = 'https://accounts.google.com/gsi/client'; // URL del cliente de Google Identity

function cargarScript() { // Carga el script de Google si todavía no está
  if (window.google?.accounts?.id) return Promise.resolve(); // Si ya cargó, devuelve una promesa lista
  return new Promise((resolve, reject) => { // Arma la promesa para esperar la carga
    let script = document.getElementById(ID_SCRIPT); // Busca si el script ya está en la página
    if (!script) { // Si no está, lo crea
      script = document.createElement('script'); // Crea el elemento script
      script.id = ID_SCRIPT; // Le pone el id
      script.src = URL_SCRIPT; // Le pone la URL de Google
      script.async = true; // Carga sin bloquear la página
      script.defer = true; // Espera a que termine el HTML
      document.head.appendChild(script); // Lo mete en el head
    } // Cierra la creación del script
    script.addEventListener('load', () => { // Cuando termina de cargar
      if (window.google?.accounts?.id) resolve(); // Si Google está listo, sigue
      else reject(new Error('Google no se cargó correctamente. Recargá la página.')); // Si no, avisa el error
    }); // Cierra el evento load
    script.addEventListener('error', () => reject(new Error('No se pudo cargar Google. Revisá tu conexión.'))); // Error de conexión
  }); // Cierra la promesa
} // Cierra cargarScript

function BotonGoogle({ clientId, onCredential, onError, onSinConfigurar }) { // Botón de ingreso con Google
  const contenedor = useRef(null); // Referencia al div donde Google dibuja el botón
  const callbacks = useRef({ onCredential, onError }); // Guarda las funciones de aviso
  callbacks.current = { onCredential, onError }; // Actualiza esas funciones en cada render
  const [estado, setEstado] = useState(clientId ? 'cargando' : 'sin-configurar'); // Estado del botón

  useEffect(() => { // Inicializa Google cuando cambia el client id
    if (!clientId) return;   // Si no hay client id, no hace nada
    let cancelado = false; // Marca si el efecto se canceló
    setEstado('cargando'); // Muestra que está cargando
    cargarScript() // Carga el script
      .then(() => { // Cuando el script ya está
        if (cancelado || !contenedor.current) return; // Si se canceló o no hay contenedor, sale
        window.google.accounts.id.initialize({ // Configura Google
          client_id: clientId, // El client id de la app
          callback: (respuesta) => { // Cuando Google responde
            if (respuesta?.credential) callbacks.current.onCredential(respuesta.credential); // Entrega el token de la cuenta
            else callbacks.current.onError('Google no devolvió los datos de la cuenta. Volvé a intentar.'); // Avisa que no hubo datos
          }, // Cierra el callback
          error_callback: (error) => { // Si falla la ventana de Google
            const mensaje = error?.type === 'popup_closed_by_user' // El usuario cerró la ventana
              ? 'Cerraste la ventana de Google antes de terminar el ingreso.' // Mensaje para ese caso
              : 'No se pudo completar el ingreso con Google. Volvé a intentar.'; // Mensaje general
            callbacks.current.onError(mensaje); // Muestra el mensaje
          }, // Cierra error_callback
        }); // Cierra initialize
        const ancho = Math.min(320, Math.floor(contenedor.current.clientWidth) || 320); // Calcula el ancho del botón
        window.google.accounts.id.renderButton(contenedor.current, { // Dibuja el botón adentro del div
          theme: 'outline', shape: 'rectangular', size: 'large', text: 'continue_with', locale: 'es', width: ancho, // Estilo del botón
        }); // Cierra renderButton
        setEstado('listo'); // Marca que ya está listo
      }) // Cierra el then
      .catch((error) => { // Si falla la carga
        if (!cancelado) { setEstado('error'); callbacks.current.onError(error.message); } // Avisa el error
      }); // Cierra el catch
    return () => { cancelado = true; }; // Limpieza al desmontar
  }, [clientId]); // Se ejecuta cuando cambia el client id

  if (!clientId) return ( // Sin configuración, muestra el botón de aviso
    // Botón que avisa que falta configurar Google
    <button className="auth-submit google" type="button" onClick={onSinConfigurar}>
      {/* Icono de Google en SVG */}
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        {/* Parte azul del logo */}
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09z" /> {/* Cierra la parte azul */}
        {/* Parte verde del logo */}
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" /> {/* Cierra la parte verde */}
        {/* Parte amarilla del logo */}
        <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84z" /> {/* Cierra la parte amarilla */}
        {/* Parte roja del logo */}
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.51 6.16-4.51z" /> {/* Cierra la parte roja */}
      </svg> {/* Cierra el icono */}
      {/* Texto del botón */}
      Continuar con Google
    </button> {/* Cierra el botón */}
  ); // Cierra el return

  return ( // Devuelve el lugar donde Google pinta el botón
    // Contenedor del botón de Google
    <div className="google-slot">
      {/* Acá Google inserta el botón */}
      <div ref={contenedor} className="google-slot-boton" aria-busy={estado === 'cargando'} />
      {/* Aviso mientras espera */}
      {estado === 'cargando' && <span className="google-slot-estado">Cargando Google...</span>}
    </div> {/* Cierra el contenedor */}
  ); // Cierra el return
} // Cierra el componente

export default BotonGoogle; // Exporta el componente
