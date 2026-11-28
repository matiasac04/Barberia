// Punto de entrada: index.css → App → createRoot(...).render().
// StrictMode corre efectos dos veces en dev; por eso App usa flags `cancelado`.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* StrictMode: efectos dobles en dev (flags cancelado en App). */}
    <App />
  </StrictMode>,
)
