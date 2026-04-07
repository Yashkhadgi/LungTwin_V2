import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Lung Digital Twin v2 — vite config
// Frontend: http://localhost:5174
// Backend:  http://localhost:8001
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://localhost:8001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
