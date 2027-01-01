import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/guest': 'http://localhost:5071',
      '/admin': 'http://localhost:5071',
      '/auth': 'http://localhost:5071',
      '/antiforgery-token': 'http://localhost:5071',
      '/practice-activity': 'http://localhost:5071',
      '/recordings': 'http://localhost:5071',
      '/recommendations': 'http://localhost:5071',
      '/feedback': 'http://localhost:5071',
    },
  },
})
