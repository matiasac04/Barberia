import { StrictMode } from 'react' // importa el modo estricto de React
import { createRoot } from 'react-dom/client' // importa la funcion para crear la raiz
import './index.css' // carga los estilos globales
import App from './App.jsx' // importa el componente principal

createRoot(document.getElementById('root')).render( // crea la raiz en #root y renderiza la app
  <StrictMode>{/* activa los chequeos extra de React */}
    <App />{/* muestra la app */}
  </StrictMode>, // cierra el modo estricto
) // cierra el render
