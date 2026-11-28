import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    // Let ngrok addresses through, so other computers can open the app via a tunnel
    // (see PUBLIC_URL in backend/src/main/resources/application.properties)
    allowedHosts: ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.app', '.ngrok.dev'],
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      // WebSocket (STOMP) traffic for sync + chat. Going through the proxy keeps it on
      // the same origin, so the login session cookie comes along automatically.
      '/ws': { target: 'ws://127.0.0.1:8080', ws: true },
    },
  },
})
