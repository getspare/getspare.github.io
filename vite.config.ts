import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// BASE is set by the GitHub Pages deploy, where the app lives at /Spare/. Locally it's served from /.
export default defineConfig({
  base: process.env.BASE ?? '/',
  plugins: [react()],
})
