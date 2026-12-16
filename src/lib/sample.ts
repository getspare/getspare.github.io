import type { AppData, CategoryId, Expense } from './types'
import { addDays, cycleFor, eachDay, fromISO, previousCycle } from './dates'
import { closeAll } from './budget'

/** Small seeded random, so the sample looks the same every time. */
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Tpl = [weight: number, category: CategoryId, merchant: string | undefined, min: number, max: number, note?: string | string[]]

const EVERYDAY: Tpl[] = [
  [9, 'food', 'swiggy', 180, 520, ['Paneer wrap', 'Masala dosa', 'Paneer wrap', '']],
  [7, 'food', 'zomato', 280, 420, ['Chicken biryani', 'Chicken biryani', 'Butter chicken thali', '']],
  [4, 'food', 'starbucks', 290, 420, ['Cold coffee', 'Cold coffee', '']],
  [3, 'food', 'chaayos', 110, 220, ['Masala chai', '']],
  [2, 'food', 'dominos', 350, 720],
  [2, 'food', 'mcdonalds', 160, 380],
  [5, 'food', undefined, 70, 160, 'Office canteen'],
  [6, 'groceries', 'blinkit', 140, 780],
  [5, 'groceries', 'zepto', 120, 640],
  [2, 'groceries', 'instamart', 150, 520],
  [8, 'transport', 'uber', 140, 420],
  [7, 'transport', 'rapido', 50, 140],
  [3, 'transport', 'metro', 40, 80],
  [2, 'transport', 'ola', 160, 380],
  [1, 'health', 'apollo', 150, 560],
  [1, 'shopping', 'amazon', 299, 1499],
]

const WEEKEND: Tpl[] = [
  [4, 'fun', 'bookmyshow', 320, 880],
  [2, 'fun', 'pvr', 400, 900],
  [3, 'shopping', 'myntra', 599, 2199],
  [2, 'shopping', 'hm', 999, 2299],
  [2, 'groceries', 'bigbasket', 700, 1600],
  [2, 'food', 'zomato', 450, 1100, 'Dinner with friends'],
]

/** When people tend to spend at each kind of place, so the guide's habits look real. */
function usualHour(t: Tpl, r: () => number): number {
  const [, cat, m] = t
  const around = (h: number, spread = 1) => h + Math.floor(r() * (spread * 2 + 1)) - spread
  if (m === 'starbucks' || m === 'chaayos') return around(17)
  if (m === 'zomato' || m === 'dominos') return r() < 0.75 ? around(21) : around(13)
  if (m === 'swiggy' || m === 'mcdonalds') return r() < 0.5 ? around(13) : around(20)
  if (cat === 'food') return around(13)
  if (cat === 'transport') return r() < 0.5 ? around(9) : around(19)
  if (cat === 'groceries') return around(19, 2)
  return around(16, 4)
}

function pick(r: () => number, list: Tpl[]): Tpl {
  const total = list.reduce((s, t) => s + t[0], 0)
  let x = r() * total
  for (const t of list) if ((x -= t[0]) < 0) return t
  return list[0]
}

/** About six weeks of believable spending, two pay periods, credits, splits and a one-off. */
export function sampleData(today: string): AppData {
  const r = rng(27)
  const payday = 1
  const current = cycleFor(today, payday)
  const prev = previousCycle(current, payday)
  const expenses: Expense[] = []
  const nowHour = new Date().getHours()
  let n = 0

  const add = (date: string, t: Tpl, hour: number) => {
    const [, category, merchant, min, max, notes] = t
    const note = Array.isArray(notes) ? notes[Math.floor(r() * notes.length)] : notes
    const amount = Math.round((min + r() * (max - min)) / 10) * 10
    const d = fromISO(date)
    d.setHours(hour, Math.floor(r() * 60))
    expenses.push({ id: `s${n++}`, amount, date, createdAt: d.getTime(), note: note ?? '', category, merchant })
  }

  for (const date of eachDay(prev.start, today)) {
    const day = fromISO(date)
    const weekend = day.getDay() === 0 || day.getDay() === 6
    const isToday = date === today
    // Most weekdays have one or two small spends, some none; weekends run a little bigger.
    const roll = r()
    const count = isToday ? 1 : weekend ? 1 + Math.floor(r() * 3) : roll < 0.15 ? 0 : roll < 0.6 ? 1 : roll < 0.9 ? 2 : 3
    for (let i = 0; i < count; i++) {
      const t = weekend && r() < 0.3 ? pick(r, WEEKEND) : pick(r, EVERYDAY)
      const hour = Math.min(isToday ? Math.max(9, nowHour) : 23, usualHour(t, r))
      add(date, t, hour)
    }
    // Monthly subscriptions and the odd fuel stop
    if (day.getDate() === 5) add(date, [1, 'fun', 'netflix', 649, 649], 9)
    if (day.getDate() === 12) add(date, [1, 'bills', 'airtel', 399, 399], 10)
    if (day.getDate() % 15 === 3) add(date, [1, 'transport', 'indianoil', 900, 1400], 18)
  }

  let data: AppData = {
    version: 1,
    onboarded: true,
    startedOn: prev.start,
    settings: { name: '', salary: 80000, payday, currency: 'INR', rollover: 'savings', appearance: 'system' },
    plan: [
      { id: 'p1', kind: 'fixed', name: 'Rent', amount: 20000, dueDay: 1 },
      { id: 'p2', kind: 'fixed', name: 'Send home', amount: 15000, dueDay: 2 },
      { id: 'p3', kind: 'fixed', name: 'Electricity', amount: 1500, dueDay: 10 },
      { id: 'p4', kind: 'fixed', name: 'Internet', amount: 799, dueDay: 5 },
      { id: 'p5', kind: 'credit', name: 'Phone EMI', amount: 2000, dueDay: 5, total: 6, paid: 3, asOf: prev.start },
      { id: 'p6', kind: 'credit', name: 'Credit card', amount: 4000, dueDay: addDays(today, 3) > today ? fromISO(addDays(today, 3)).getDate() : 18 },
      { id: 'p7', kind: 'saving', name: 'Emergency fund', amount: 8000 },
      { id: 'p8', kind: 'saving', name: 'Investments', amount: 4000 },
    ],
    expenses,
    oneOffs: [{ id: 'o1', name: 'Wedding gift', amount: 3000, date: addDays(current.start, Math.min(5, current.days - 1)) > today ? current.start : addDays(current.start, 5), type: 'expense' }],
    splits: [
      { id: 'x1', friend: 'Rahul', amount: 450, note: 'Goa cab', date: addDays(today, -3) < current.start ? current.start : addDays(today, -3), payBy: current.end },
      { id: 'x3', friend: 'Aman', amount: 1800, note: 'Concert tickets', date: addDays(today, -1) < current.start ? current.start : addDays(today, -1), payBy: cycleFor(addDays(current.end, 1), payday).end },
      { id: 'x2', friend: 'Priya', amount: 1200, note: 'Movie night', date: addDays(today, -10) < current.start ? current.start : addDays(today, -10), settledOn: addDays(today, -2) < current.start ? current.start : addDays(today, -2) },
    ],
    closes: [],
  }
  data = closeAll(data, today, 'savings')
  return data
}
