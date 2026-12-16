// GetSpare reminder server.
//
// What it stores per phone: the push subscription, a time zone, reminder times,
// and the days of the month a bill is due. Nothing about money.
// What it sends: a bare signal like {"type":"morning"}. The phone writes the actual words.
//
// Run:  npm start            (port 8787, or PORT=…)
// Env:  ALLOWED_ORIGIN       the app's address, e.g. https://spare.example.com (default: any)
//       CONTACT              mailto: or https: contact for the push services (default: a placeholder)

import { createServer } from 'node:http'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import webpush from 'web-push'

const PORT = Number(process.env.PORT ?? 8787)
const ORIGIN = process.env.ALLOWED_ORIGIN ?? '*'
const DATA = new URL('./data/', import.meta.url)
mkdirSync(DATA, { recursive: true })

/* ---------- Keys and storage ---------- */

const keysFile = new URL('vapid.json', DATA)
const vapid = existsSync(keysFile) ? JSON.parse(readFileSync(keysFile, 'utf8')) : webpush.generateVAPIDKeys()
if (!existsSync(keysFile)) writeFileSync(keysFile, JSON.stringify(vapid, null, 2))
webpush.setVapidDetails(process.env.CONTACT ?? 'mailto:reminders@spare.invalid', vapid.publicKey, vapid.privateKey)

const subsFile = new URL('subscriptions.json', DATA)
/** endpoint → { subscription, schedule, sent: { [type]: 'YYYY-MM-DD' } } */
const subs = new Map(existsSync(subsFile) ? Object.entries(JSON.parse(readFileSync(subsFile, 'utf8'))) : [])
const save = () => writeFileSync(subsFile, JSON.stringify(Object.fromEntries(subs), null, 2))

/* ---------- Time helpers ---------- */

/** The phone's local date, time and weekday, in its own time zone. */
function localNow(timeZone, at = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  )
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, weekday: parts.weekday.toLowerCase(), year: +parts.year, month: +parts.month, day: +parts.day }
}

/** Day of month tomorrow, and how many days tomorrow's month has. */
function tomorrowIn(timeZone) {
  const t = localNow(timeZone, new Date(Date.now() + 24 * 3600 * 1000))
  return { day: t.day, daysInMonth: new Date(t.year, t.month, 0).getDate() }
}

/* ---------- Sending ---------- */

async function send(endpoint, type) {
  const entry = subs.get(endpoint)
  if (!entry) return false
  try {
    await webpush.sendNotification(entry.subscription, JSON.stringify({ type }), { TTL: 3600, urgency: 'normal' })
    return true
  } catch (err) {
    // 404/410: the phone unsubscribed or the app was removed. Forget it.
    if (err.statusCode === 404 || err.statusCode === 410) {
      subs.delete(endpoint)
      save()
    } else console.error('push failed', err.statusCode ?? err.message)
    return false
  }
}

/** Every 20 seconds, send whatever reminder is due on each phone, once per day. */
async function tick() {
  let changed = false
  for (const [endpoint, entry] of subs) {
    const s = entry.schedule
    if (!s) continue
    const now = localNow(s.timeZone)
    entry.sent ??= {}
    const due = (type, ok) => ok && entry.sent[type] !== now.date
    const fire = async (type) => {
      entry.sent[type] = now.date
      changed = true
      await send(endpoint, type)
    }

    if (due('morning', s.morning === now.time)) await fire('morning')
    if (due('evening', s.evening === now.time)) await fire('evening')
    if (s.weekly) {
      const [wd, time] = s.weekly.split(' ')
      if (due('weekly', wd === now.weekday && time === now.time)) await fire('weekly')
    }
    if (s.billDays?.length && s.billTime === now.time) {
      const t = tomorrowIn(s.timeZone)
      // A bill on the 31st is due on the last day of shorter months.
      const hit = s.billDays.some((d) => Math.min(d, t.daysInMonth) === t.day)
      if (due('bills', hit)) await fire('bills')
    }
  }
  if (changed) save()
}
setInterval(() => tick().catch((e) => console.error(e)), 20_000)

/* ---------- HTTP ---------- */

const json = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' })
  res.end(JSON.stringify(body))
}

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (c) => {
      raw += c
      if (raw.length > 20_000) reject(new Error('too large'))
    })
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {})
      } catch (e) {
        reject(e)
      }
    })
  })

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
function cleanSchedule(s) {
  if (!s) return null
  let timeZone = 'UTC'
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: s.timeZone })
    timeZone = s.timeZone
  } catch {
    /* keep UTC */
  }
  return {
    timeZone,
    morning: TIME.test(s.morning ?? '') ? s.morning : null,
    evening: TIME.test(s.evening ?? '') ? s.evening : null,
    weekly: /^(mon|tue|wed|thu|fri|sat|sun) ([01]\d|2[0-3]):[0-5]\d$/.test(s.weekly ?? '') ? s.weekly : null,
    billDays: Array.isArray(s.billDays) ? s.billDays.filter((d) => Number.isInteger(d) && d >= 1 && d <= 31).slice(0, 31) : [],
    billTime: TIME.test(s.billTime ?? '') ? s.billTime : '10:00',
  }
}

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 204, {})
  const { pathname } = new URL(req.url, 'http://x')
  try {
    if (req.method === 'GET' && pathname === '/vapid-public-key') return json(res, 200, { key: vapid.publicKey })
    if (req.method === 'GET' && pathname === '/health') return json(res, 200, { ok: true, phones: subs.size })

    if (req.method === 'POST' && pathname === '/subscribe') {
      const { subscription, schedule } = await readBody(req)
      if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) return json(res, 400, { error: 'bad subscription' })
      const prev = subs.get(subscription.endpoint)
      subs.set(subscription.endpoint, { subscription, schedule: cleanSchedule(schedule), sent: prev?.sent ?? {} })
      save()
      return json(res, 200, { ok: true })
    }

    if (req.method === 'POST' && pathname === '/unsubscribe') {
      const { endpoint } = await readBody(req)
      subs.delete(endpoint)
      save()
      return json(res, 200, { ok: true })
    }

    // Send one reminder right now, to check everything is connected.
    if (req.method === 'POST' && pathname === '/test') {
      const { endpoint, type } = await readBody(req)
      const ok = await send(endpoint, ['morning', 'evening', 'bills', 'weekly'].includes(type) ? type : 'test')
      return json(res, ok ? 200 : 404, { ok })
    }

    json(res, 404, { error: 'not found' })
  } catch (e) {
    json(res, 400, { error: String(e.message ?? e) })
  }
}).listen(PORT, () => console.log(`GetSpare reminders on http://localhost:${PORT} · ${subs.size} phone(s)`))
