import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: ['e9d1c9de180081919a5df670b665bba8--5173--preview.chatgpt.site'],
  },
})
