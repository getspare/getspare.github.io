import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Let the logo hum for a moment, then open into the app.
const splash = document.getElementById('splash')
if (splash) {
  const quick = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const shown = performance.now()
  const minimum = quick ? 300 : 1300
  window.setTimeout(() => {
    splash.classList.add('is-leaving')
    document.documentElement.classList.add('app-entering')
    window.setTimeout(() => {
      splash.remove()
      document.documentElement.classList.remove('app-entering')
    }, 650)
  }, Math.max(0, minimum - shown))
}

// In development the worker only handles reminders, so hot reload is unaffected.
if ('serviceWorker' in navigator) {
  // When an update takes over, reload once so the page and its files come from the same release.
  const hadController = !!navigator.serviceWorker.controller
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return
    reloaded = true
    location.reload()
  })
  window.addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js${import.meta.env.PROD ? '' : '?dev=1'}`))
}
