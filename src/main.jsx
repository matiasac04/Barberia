import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css' // carga los estilos globales
import App from './App.jsx'

createRoot(document.getElementById('root')).render( // crea la raiz en #root y renderiza la app
  <StrictMode>{/* activa los chequeos extra de React */}
    <App />{/* muestra la app */}
  </StrictMode>,
)
