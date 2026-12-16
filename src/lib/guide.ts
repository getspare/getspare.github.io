/**
 * GetSpare's money guide. Everything runs on the device from the user's own history:
 * it learns favourite places and orders, spots cheaper habits they already have,
 * and turns that into plain advice. It says less while it's still learning.
 */
import type { AppData, CategoryId, Challenge, Expense } from './types'
import type { Snapshot } from './budget'
import { addDays, diffDays, fromISO, fmtWeekdayLong } from './dates'
import { merchant, MERCHANTS, type Merchant } from './merchants'
import { category } from './categories'

const DISCRETIONARY: CategoryId[] = ['food', 'fun', 'shopping', 'groceries', 'transport']
const QUICK_COMMERCE = new Set(['blinkit', 'zepto', 'instamart', 'flipkartminutes', 'amazonnow', 'bbnow'])
const DELIVERY = new Set(['zomato', 'swiggy', 'eatsure', 'dominos', 'pizzahut'])
const RIDE_PREMIUM = new Set(['uber', 'ola'])
const RIDE_BUDGET = new Set(['rapido', 'nammayatri', 'metro', 'yulu'])
const SUBSCRIPTIONS = new Set(['netflix', 'primevideo', 'hotstar', 'spotify', 'youtube', 'sonyliv', 'icloud', 'googleone', 'tataplay'])
const WEEKS_PER_MONTH = 4.33

/* ---------- Learning ---------- */

export type Stage = 'learning' | 'growing' | 'confident'

export interface Learning {
  stage: Stage
  days: number
  spends: number
  /** What the guide can say about itself, in one line */
  label: string
}

export function learning(expenses: Expense[], today: string): Learning {
  if (!expenses.length) return { stage: 'learning', days: 0, spends: 0, label: 'Log a few spends and I’ll start learning your habits.' }
  const first = expenses.reduce((a, e) => (e.date < a ? e.date : a), today)
  const days = diffDays(first, today) + 1
  const spends = expenses.length
  if (days < 7 || spends < 10) return { stage: 'learning', days, spends, label: `Still learning: day ${days}, ${spends} spends so far. Tips get sharper after a week.` }
  if (days < 30) return { stage: 'growing', days, spends, label: `Getting to know you: ${days} days, ${spends} spends. Full picture after a month.` }
  return { stage: 'confident', days, spends, label: `Based on ${days} days and ${spends} spends.` }
}

/* ---------- Habits ---------- */

export interface Habit {
  key: string
  label: string
  merchant?: Merchant
  category: CategoryId
  count: number
  avg: number
  /** Times per week over the period looked at */
  perWeek: number
  /** What they usually get there, from their notes, like "Biryani" */
  favourite?: string
  /** Hour of day they usually spend here */
  hour: number
  /** Day of week they spend here most, when there's a clear one */
  weekday?: number
}

const normalise = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
const keyOf = (e: Expense) => (e.merchant ? `m:${e.merchant}` : e.note ? `n:${normalise(e.note)}` : null)

/** Places and things bought more than once in the last 60 days, most frequent first. */
export function habits(expenses: Expense[], today: string, exclude?: string): Habit[] {
  const from = addDays(today, -59)
  const recent = expenses.filter((e) => e.date >= from && e.date <= today && e.id !== exclude && !e.split)
  if (!recent.length) return []
  const firstDate = recent.reduce((a, e) => (e.date < a ? e.date : a), today)
  const weeks = Math.max(1, (diffDays(firstDate, today) + 1) / 7)

  const groups = new Map<string, Expense[]>()
  for (const e of recent) {
    const k = keyOf(e)
    if (k) groups.set(k, [...(groups.get(k) ?? []), e])
  }

  const out: Habit[] = []
  for (const [key, list] of groups) {
    if (list.length < 2) continue
    const m = list[0].merchant ? merchant(list[0].merchant) : undefined
    const notes = new Map<string, number>()
    const hours = new Array(24).fill(0)
    const days = new Array(7).fill(0)
    for (const e of list) {
      if (e.merchant && e.note) notes.set(e.note.trim(), (notes.get(e.note.trim()) ?? 0) + 1)
      hours[new Date(e.createdAt).getHours()]++
      days[fromISO(e.date).getDay()]++
    }
    const fav = [...notes.entries()].sort((a, b) => b[1] - a[1])[0]
    const topDay = days.indexOf(Math.max(...days))
    out.push({
      key,
      label: m?.name ?? list[0].note.trim(),
      merchant: m,
      category: list[0].category,
      count: list.length,
      avg: list.reduce((s, e) => s + e.amount, 0) / list.length,
      perWeek: list.length / weeks,
      favourite: fav && fav[1] >= 2 ? fav[0] : undefined,
      // Busiest three-hour window, so a few lunch orders don't outvote a spread of dinner ones.
      hour: (() => {
        const w = hours.map((_, h) => hours[(h + 23) % 24] + hours[h] + hours[(h + 1) % 24])
        return w.indexOf(Math.max(...w))
      })(),
      weekday: days[topDay] >= Math.max(3, list.length * 0.4) ? topDay : undefined,
    })
  }
  return out.sort((a, b) => b.count - a.count)
}

export function habitFor(e: Expense, hs: Habit[]): Habit | undefined {
  const k = keyOf(e)
  return k ? hs.find((h) => h.key === k) : undefined
}

/** A cheaper habit the user already has in the same category, if there's a meaningful gap. */
function cheaperThan(h: Habit, hs: Habit[], taken?: Set<string>): Habit | undefined {
  // Same category, about the same time of day (a lunch for a lunch, a coffee for a coffee), meaningfully cheaper.
  return hs
    .filter((x) => x.key !== h.key && !taken?.has(x.key) && x.category === h.category && x.avg <= h.avg * 0.7 && x.count >= 2 && Math.abs(x.hour - h.hour) <= 3)
    .sort((a, b) => b.count - a.count)[0]
}

const hourLabel = (h: number) => (h < 11 ? 'morning' : h < 16 ? 'lunchtime' : h < 19 ? 'evening' : 'night')

/* ---------- Nudges ---------- */

export type Tone = 'good' | 'warn' | 'tip' | 'treat'

export interface Nudge {
  id: string
  tone: Tone
  title: string
  body: string
  /** Money it saves (per month) or frees up, shown big on the card */
  impact?: { amount: number; label: string }
  merchant?: Merchant
  /** Higher shows first */
  score: number
}

type Fmt = (n: number) => string

/** Ways to save, each with a monthly amount, worked out from the user's own habits. */
export function savings(data: AppData, s: Snapshot, fmt: Fmt): Nudge[] {
  const hs = habits(data.expenses, s.today)
  const out: Nudge[] = []
  const used = new Set<string>()
  const alternatives = new Set<string>()

  // 1. A cheaper version of something they already do. Each cheaper option is suggested once,
  //    so the savings don't count the same meals twice.
  for (const h of hs) {
    if (h.perWeek < 0.7 || !DISCRETIONARY.includes(h.category)) continue
    const c = cheaperThan(h, hs, alternatives)
    if (!c || used.has(h.key)) continue
    alternatives.add(c.key)
    const swapsPerWeek = Math.max(1, Math.round(h.perWeek / 2))
    const monthly = swapsPerWeek * WEEKS_PER_MONTH * (h.avg - c.avg)
    if (monthly < 200) continue
    used.add(h.key)
    out.push({
      id: `swap-${h.key}`,
      tone: 'tip',
      title: `${c.label} instead of ${h.label}`,
      body: `${h.label} costs you about ${fmt(h.avg)} a time, ${c.label} about ${fmt(c.avg)}. Swap ${swapsPerWeek === 1 ? 'once' : `${swapsPerWeek} times`} a week.`,
      impact: { amount: monthly, label: 'a month' },
      merchant: h.merchant,
      score: 50 + monthly / 50,
    })
  }

  // 2. Food delivery habit with nothing cheaper on record: cook or carry one of those meals
  const delivery = hs.filter((h) => h.merchant && DELIVERY.has(h.merchant.id))
  const perWeek = delivery.reduce((a, h) => a + h.perWeek, 0)
  if (perWeek >= 2) {
    const avg = delivery.reduce((a, h) => a + h.avg * h.perWeek, 0) / perWeek
    const monthly = WEEKS_PER_MONTH * avg * 0.6 // a home meal still costs something; count 60% of the order as saved
    out.push({
      id: 'cook',
      tone: 'tip',
      title: 'Cook one delivery meal a week',
      body: `You order food about ${Math.round(perWeek)} times a week at around ${fmt(avg)}. Making just one of those at home keeps most of that money.`,
      impact: { amount: monthly, label: 'a month' },
      merchant: delivery[0].merchant,
      score: 45 + monthly / 60,
    })
  }

  // 3. Short premium rides when they already use a budget option
  const premium = hs.filter((h) => h.merchant && RIDE_PREMIUM.has(h.merchant.id))
  const budget = hs.filter((h) => h.merchant && RIDE_BUDGET.has(h.merchant.id))
  if (premium.length && budget.length) {
    const p = premium[0]
    const b = budget.sort((x, y) => y.count - x.count)[0]
    const monthly = Math.max(1, Math.round(p.perWeek / 2)) * WEEKS_PER_MONTH * (p.avg - b.avg)
    if (monthly > 200 && !used.has(p.key)) {
      out.push({
        id: 'rides',
        tone: 'tip',
        title: `${b.label} for the short trips`,
        body: `Your ${p.label} rides average ${fmt(p.avg)}, ${b.label} ${fmt(b.avg)}. Use ${b.label} for half of them, keep ${p.label} for late nights and rain.`,
        impact: { amount: monthly, label: 'a month' },
        merchant: p.merchant,
        score: 40 + monthly / 60,
      })
    }
  }

  // 4. Lots of small quick-commerce baskets
  const since = addDays(s.today, -29)
  const small = data.expenses.filter((e) => e.date >= since && e.merchant && QUICK_COMMERCE.has(e.merchant) && e.amount < 300)
  if (small.length >= 4) {
    const total = small.reduce((a, e) => a + e.amount, 0)
    out.push({
      id: 'baskets',
      tone: 'tip',
      title: 'Fewer, bigger grocery orders',
      body: `${small.length} small quick-delivery orders this month (${fmt(total)} in all). Each one tempts an extra item and often a fee. Plan one weekly order instead.`,
      impact: { amount: total * 0.15, label: 'a month' },
      merchant: merchant(small[0].merchant),
      score: 30 + small.length,
    })
  }

  // 5. Several streaming subscriptions
  const subs = new Map<string, number>()
  for (const e of data.expenses.filter((e) => e.date >= addDays(s.today, -45) && e.merchant && SUBSCRIPTIONS.has(e.merchant))) subs.set(e.merchant!, e.amount)
  if (subs.size >= 2) {
    const total = [...subs.values()].reduce((a, b) => a + b, 0)
    const cheapest = Math.min(...subs.values())
    const names = [...subs.keys()].map((id) => merchant(id)?.name).join(', ')
    out.push({
      id: 'subs',
      tone: 'tip',
      title: `${subs.size} subscriptions, ${fmt(total)} a month`,
      body: `${names}. Pause the one you watch least and rotate: one service a month is usually enough.`,
      impact: { amount: cheapest, label: 'a month' },
      score: 35,
    })
  }

  return out.sort((a, b) => b.score - a.score).slice(0, 4)
}

/** Advice about today and this month, most important first. */
export function nudges(data: AppData, s: Snapshot, fmt: Fmt, now = new Date()): Nudge[] {
  const out: Nudge[] = []
  const st = s.status
  const hs = habits(data.expenses, s.today)
  const fav = hs.filter((h) => DISCRETIONARY.includes(h.category) && h.category !== 'transport').sort((a, b) => b.count - a.count)[0]
  const big = hs.filter((h) => ['food', 'fun', 'shopping'].includes(h.category) && h.perWeek >= 0.7).sort((a, b) => b.avg * b.perWeek - a.avg * a.perWeek)[0]
  const daysAfter = Math.max(1, st.daysLeft - 1)

  // Over today: a concrete way back
  if (st.left < -0.5 && st.tomorrow !== null) {
    const over = -st.left
    const plan = big ? Math.ceil(over / big.avg) : 0
    out.push({
      id: 'recover',
      tone: 'warn',
      title: `${fmt(over)} over today`,
      body:
        big && plan <= 3
          ? `Skip ${plan === 1 ? 'one' : plan} ${big.label} ${plan === 1 ? 'order' : 'orders'} this week (usually ${fmt(big.avg)}) and you've won it back. Or do nothing and each of the next ${daysAfter} days gets ${fmt(over / daysAfter)} less.`
          : `Each of the next ${daysAfter} days gets ${fmt(over / daysAfter)} less. A no-spend day tomorrow fixes it faster.`,
      score: 100,
    })
  }

  // Month heading short
  if (s.daysElapsed >= 5 && s.projectedLeftover < -s.breakdown.spendable * 0.03) {
    const fix = Math.max(0, s.remaining / Math.max(1, st.daysLeft))
    out.push({
      id: 'pace',
      tone: 'warn',
      title: 'This month is running hot',
      body: `At this pace you'll be ${fmt(-s.projectedLeftover)} short by payday. Keep days to about ${fmt(fix)} and you'll land exactly on plan${big ? `. ${big.label} is your biggest habit at about ${fmt(big.avg * big.perWeek * WEEKS_PER_MONTH)} a month` : ''}.`,
      score: 80,
    })
  }

  // Ahead of plan: permission to enjoy something they like
  if (s.daysElapsed >= 5 && s.projectedLeftover > s.breakdown.spendable * 0.08 && fav && st.left >= fav.avg) {
    const thing = fav.favourite ? `${fav.favourite} from ${fav.label}` : fav.label
    out.push({
      id: 'treat',
      tone: 'treat',
      title: 'You’ve earned a treat',
      body: `You're on pace to finish ${fmt(s.projectedLeftover)} ahead. ${thing} (about ${fmt(fav.avg)}) fits in today and you'd still end the month ahead.`,
      merchant: fav.merchant,
      score: 70,
    })
  }

  // Room left today, late in the day: bank it
  const hour = now.getHours()
  if (st.left > 0.5 && st.tomorrow !== null && hour >= 19 && st.spent > 0) {
    out.push({
      id: 'bank',
      tone: 'good',
      title: `${fmt(st.left)} still free today`,
      body: `Stop here and every one of the next ${daysAfter} days gets ${fmt(st.left / daysAfter)} more. That's how small days turn into a treat on the weekend.`,
      impact: { amount: st.left / daysAfter, label: 'more a day' },
      score: 60,
    })
  }

  // Usual time for a usual habit
  const usual = hs.find((h) => h.weekday === now.getDay() && Math.abs(h.hour - hour) <= 3 && h.avg > 0 && DISCRETIONARY.includes(h.category))
  if (usual && st.left > 0) {
    const fits = st.left >= usual.avg
    out.push({
      id: 'usual',
      tone: fits ? 'good' : 'tip',
      title: `${fmtWeekdayLong(s.today)} ${hourLabel(usual.hour)}, ${usual.label} time?`,
      body: fits
        ? `You usually spend about ${fmt(usual.avg)} at ${usual.label} around now. Today has ${fmt(st.left)} left, so it fits.`
        : `You usually spend about ${fmt(usual.avg)} at ${usual.label} around now, but only ${fmt(st.left)} is left today. Something under ${fmt(st.left)} keeps you on track.`,
      merchant: usual.merchant,
      score: 55,
    })
  }

  // Weekends cost far more than weekdays
  const wk = weekendRatio(data.expenses, s.today)
  if (wk && wk.ratio >= 1.6) {
    out.push({
      id: 'weekend',
      tone: 'tip',
      title: `Weekends cost ${wk.ratio.toFixed(1)}× more`,
      body: `You average ${fmt(wk.weekend)} on a weekend day and ${fmt(wk.weekday)} on a weekday. Keeping weekdays a little lighter makes room for it without going over.`,
      score: 30,
    })
  }

  // Streak
  if (s.streak >= 3) {
    out.push({ id: 'streak', tone: 'good', title: `${s.streak} days on plan`, body: `Every day you stay under, the days after get a little more. Keep the streak going.`, score: 25 + s.streak })
  }

  return out.sort((a, b) => b.score - a.score)
}

function weekendRatio(expenses: Expense[], today: string) {
  const from = addDays(today, -41)
  let we = 0
  let wd = 0
  let weDays = 0
  let wdDays = 0
  for (let d = from; d < today; d = addDays(d, 1)) {
    const day = fromISO(d).getDay()
    if (day === 0 || day === 6) weDays++
    else wdDays++
  }
  for (const e of expenses) {
    if (e.date < from || e.date >= today) continue
    const day = fromISO(e.date).getDay()
    if (day === 0 || day === 6) we += e.amount
    else wd += e.amount
  }
  if (weDays < 4 || wdDays < 10 || !wd) return null
  const weekend = we / weDays
  const weekday = wd / wdDays
  return { ratio: weekend / weekday, weekend, weekday }
}

/* ---------- Today's food plan ---------- */

export interface MealPlan {
  meals: string[]
  perMeal: number
  /** Things they already like that fit in the per-meal budget */
  fits: Habit[]
  /** One favourite that's over the per-meal budget but fits if the other meals stay light */
  stretch?: { habit: Habit; others: number }
  /** Daily boost for the rest of the month if they stay at or under the per-meal amount */
  note: string
}

export function mealPlan(data: AppData, s: Snapshot, fmt: Fmt, now = new Date()): MealPlan | null {
  const hour = now.getHours()
  if (hour >= 22 || s.status.left <= 0) return null
  const meals = hour < 10 ? ['breakfast', 'lunch', 'dinner'] : hour < 15 ? ['lunch', 'dinner'] : ['dinner']
  // Leave a little of today's room for things that aren't food.
  const foodRoom = s.status.left * 0.8
  const perMeal = foodRoom / meals.length
  const food = habits(data.expenses, s.today).filter((h) => h.category === 'food')
  const fits = food.filter((h) => h.avg <= perMeal).sort((a, b) => b.count - a.count).slice(0, 3)
  const pricier = food.filter((h) => h.avg > perMeal && h.avg <= foodRoom).sort((a, b) => b.count - a.count)[0]
  const stretch = pricier && meals.length > 1 ? { habit: pricier, others: (foodRoom - pricier.avg) / (meals.length - 1) } : undefined
  const left = meals.length === 1 ? 'Dinner' : meals.map((m, i) => (i ? m : m[0].toUpperCase() + m.slice(1))).join(' and ')
  return {
    meals,
    perMeal,
    fits,
    stretch,
    note: `${left} left today: about ${fmt(perMeal)} ${meals.length > 1 ? 'each' : ''} keeps you on plan.`,
  }
}

/* ---------- Right after a spend ---------- */

export interface Feedback {
  tone: Tone
  title: string
  lines: string[]
  merchant?: Merchant
}

/** A short reaction to a spend that was just logged, in the guide's voice. */
export function feedbackFor(e: Expense, data: AppData, s: Snapshot, fmt: Fmt): Feedback {
  const hs = habits(data.expenses, s.today, e.id)
  const h = habitFor(e, hs)
  const m = merchant(e.merchant)
  const name = m?.name ?? (e.note || category(e.category).label)
  const lines: string[] = []
  let tone: Tone = 'good'

  if (h && h.count >= 2) {
    const diff = e.amount - h.avg
    if (diff > h.avg * 0.25) {
      lines.push(`${fmt(diff)} more than your usual ${fmt(h.avg)} at ${name}.`)
      tone = 'tip'
    } else if (diff < -h.avg * 0.2) lines.push(`${fmt(-diff)} less than your usual ${name} spend. Nice.`)
    else lines.push(`About your usual at ${name}.`)
    const c = cheaperThan(h, hs)
    if (c && e.amount > c.avg) lines.push(`${c.label} usually costs you ${fmt(c.avg)}. Picking it next time keeps ${fmt(e.amount - c.avg)}.`)
  } else if (m) {
    lines.push(`First time I've seen ${name} lately. I'll learn what you usually spend here.`)
  }

  const st = s.status
  if (e.date === s.today) {
    if (st.left < -0.5) {
      tone = 'warn'
      const daysAfter = Math.max(1, st.daysLeft - 1)
      lines.push(`That takes you ${fmt(-st.left)} over today, so each of the next ${daysAfter} days gets ${fmt(-st.left / daysAfter)} less. A lighter day tomorrow wins it back.`)
    } else {
      lines.push(`${fmt(st.left)} still free today.`)
    }
  }

  const title = tone === 'warn' ? 'Heads up' : tone === 'tip' ? 'Worth knowing' : 'Logged'
  return { tone, title, lines: lines.slice(0, 3), merchant: m }
}

/** Popular brands in a category, for suggestions when there's no history yet. */
export const popular = (c: CategoryId) => MERCHANTS.filter((m) => m.category === c).slice(0, 3)

/* ============================================================
   Deeper guidance: score, 50/30/20, debt-free dates, challenges
   ============================================================ */

export interface ScorePart {
  label: string
  points: number
  max: number
  note: string
}

export interface MoneyScore {
  score: number
  label: string
  parts: ScorePart[]
}

/**
 * A 0–100 money health score from four things anyone can improve:
 * staying on plan, saving, monthly pace and how much goes to debt.
 */
export function moneyScore(_data: AppData, s: Snapshot): MoneyScore {
  const b = s.breakdown
  const income = Math.max(1, b.salary + b.extraIncome)

  const recent = s.days.filter((d) => d.date < s.today).slice(-14)
  const onPlan = recent.length ? recent.filter((d) => d.spent <= d.limit + 0.5).length / recent.length : 1
  const planPts = Math.round(onPlan * 35)

  const rate = b.saving / income
  const savePts = Math.round(Math.min(1, rate / 0.2) * 25)

  const pace = s.projectedLeftover >= 0 ? 1 : Math.max(0, 1 + s.projectedLeftover / Math.max(1, b.spendable * 0.25))
  const pacePts = Math.round(pace * 20)

  const debt = b.credit / income
  const debtPts = Math.round(Math.max(0, Math.min(1, (0.4 - debt) / 0.3)) * 20)

  const score = planPts + savePts + pacePts + debtPts
  const pct = (n: number) => `${Math.round(n * 100)}%`
  return {
    score,
    label: score >= 80 ? 'Excellent' : score >= 65 ? 'Good' : score >= 50 ? 'Fair' : 'Needs care',
    parts: [
      { label: 'On-plan days', points: planPts, max: 35, note: recent.length ? `${Math.round(onPlan * recent.length)} of the last ${recent.length} days within your limit` : 'Starts counting after your first day' },
      { label: 'Saving', points: savePts, max: 25, note: `You save ${pct(rate)} of income. 20% is a strong target.` },
      { label: 'Monthly pace', points: pacePts, max: 20, note: s.projectedLeftover >= 0 ? 'On track to finish the month within budget' : `Heading ${Math.round(-s.projectedLeftover).toLocaleString('en-IN')} short at this pace` },
      { label: 'Debt load', points: debtPts, max: 20, note: `${pct(debt)} of income goes to credits and EMIs. Under 10% is healthy.` },
    ],
  }
}

export interface Bucket {
  label: 'Needs' | 'Wants' | 'Savings'
  amount: number
  pct: number
  target: number
  verdict: string
}

/** Their real month against the 50/30/20 rule: needs, wants, savings. */
export function rule503020(_data: AppData, s: Snapshot, fmt: (n: number) => string): Bucket[] {
  const b = s.breakdown
  const income = Math.max(1, b.salary + b.extraIncome)
  const needs = b.fixed + b.credit
  // Wants: what this month's day-to-day spending is heading for, plus one-offs and splits.
  const wants = Math.max(0, (s.avgDaily * s.cycle.days) / (b.prorate || 1)) + b.oneOffOut + b.owed
  const savings = Math.max(0, income - needs - wants)
  const row = (label: Bucket['label'], amount: number, target: number): Bucket => {
    const pct = amount / income
    const diff = pct - target
    const verdict =
      label === 'Savings'
        ? diff >= -0.02
          ? 'On target. Keep it up.'
          : `About ${fmt((target - pct) * income)} a month short of 20%.`
        : diff <= 0.02
          ? 'Within the guideline.'
          : `${fmt(diff * income)} a month above the guideline.`
    return { label, amount, pct, target, verdict }
  }
  return [row('Needs', needs, 0.5), row('Wants', wants, 0.3), row('Savings', savings, 0.2)]
}

export interface DebtFree {
  name: string
  amount: number
  left: number
  last: string | null
  /** Months until the last instalment */
  months: number | null
}

/** When each instalment credit ends, and how much it frees up. */
export function debtFree(data: AppData, today: string): DebtFree[] {
  const out: DebtFree[] = []
  for (const p of data.plan) {
    if (p.kind !== 'credit' || !p.total) continue
    const asOf = p.asOf ?? today
    const base = Math.min(p.paid ?? 0, p.total)
    const passed = p.dueDay ? countDue(p.dueDay, asOf, today) : 0
    const left = Math.max(0, p.total - base - passed)
    if (left === 0) continue
    const last = p.dueDay ? nthDue(p.dueDay, asOf, p.total - base) : null
    out.push({ name: p.name, amount: p.amount, left, last, months: last ? Math.max(0, Math.round(diffDays(today, last) / 30.4)) : null })
  }
  return out.sort((a, b) => (a.last ?? '9') < (b.last ?? '9') ? -1 : 1)
}

// Local copies to avoid a cycle with budget.ts helpers.
function countDue(dueDay: number, after: string, upTo: string): number {
  let n = 0
  for (let d = addDays(after, 1); d <= upTo; d = addDays(d, 1)) {
    const dt = fromISO(d)
    const dim = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate()
    if (dt.getDate() === Math.min(dueDay, dim)) n++
  }
  return n
}
function nthDue(dueDay: number, after: string, n: number): string {
  let found = 0
  for (let d = addDays(after, 1), guard = 0; guard < 2000; d = addDays(d, 1), guard++) {
    const dt = fromISO(d)
    const dim = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate()
    if (dt.getDate() === Math.min(dueDay, dim) && ++found === n) return d
  }
  return after
}

/* ---------- Challenges ---------- */


export interface ChallengeIdea {
  kind: Challenge['kind']
  title: string
  body: string
  days: number
  merchant?: string
  /** Rough money it keeps */
  saves: number
}

export function challengeIdeas(data: AppData, s: Snapshot, fmt: (n: number) => string): ChallengeIdea[] {
  const hs = habits(data.expenses, s.today)
  const out: ChallengeIdea[] = []
  const delivery = hs.filter((h) => h.merchant && (DELIVERY.has(h.merchant.id) || QUICK_COMMERCE.has(h.merchant.id) || h.merchant.id === 'starbucks')).sort((a, b) => b.avg * b.perWeek - a.avg * a.perWeek)[0]
  if (delivery?.merchant) {
    out.push({
      kind: 'skip-merchant',
      title: `A week without ${delivery.label}`,
      body: `You usually go ${delivery.perWeek.toFixed(1)}× a week at about ${fmt(delivery.avg)}.`,
      days: 7,
      merchant: delivery.merchant.id,
      saves: delivery.avg * delivery.perWeek,
    })
  }
  out.push({ kind: 'no-spend-day', title: 'One no-spend day', body: 'Spend nothing for a whole day. Tomorrow works.', days: 1, saves: s.baseline })
  out.push({ kind: 'on-plan-week', title: 'Five on-plan days', body: 'Stay within your daily limit on 5 of the next 7 days.', days: 7, saves: s.baseline * 0.5 * 5 })
  const active = new Set((data.challenges ?? []).map((c) => c.kind + (c.merchant ?? '')))
  return out.filter((i) => !active.has(i.kind + (i.merchant ?? '')))
}

export interface ChallengeStatus {
  c: Challenge
  title: string
  progress: string
  /** 0–1 */
  fraction: number
  state: 'active' | 'won' | 'lost'
}

export function challengeStatus(c: Challenge, data: AppData, s: Snapshot): ChallengeStatus {
  const total = diffDays(c.start, c.end) + 1
  const elapsed = Math.max(0, Math.min(total, diffDays(c.start, s.today) + 1))
  const inRange = data.expenses.filter((e) => e.date >= c.start && e.date <= c.end)
  const finished = s.today > c.end
  if (c.kind === 'skip-merchant') {
    const name = merchant(c.merchant)?.name ?? 'it'
    const slips = inRange.filter((e) => e.merchant === c.merchant).length
    const state = slips > 0 ? 'lost' : finished ? 'won' : 'active'
    return { c, title: `A week without ${name}`, progress: slips ? `Ordered ${slips}× · try again?` : finished ? 'Done! A whole week.' : `Day ${elapsed} of ${total} · no ${name} yet`, fraction: elapsed / total, state }
  }
  if (c.kind === 'no-spend-day') {
    const spent = inRange.reduce((a, e) => a + e.amount, 0)
    const state = spent > 0 ? 'lost' : finished ? 'won' : 'active'
    return { c, title: 'One no-spend day', progress: spent > 0 ? 'Something got logged · try another day' : finished ? 'Done! Nothing spent.' : s.today < c.start ? `Starts ${fmtWeekdayLong(c.start)}` : 'Today · nothing spent so far', fraction: finished || spent > 0 ? 1 : s.today < c.start ? 0 : 0.5, state }
  }
  const days = s.days.filter((d) => d.date >= c.start && d.date <= c.end && d.date < s.today)
  const good = days.filter((d) => d.spent <= d.limit + 0.5).length
  const bad = days.length - good
  const state = good >= 5 ? 'won' : bad > total - 5 ? 'lost' : finished ? 'lost' : 'active'
  return { c, title: 'Five on-plan days', progress: state === 'won' ? 'Done! 5 days on plan.' : `${good} of 5 on-plan days · ${Math.max(0, total - elapsed)} days left`, fraction: Math.min(1, good / 5), state }
}
