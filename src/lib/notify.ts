/**
 * Notifications.
 *
 * Privacy by design: the phone works out every message itself and keeps it in a small cache
 * the service worker can read. The push server only knows *when* to nudge (times, time zone,
 * which days a bill reminder is due) and sends a bare "it's morning-reminder time" signal.
 * Amounts, names and spending never leave the phone.
 */
import type { AppData, NotifyPrefs } from './types'
import { instalments, upcoming, tomorrowAtLeast, type Snapshot } from './budget'
import { addDays, fmtDayMonth, todayISO } from './dates'
import { nudges } from './guide'

export const DEFAULT_NOTIFY: NotifyPrefs = {
  enabled: false,
  morning: true,
  morningTime: '08:30',
  evening: true,
  eveningTime: '21:00',
  bills: true,
  weekly: true,
}

export const notifyPrefs = (d: AppData): NotifyPrefs => ({ ...DEFAULT_NOTIFY, ...d.settings.notify })

/** Where the reminder server runs. Set VITE_PUSH_URL when it's hosted; locally it's port 8787. */
export const PUSH_URL: string = import.meta.env.VITE_PUSH_URL ?? 'http://localhost:8787'

const STATE_CACHE = 'spare-notify'
const STATE_KEY = '/__notify-state'

export type Support = 'ok' | 'install-first' | 'unsupported'

/** iPhone only allows web notifications once the app is added to the Home Screen. */
export function support(): Support {
  if (!('serviceWorker' in navigator) || !('Notification' in window)) {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
    return ios ? 'install-first' : 'unsupported'
  }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone
  if (ios && !standalone) return 'install-first'
  return 'ok'
}

export const permission = (): NotificationPermission | 'unsupported' => ('Notification' in window ? Notification.permission : 'unsupported')

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration()
  if (existing) return existing
  return navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js${import.meta.env.PROD ? '' : '?dev=1'}`)
}

/* ---------- Messages, written on the phone ---------- */

interface Msg {
  title: string
  body: string
}

export interface NotifyState {
  /** The day these messages were written for */
  date: string
  morning: { today: Msg; tomorrow: Msg }
  evening: Msg
  /** Keyed by the day the reminder goes out (the day before the bill) */
  bills: Record<string, Msg>
  weekly: Msg
}

export function buildState(data: AppData, s: Snapshot, fmt: (n: number) => string): NotifyState {
  const st = s.status
  const tip = nudges(data, s, fmt)[0]
  const tomorrow = tomorrowAtLeast(st)
  const loggedToday = data.expenses.some((e) => e.date === s.today)

  const evening: Msg = !loggedToday
    ? { title: 'Anything to log today?', body: `Nothing logged yet. Add today's spends so tomorrow's number is right.` }
    : st.left < 0
      ? { title: `${fmt(-st.left)} over today`, body: 'Each of the next days gets a little less. A lighter day tomorrow wins it back.' }
      : { title: `${fmt(st.left)} still free today`, body: st.tomorrow !== null ? `Stop here and every day left gets ${fmt(st.left / Math.max(1, st.daysLeft - 1))} more.` : 'Last day before payday. Nice work.' }

  const bills: Record<string, Msg> = {}
  for (const { item, date } of upcoming(data.plan, s.today, 14)) {
    const remindOn = addDays(date, -1)
    if (remindOn < s.today) continue
    const prev = bills[remindOn]
    const line = `${item.name} · ${fmt(item.amount)}`
    bills[remindOn] = prev ? { title: 'Bills due tomorrow', body: `${prev.body}\n${line}` } : { title: `${item.name} due tomorrow`, body: `${line}, on ${fmtDayMonth(date)}. It's already set aside.` }
  }

  const weekFrom = addDays(s.today, -6)
  const week = s.days.filter((d) => d.date >= weekFrom)
  const spent = data.expenses.filter((e) => e.date >= weekFrom && e.date <= s.today).reduce((a, e) => a + e.amount, 0)
  const onPlan = week.filter((d) => d.spent <= d.limit + 0.5).length

  return {
    date: s.today,
    morning: {
      today: { title: `${fmt(Math.max(0, st.limit - st.spent))} for today`, body: tip ? tip.body : 'Have a good day.' },
      tomorrow: { title: tomorrow === null ? 'Payday today' : `About ${fmt(Math.max(0, tomorrow))} for today`, body: 'Open GetSpare to see the exact number.' },
    },
    evening,
    bills,
    weekly: { title: `This week: ${fmt(spent)} spent`, body: week.length ? `${onPlan} of ${week.length} days on plan. ${tip ? tip.title + '.' : ''}` : 'Open GetSpare to see how the week went.' },
  }
}

/** Saves the latest messages where the service worker can read them, even while the app is closed. */
export async function saveState(state: NotifyState) {
  if (!('caches' in window)) return
  const c = await caches.open(STATE_CACHE)
  await c.put(STATE_KEY, new Response(JSON.stringify(state), { headers: { 'Content-Type': 'application/json' } }))
}

/* ---------- Turning it on ---------- */

const b64ToBytes = (b64: string) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Days of the month with a bill due: finished EMIs are left out, so no empty reminders. */
export function reminderDays(data: AppData): number[] {
  const today = todayISO()
  return [...new Set(data.plan.filter((p) => p.dueDay && p.kind !== 'income' && instalments(p, today)?.left !== 0).map((p) => p.dueDay!))].sort((a, b) => a - b)
}

/** Only timing goes to the server: which reminders, at what times, which days have a bill reminder. */
function schedule(prefs: NotifyPrefs, data: AppData) {
  // Due days of the month; the server reminds the day before each one.
  const billDays = reminderDays(data)
  return {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    morning: prefs.morning ? prefs.morningTime : null,
    evening: prefs.evening ? prefs.eveningTime : null,
    weekly: prefs.weekly ? 'sun 19:00' : null,
    billDays: prefs.bills ? billDays : [],
    billTime: '10:00',
  }
}

export type ServerResult = 'ok' | 'offline'

/** Asks for permission (must come from a tap) and registers reminders with the server. */
export async function enable(prefs: NotifyPrefs, data: AppData): Promise<{ permission: NotificationPermission; server: ServerResult }> {
  const p = await Notification.requestPermission()
  if (p !== 'granted') return { permission: p, server: 'offline' }
  return { permission: p, server: await syncServer(prefs, data) }
}

export async function syncServer(prefs: NotifyPrefs, data: AppData): Promise<ServerResult> {
  try {
    const reg = await registration()
    if (!('pushManager' in reg)) return 'offline'
    const keyRes = await fetch(`${PUSH_URL}/vapid-public-key`)
    if (!keyRes.ok) return 'offline'
    const { key } = (await keyRes.json()) as { key: string }
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) }))
    const res = await fetch(`${PUSH_URL}/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub.toJSON(), schedule: prefs.enabled ? schedule(prefs, data) : null }),
    })
    return res.ok ? 'ok' : 'offline'
  } catch {
    return 'offline'
  }
}

export async function disable() {
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (sub) {
      await fetch(`${PUSH_URL}/unsubscribe`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => undefined)
      await sub.unsubscribe()
    }
  } catch {
    /* nothing to undo */
  }
}

/** Shows one of the reminders right now, straight from this phone, to check they look right. */
export async function preview(kind: 'morning' | 'evening' | 'bills' | 'weekly', state: NotifyState) {
  const reg = await registration()
  const msg = kind === 'morning' ? state.morning.today : kind === 'bills' ? Object.values(state.bills)[0] ?? { title: 'No bills due soon', body: 'You’ll get a reminder the day before one is due.' } : state[kind]
  await reg.showNotification(msg.title, { body: msg.body, icon: `${import.meta.env.BASE_URL}icon-192.png`, badge: `${import.meta.env.BASE_URL}favicon.svg`, tag: `spare-${kind}`, data: { url: import.meta.env.BASE_URL } })
}

/** Asks the server to send one reminder now, to check the whole path works. */
export async function serverTest(type: 'morning' | 'evening' | 'bills' | 'weekly'): Promise<boolean> {
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (!sub) return false
    const res = await fetch(`${PUSH_URL}/test`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint, type }) })
    return res.ok
  } catch {
    return false
  }
}
