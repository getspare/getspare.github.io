// GetSpare's service worker: offline app shell, and showing reminders.
// In development (registered as /sw.js?dev=1) it leaves page loading alone so hot reload keeps working.
const CACHE = 'getspare-v3'
const DEV = new URL(self.location.href).searchParams.has('dev')

self.addEventListener('install', (e) => {
  if (!DEV) e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icon-192.png'])))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'spare-notify').map((k) => caches.delete(k)))))
  self.clients.claim()
})

/**
 * Pages: always from the network when online, so a new release is picked up straight away;
 * the saved copy is only for offline. Built files have unique names, so they can be served
 * from the saved copy and refreshed in the background.
 */
self.addEventListener('fetch', (e) => {
  if (DEV) return
  const { request } = e
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    e.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put('./', res.clone()))
          return res
        })
        .catch(() => caches.match('./')),
    )
    return
  }

  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request)
      const fresh = fetch(request)
        .then((res) => {
          if (res.ok) cache.put(request, res.clone())
          return res
        })
        .catch(() => cached)
      return cached || fresh
    }),
  )
})

/* ---------- Reminders ---------- */

const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

async function readState() {
  const c = await caches.open('spare-notify')
  const r = await c.match('/__notify-state')
  return r ? r.json() : null
}

/**
 * The server only says which reminder it is. The words come from what the app saved on this phone;
 * if that's out of date, a plain message is shown instead of a wrong number.
 */
async function message(type) {
  const s = await readState()
  const now = new Date()
  const today = iso(now)
  const y = new Date(now)
  y.setDate(y.getDate() - 1)
  const yesterday = iso(y)
  const fresh = s && s.date === today

  switch (type) {
    case 'morning':
      if (fresh) return s.morning.today
      if (s && s.date === yesterday) return s.morning.tomorrow
      return { title: 'Good morning', body: 'Open GetSpare to see what you can spend today.' }
    case 'evening':
      return fresh ? s.evening : { title: 'How did today go?', body: 'Log today’s spends so tomorrow’s number is right.' }
    case 'bills':
      return (s && s.bills && s.bills[today]) || { title: 'A bill is due tomorrow', body: 'Open GetSpare to see which one.' }
    case 'weekly':
      return fresh ? s.weekly : { title: 'Your week in GetSpare', body: 'Open GetSpare to see how the week went.' }
    default:
      return { title: 'GetSpare', body: 'Notifications are working.' }
  }
}

self.addEventListener('push', (e) => {
  let type = 'test'
  try {
    type = e.data ? e.data.json().type : 'test'
  } catch {
    /* plain push */
  }
  e.waitUntil(
    message(type).then((m) =>
      self.registration.showNotification(m.title, { body: m.body, icon: 'icon-192.png', badge: 'favicon.svg', tag: `spare-${type}`, data: { url: self.registration.scope } }),
    ),
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).origin === self.location.origin)
      return open ? open.focus() : self.clients.openWindow(url)
    }),
  )
})
