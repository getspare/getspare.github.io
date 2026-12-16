/**
 * Routines: your own patterns, like "a ₹60–90 payment around 11 on a weekday is my Rapido to the office".
 * Statements often show only a person's name (drivers and counters are paid on personal UPI IDs),
 * so these rules fill in what the bank can't.
 */
import type { AppData, Routine } from './types'
import { fromISO } from './dates'

/** Starting points you can add and edit in Settings → Routines. Nothing is applied until you add it. */
export const ROUTINE_TEMPLATES: Omit<Routine, 'id'>[] = [
  { name: 'Ride to work', category: 'transport', from: '08:30', to: '11:30', min: 40, max: 120, weekdaysOnly: true },
  { name: 'Office lunch', category: 'food', words: 'cafe, café, canteen, cafeteria', from: '12:30', to: '15:00', min: 60, max: 250, weekdaysOnly: true },
  { name: 'Ride home', category: 'transport', from: '17:30', to: '21:00', min: 40, max: 120, weekdaysOnly: true },
]

/** Only the routines you've set up yourself. */
export const routinesOf = (d: AppData): Routine[] => d.routines ?? []

const minutes = (t?: string) => {
  if (!t) return null
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}

/**
 * The first routine that fits. The amount must be in range; then either the payee's name
 * has one of the words, or the time is inside the window (time needs a statement that shows it).
 */
export function matchRoutine(rs: Routine[], t: { date: string; time?: [number, number]; amount: number; text: string; noTimeOk?: boolean }): Routine | undefined {
  const day = fromISO(t.date).getDay()
  return rs.find((r) => {
    if (r.off) return false
    if (r.weekdaysOnly && (day === 0 || day === 6)) return false
    if (r.min != null && t.amount < r.min) return false
    if (r.max != null && t.amount > r.max) return false
    const words = (r.words ?? '').split(',').map((w) => w.trim().toUpperCase()).filter(Boolean)
    const from = minutes(r.from)
    const to = minutes(r.to)
    const byName = words.length > 0 && words.some((w) => t.text.includes(w))
    let byTime = false
    if ((from != null || to != null) && t.time) {
      const at = t.time[0] * 60 + t.time[1]
      byTime = (from == null || at >= from) && (to == null || at <= to)
    } else if ((from != null || to != null) && t.noTimeOk) {
      // No time on the statement: trust the amount and weekday for payments to people.
      byTime = true
    }
    // A rule needs a name or time condition besides the amount, or it would catch everything in range.
    return byName || byTime
  })
}

export function describe(r: Routine, fmt: (n: number) => string): string {
  const parts: string[] = []
  if (r.weekdaysOnly) parts.push('Weekdays')
  if (r.from || r.to) parts.push(`${r.from ?? '00:00'}–${r.to ?? '23:59'}`)
  if (r.min != null || r.max != null) parts.push(r.min != null && r.max != null ? `${fmt(r.min)}–${fmt(r.max)}` : r.min != null ? `from ${fmt(r.min)}` : `up to ${fmt(r.max!)}`)
  if (r.words) parts.push(`${r.from || r.to ? 'or ' : ''}“${r.words.split(',')[0].trim()}”…`)
  return parts.join(' · ')
}
