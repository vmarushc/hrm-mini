import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Dev-прокси: запросы фронта на /api/* Vite перенаправит на бэкенд.
    // rewrite убирает префикс /api, т.к. бэкенд отдаёт /employees, а не /api/employees.
    // В проде то же самое делает nginx (frontend/nginx.conf).
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
