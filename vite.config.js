// Vite: dev server con Fast Refresh y build de dist/. Explicación en
// E:\Estudiar_PP2\vite.config.js.md. La URL de la API va en src/servicios/api.js.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
})
