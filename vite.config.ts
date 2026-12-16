import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// BASE lets the app be served from a sub-path (e.g. /Spare/). It's at the root on getspare.github.io and locally.
export default defineConfig({
  base: process.env.BASE ?? '/',
  plugins: [react()],
})
