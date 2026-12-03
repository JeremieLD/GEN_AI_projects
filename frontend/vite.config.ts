import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The browser calls relative /api URLs; Vite forwards them to the backend.
// No CORS needed, and the RPC URL never reaches the browser.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:3001',
    },
  },
})
