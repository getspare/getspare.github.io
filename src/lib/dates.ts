import type { Cycle } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function todayISO(): string {
  return toISO(new Date())
}

export function addDays(iso: string, n: number): string {
  const d = fromISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

/** Whole days from a to b (b − a). */
export function diffDays(a: string, b: string): number {
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86_400_000)
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate()
}

/** How many times a monthly due day falls after `after` and on or before `upTo`. */
export function countDueDays(dueDay: number, after: string, upTo: string): number {
  if (upTo <= after) return 0
  const a = fromISO(after)
  let y = a.getFullYear()
  let m = a.getMonth()
  let n = 0
  for (let guard = 0; guard < 600; guard++) {
    const d = paydayIn(y, m, dueDay)
    if (d > upTo) break
    if (d > after) n++
    m++
    if (m > 11) {
      m = 0
      y++
    }
  }
  return n
}

/** The nth due date after `after` (n ≥ 1). */
export function nthDueDay(dueDay: number, after: string, n: number): string {
  const a = fromISO(after)
  let y = a.getFullYear()
  let m = a.getMonth()
  let found = 0
  for (let guard = 0; guard < 600; guard++) {
    const d = paydayIn(y, m, dueDay)
    if (d > after && ++found === n) return d
    m++
    if (m > 11) {
      m = 0
      y++
    }
  }
  return after
}

export function paydayIn(year: number, monthIndex: number, payday: number): string {
  const day = Math.min(payday, daysInMonth(year, monthIndex))
  return toISO(new Date(year, monthIndex, day))
}

/** The payday-to-payday budget period that contains `iso`. */
export function cycleFor(iso: string, payday: number): Cycle {
  const d = fromISO(iso)
  let y = d.getFullYear()
  let m = d.getMonth()
  let start = paydayIn(y, m, payday)
  if (iso < start) {
    m -= 1
    if (m < 0) {
      m = 11
      y -= 1
    }
    start = paydayIn(y, m, payday)
  }
  let ny = y
  let nm = m + 1
  if (nm > 11) {
    nm = 0
    ny += 1
  }
  const end = addDays(paydayIn(ny, nm, payday), -1)
  return { start, end, days: diffDays(start, end) + 1 }
}

export function previousCycle(c: Cycle, payday: number): Cycle {
  return cycleFor(addDays(c.start, -1), payday)
}

export function eachDay(start: string, end: string): string[] {
  const out: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

const weekdayShort = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })
const weekdayLong = new Intl.DateTimeFormat('en-GB', { weekday: 'long' })
const dayMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const fullDate = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

export const fmtWeekday = (iso: string) => weekdayShort.format(fromISO(iso))
export const fmtWeekdayLong = (iso: string) => weekdayLong.format(fromISO(iso))
export const fmtDayMonth = (iso: string) => dayMonth.format(fromISO(iso))
export const fmtFullDate = (iso: string) => fullDate.format(fromISO(iso))

/** "Today", "Yesterday", or "Mon, 14 Dec" */
export function fmtRelativeDay(iso: string, today: string): string {
  const diff = diffDays(iso, today)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  if (diff > 1 && diff < 7) return fmtWeekdayLong(iso)
  return `${fmtWeekday(iso)}, ${fmtDayMonth(iso)}`
}

export function fmtTime(ts: number): string {
  return new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).format(ts)
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}
