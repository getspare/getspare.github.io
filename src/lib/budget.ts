import type { AppData, Cycle, CycleClose, Expense, PlanItem, PlanKind } from './types'
import { addDays, countDueDays, cycleFor, diffDays, eachDay, fmtWeekdayLong, fromISO, nthDueDay, previousCycle } from './dates'
import { CATEGORIES } from './categories'
import { merchant } from './merchants'
import { budgetExpenses, reservedIn } from './splits'

export const sumKind = (plan: PlanItem[], kind: PlanKind) =>
  plan.filter((p) => p.kind === kind).reduce((s, p) => s + p.amount, 0)

export interface Instalments {
  paid: number
  total: number
  left: number
  /** Date of the final instalment, when a due day is set */
  last: string | null
  /** Date of the next instalment, when a due day is set */
  next: string | null
}

/** Where an instalment credit stands on `on`, counting each due day that has passed as paid. */
export function instalments(item: PlanItem, on: string): Instalments | null {
  if (!item.total) return null
  const asOf = item.asOf ?? on
  const base = Math.min(item.paid ?? 0, item.total)
  // Before the day the count was entered, take back the instalments due since then.
  const auto = !item.dueDay ? 0 : on >= asOf ? countDueDays(item.dueDay, asOf, on) : -countDueDays(item.dueDay, on, asOf)
  const paid = Math.max(0, Math.min(item.total, base + auto))
  const left = item.total - paid
  const remainingFromAsOf = item.total - base
  return {
    paid,
    total: item.total,
    left,
    last: item.dueDay && remainingFromAsOf > 0 ? nthDueDay(item.dueDay, asOf, remainingFromAsOf) : null,
    next: item.dueDay && left > 0 ? nthDueDay(item.dueDay, on, 1) : null,
  }
}

/** An instalment credit stops counting once its last instalment was before this period. */
export function activeIn(item: PlanItem, cycle: Cycle): boolean {
  const i = instalments(item, addDays(cycle.start, -1))
  return !i || i.left > 0
}

export interface Breakdown {
  salary: number
  extraIncome: number
  fixed: number
  credit: number
  saving: number
  oneOffIn: number
  oneOffOut: number
  /** Owed to friends that you chose to set aside from this period's budget */
  owed: number
  /** Paid above the plan this period (a bigger bill, rent that went up): counts against the budget */
  overpaid: number
  carryIn: number
  income: number
  committed: number
  spendable: number
  /** Share of the regular monthly money counted this period: below 1 only in the first, part-month period */
  prorate: number
}

/**
 * The first period starts the day the user signed up, not on the last payday,
 * because nothing was logged before then.
 */
export function effectiveCycle(data: AppData, cycle: Cycle): Cycle {
  if (data.startedOn > cycle.start && data.startedOn <= cycle.end) {
    return { start: data.startedOn, end: cycle.end, days: diffDays(data.startedOn, cycle.end) + 1 }
  }
  return cycle
}

/**
 * Money free to spend in a budget period:
 * salary + other income + one-off income + carried over
 * − fixed − credit payments − savings − one-off bills
 */
export function breakdown(data: AppData, cycle: Cycle): Breakdown {
  const { plan, oneOffs, closes, settings } = data
  const prev = previousCycle(cycle, settings.payday)
  const before = closes.find((c) => c.start === prev.start)
  const inCycle = oneOffs.filter((o) => o.date >= cycle.start && o.date <= cycle.end)
  const salary = settings.salary
  const extraIncome = sumKind(plan, 'income')
  const fixed = sumKind(plan, 'fixed')
  const credit = plan.filter((p) => p.kind === 'credit' && activeIn(p, cycle)).reduce((s, p) => s + p.amount, 0)
  const owed = reservedIn(data, cycle)
  const saving = sumKind(plan, 'saving')
  const oneOffIn = inCycle.filter((o) => o.type === 'income').reduce((s, o) => s + o.amount, 0)
  const oneOffOut = inCycle.filter((o) => o.type === 'expense').reduce((s, o) => s + o.amount, 0)
  const carryIn = !before ? 0 : before.choice === 'carry' ? closeLeftover(data, before) : (before.carryOver ?? 0)
  const income = salary + extraIncome + oneOffIn + carryIn
  const overpaid = overpaidIn(data, cycle)
  const committed = fixed + credit + saving + oneOffOut + owed + overpaid
  const prorate = effectiveCycle(data, cycle).days / cycle.days
  const regular = salary + extraIncome - fixed - credit - saving
  const spendable = regular * prorate + oneOffIn + carryIn - oneOffOut - owed - overpaid
  return { salary, extraIncome, fixed, credit, saving, oneOffIn, oneOffOut, owed, overpaid, carryIn, income, committed, spendable, prorate }
}

/** What was paid towards a plan item in a period, from statements. */
export function paidIn(data: AppData, item: PlanItem, cycle: Cycle): number {
  return (data.paid ?? []).filter((p) => p.plan === item.id && p.date >= cycle.start && p.date <= cycle.end).reduce((a, p) => a + p.amount, 0)
}

/** Money paid above each plan item's amount in a period. Paying less, or not yet, changes nothing. */
export function overpaidIn(data: AppData, cycle: Cycle): number {
  return data.plan.filter((p) => p.kind !== 'income' && p.amount > 0).reduce((a, p) => a + Math.max(0, paidIn(data, p, cycle) - p.amount), 0)
}

export function spentByDay(expenses: Expense[], cycle: Cycle): Map<string, number> {
  const m = new Map<string, number>()
  for (const e of expenses) {
    if (e.date < cycle.start || e.date > cycle.end) continue
    m.set(e.date, (m.get(e.date) ?? 0) + e.amount)
  }
  return m
}

export interface DayStatus {
  date: string
  /** What this day was allowed, worked out from what was left that morning */
  limit: number
  spent: number
  left: number
  remainingBefore: number
  daysLeft: number
  /** Tomorrow's allowance if nothing else is spent today; null on the last day */
  tomorrow: number | null
}

export function dayStatuses(spendable: number, byDay: Map<string, number>, cycle: Cycle, until: string): DayStatus[] {
  const out: DayStatus[] = []
  let spentBefore = 0
  for (const date of eachDay(cycle.start, until > cycle.end ? cycle.end : until)) {
    const spent = byDay.get(date) ?? 0
    const daysLeft = diffDays(date, cycle.end) + 1
    const remainingBefore = spendable - spentBefore
    const limit = remainingBefore / daysLeft
    out.push({
      date,
      limit,
      spent,
      left: limit - spent,
      remainingBefore,
      daysLeft,
      tomorrow: daysLeft > 1 ? (remainingBefore - spent) / (daysLeft - 1) : null,
    })
    spentBefore += spent
  }
  return out
}

export type Mood = 'good' | 'tight' | 'over'

export interface Snapshot {
  today: string
  cycle: Cycle
  breakdown: Breakdown
  baseline: number
  status: DayStatus
  days: DayStatus[]
  /** Change in today's allowance compared with yesterday's */
  delta: number | null
  spentCycle: number
  remaining: number
  daysElapsed: number
  avgDaily: number
  projectedLeftover: number
  streak: number
  mood: Mood
}

export function moodFor(left: number, limit: number): Mood {
  if (limit <= 0 || left < 0) return 'over'
  if (left / limit < 0.25) return 'tight'
  return 'good'
}

export function snapshot(data: AppData, today: string): Snapshot {
  const full = cycleFor(today, data.settings.payday)
  const cycle = effectiveCycle(data, full)
  const b = breakdown(data, full)
  const byDay = spentByDay(budgetExpenses(data), cycle)
  // Before the first day (a clock set back, or a start date in the future) show the first day.
  const days = dayStatuses(b.spendable, byDay, cycle, today < cycle.start ? cycle.start : today)
  const status = days[days.length - 1]
  const yesterday = days.length > 1 ? days[days.length - 2] : null
  const spentCycle = [...byDay.entries()].filter(([d]) => d <= cycle.end).reduce((s, [, v]) => s + v, 0)
  const daysElapsed = days.length
  const spentToDate = days.reduce((s, d) => s + d.spent, 0)
  const avgDaily = spentToDate / daysElapsed

  let streak = 0
  for (let i = days.length - 2; i >= 0; i--) {
    if (days[i].spent <= days[i].limit + 0.5) streak++
    else break
  }

  return {
    today,
    cycle,
    breakdown: b,
    baseline: b.spendable / cycle.days,
    status,
    days,
    delta: yesterday ? status.limit - yesterday.limit : null,
    spentCycle,
    remaining: b.spendable - spentCycle,
    daysElapsed,
    avgDaily,
    projectedLeftover: b.spendable - avgDaily * cycle.days,
    streak,
    mood: moodFor(status.left, status.limit),
  }
}

/**
 * Tomorrow's allowance, counting today's whole limit as used unless you've already gone past it.
 * It only drops when you overspend; staying under today shows up the next morning.
 */
export function tomorrowAtLeast(st: DayStatus): number | null {
  if (st.tomorrow === null) return null
  return (st.remainingBefore - Math.max(st.spent, st.limit)) / (st.daysLeft - 1)
}

/** What a new spend would do, shown live while the amount is typed. */
export function previewSpend(s: Snapshot, amount: number, date: string): { label: string; value: number; worse: boolean } | null {
  if (!amount) return null
  const st = s.status
  if (date === s.today) {
    const leftAfter = st.left - amount
    if (leftAfter >= 0 || st.tomorrow === null) return { label: 'Left today', value: leftAfter, worse: leftAfter < 0 }
    const after = (st.remainingBefore - st.spent - amount) / (st.daysLeft - 1)
    return { label: 'Over today. Tomorrow becomes', value: after, worse: true }
  }
  if (date < s.cycle.start || date > s.today) return null
  const newLimit = (st.remainingBefore - amount) / st.daysLeft
  return { label: "Today's limit becomes", value: newLimit, worse: true }
}

export interface PendingClose {
  cycle: Cycle
  leftover: number
}

/** Past budget periods that ended without a decision about their leftover money. */
export function pendingCloses(data: AppData, today: string): PendingClose[] {
  const { payday } = data.settings
  const first = cycleFor(data.startedOn, payday)
  const current = cycleFor(today, payday)
  const out: PendingClose[] = []
  let c = previousCycle(current, payday)
  let guard = 0
  while (c.start >= first.start && guard++ < 1200) {
    if (!data.closes.some((x) => x.start === c.start)) out.unshift({ cycle: c, leftover: 0 })
    c = previousCycle(c, payday)
  }
  return out
}

function spentBetween(data: AppData, from: string, to: string): number {
  return budgetExpenses(data).filter((e) => e.date >= from && e.date <= to).reduce((s, e) => s + e.amount, 0)
}

/** The days a closed period covered: its own end is kept, so a later payday change can't reshape it. */
export function closeCycle(data: AppData, c: CycleClose): Cycle {
  const end = c.end ?? cycleFor(c.start, data.settings.payday).end
  return effectiveCycle(data, { start: c.start, end, days: diffDays(c.start, end) + 1 })
}

/**
 * What was left from a closed period. The budget is frozen when the period closes, so a later
 * salary change doesn't rewrite it, but spending is read live: a spend added to that period
 * afterwards still counts, and changes what was carried or saved.
 */
export function closeLeftover(data: AppData, c: CycleClose): number {
  if (c.spendable === undefined) return c.leftover
  const cyc = closeCycle(data, c)
  return c.spendable - spentBetween(data, cyc.start, cyc.end)
}

export function cycleLeftover(data: AppData, cycle: Cycle): number {
  const b = breakdown(data, cycle)
  const eff = effectiveCycle(data, cycle)
  return b.spendable - spentBetween(data, eff.start, eff.end)
}

function closeFor(data: AppData, cycle: Cycle, choice: CycleClose['choice']): CycleClose {
  const spendable = breakdown(data, cycle).spendable
  const eff = effectiveCycle(data, cycle)
  return { start: cycle.start, end: cycle.end, spendable, leftover: spendable - spentBetween(data, eff.start, eff.end), choice }
}

/** Closes every finished period in order, so each one's carry-over feeds the next. */
export function closeAll(data: AppData, today: string, choice?: 'savings' | 'carry' | 'history'): AppData {
  let next = data
  for (const p of pendingCloses(data, today)) {
    const pick = choice ?? (next.settings.rollover === 'ask' ? 'carry' : next.settings.rollover)
    next = { ...next, closes: [...next.closes, closeFor(next, p.cycle, pick)] }
  }
  return next
}

/** A period's budget: the frozen one once it has closed, so a later plan change doesn't rewrite the past. */
export function periodSpendable(data: AppData, cycle: Cycle): number {
  const c = data.closes.find((x) => x.start === cycle.start && x.spendable !== undefined)
  return c?.spendable ?? breakdown(data, cycle).spendable
}

/** Closes saved before budgets were frozen: freeze them now, keeping the leftover they showed. */
export function freezeCloses(data: AppData): AppData {
  if (data.closes.every((c) => c.spendable !== undefined && c.end)) return data
  const closes = data.closes.map((c) => {
    if (c.spendable !== undefined && c.end) return c
    const end = c.end ?? cycleFor(c.start, data.settings.payday).end
    const cyc = closeCycle(data, { ...c, end })
    return { ...c, end, spendable: c.spendable ?? c.leftover + spentBetween(data, cyc.start, cyc.end) }
  })
  return { ...data, closes }
}

/**
 * Payday moved, so the periods moved. Months you already closed keep their own dates and money.
 * The new-shape periods before today are marked closed without asking (they never really ended),
 * months before you joined become history again, and money that was carrying into this month
 * still does.
 */
export function changePayday(data: AppData, payday: number, today: string): AppData {
  if (payday === data.settings.payday) return data
  const frozen = freezeCloses(data)
  const oldPrev = previousCycle(cycleFor(today, frozen.settings.payday), frozen.settings.payday)
  const oldCarry = frozen.closes.find((c) => c.start === oldPrev.start && c.choice === 'carry')
  const carryOver = oldCarry ? closeLeftover(frozen, oldCarry) : 0
  let next: AppData = { ...frozen, settings: { ...frozen.settings, payday }, closes: frozen.closes.filter((c) => c.choice !== 'history' && c.choice !== 'closed') }
  next = fillHistory(next, today)
  const prev = previousCycle(cycleFor(today, payday), payday)
  for (const p of pendingCloses(next, today)) {
    const c = closeFor(next, p.cycle, 'closed')
    next = { ...next, closes: [...next.closes, p.cycle.start === prev.start && carryOver ? { ...c, carryOver } : c] }
  }
  return next
}

export interface CategoryTotal {
  id: (typeof CATEGORIES)[number]['id']
  total: number
  count: number
}

export function categoryTotals(expenses: Expense[], from: string, to: string): CategoryTotal[] {
  const m = new Map<string, CategoryTotal>()
  for (const e of expenses) {
    if (e.date < from || e.date > to) continue
    const t = m.get(e.category) ?? { id: e.category, total: 0, count: 0 }
    t.total += e.amount
    t.count++
    m.set(e.category, t)
  }
  return [...m.values()].sort((a, b) => b.total - a.total)
}

export interface Insight {
  id: string
  icon: 'trend' | 'calendar' | 'flame' | 'tag' | 'arrow' | 'star'
  tone: 'good' | 'warn' | 'neutral'
  title: string
  body: string
}

export function insights(data: AppData, s: Snapshot, fmt: (n: number) => string): Insight[] {
  const out: Insight[] = []
  const { cycle } = s

  if (s.daysElapsed >= 3) {
    const lp = s.projectedLeftover
    out.push(
      lp >= 0
        ? { id: 'pace', icon: 'trend', tone: 'good', title: 'On pace', body: `At this rate you'll finish the month with ${fmt(lp)} spare.` }
        : { id: 'pace', icon: 'trend', tone: 'warn', title: 'Running hot', body: `At this rate you'll be ${fmt(-lp)} short by payday. Spending ${fmt(Math.max(0, s.remaining / Math.max(1, s.status.daysLeft)))} a day fixes it.` },
    )
  }

  if (s.streak >= 2) {
    out.push({ id: 'streak', icon: 'flame', tone: 'good', title: `${s.streak}-day streak`, body: `You've stayed within your limit ${s.streak} days in a row.` })
  }

  const cats = categoryTotals(data.expenses, cycle.start, cycle.end)
  const catSum = cats.reduce((a, c) => a + c.total, 0)
  if (cats.length && catSum > 0) {
    const top = cats[0]
    const label = CATEGORIES.find((c) => c.id === top.id)?.label ?? 'Other'
    const pct = Math.round((top.total / catSum) * 100)
    out.push({ id: 'top', icon: 'tag', tone: 'neutral', title: `${label} leads`, body: `${pct}% of this month's spending went on ${label.toLowerCase()}: ${fmt(top.total)} across ${top.count} ${top.count === 1 ? 'spend' : 'spends'}.` })
  }

  if (data.expenses.length >= 8) {
    const totals = new Array(7).fill(0)
    const dates = new Set<string>()
    for (const e of data.expenses) {
      totals[fromISO(e.date).getDay()] += e.amount
      dates.add(e.date)
    }
    const counts = new Array(7).fill(0)
    const first = [...dates].sort()[0]
    for (let d = first; d <= s.today; d = addDays(d, 1)) counts[fromISO(d).getDay()]++
    const avgs = totals.map((t, i) => (counts[i] ? t / counts[i] : 0))
    const max = Math.max(...avgs)
    const idx = avgs.indexOf(max)
    const ref = addDays(s.today, (idx - fromISO(s.today).getDay() + 7) % 7)
    out.push({ id: 'weekday', icon: 'calendar', tone: 'neutral', title: `${fmtWeekdayLong(ref)}s cost most`, body: `You spend about ${fmt(max)} on an average ${fmtWeekdayLong(ref)}.` })
  }

  const prev = previousCycle(cycle, data.settings.payday)
  // Last month counted from its first logged day, so a part month isn't averaged over days you weren't here.
  const prevEff = effectiveCycle(data, prev)
  const prevExp = budgetExpenses(data).filter((e) => e.date >= prevEff.start && e.date <= prevEff.end)
  if (prevExp.length && s.daysElapsed >= 3 && prevEff.start <= prevEff.end && prev.end >= data.startedOn) {
    const prevAvg = prevExp.reduce((a, e) => a + e.amount, 0) / prevEff.days
    const diff = s.avgDaily - prevAvg
    if (Math.abs(diff) > 1) {
      out.push(
        diff < 0
          ? { id: 'prev', icon: 'arrow', tone: 'good', title: 'Spending less', body: `You're averaging ${fmt(-diff)} a day less than last month.` }
          : { id: 'prev', icon: 'trend', tone: 'warn', title: 'Spending more', body: `You're averaging ${fmt(diff)} a day more than last month.` },
      )
    }
  }

  const inCycle = data.expenses.filter((e) => e.date >= cycle.start && e.date <= cycle.end)
  if (inCycle.length >= 3) {
    const big = inCycle.reduce((a, e) => (e.amount > a.amount ? e : a))
    const where = merchant(big.merchant)?.name
    out.push({ id: 'big', icon: 'star', tone: 'neutral', title: 'Biggest spend', body: `${fmt(big.amount)}${where ? ` at ${where}` : big.note ? ` on ${big.note}` : ''}, ${fmtWeekdayLong(big.date)}.` })
  }

  return out
}

/** Bills and credit payments due within the next `within` days. */
export function upcoming(plan: PlanItem[], today: string, within = 7): { item: PlanItem; date: string; inDays: number }[] {
  const out: { item: PlanItem; date: string; inDays: number }[] = []
  for (const item of plan) {
    if (!item.dueDay || item.kind === 'income') continue
    const inst = instalments(item, addDays(today, -1))
    if (inst && inst.left === 0) continue
    for (let i = 0; i <= within; i++) {
      const d = addDays(today, i)
      const dt = fromISO(d)
      const dim = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate()
      if (dt.getDate() === Math.min(item.dueDay, dim)) {
        out.push({ item, date: d, inDays: i })
        break
      }
    }
  }
  return out.sort((a, b) => a.inDays - b.inDays)
}

/** Most-used category around this hour, so the add sheet can pre-select it. */
export function suggestCategory(expenses: Expense[], now = new Date()): Expense['category'] {
  const h = now.getHours()
  const counts = new Map<string, number>()
  for (const e of expenses.slice(-200)) {
    const eh = new Date(e.createdAt).getHours()
    if (Math.abs(eh - h) <= 2) counts.set(e.category, (counts.get(e.category) ?? 0) + 1)
  }
  let best: Expense['category'] = 'food'
  let max = 0
  for (const [k, v] of counts) if (v > max) [best, max] = [k as Expense['category'], v]
  return best
}

export function recentNotes(expenses: Expense[], categoryId: Expense['category'], limit = 6): string[] {
  const seen = new Map<string, number>()
  for (const e of expenses) {
    if (!e.note || e.category !== categoryId) continue
    seen.set(e.note, (seen.get(e.note) ?? 0) + 1)
  }
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([n]) => n)
}

/**
 * Imported statements reach back before the day you joined. History then begins at the earliest
 * spend, so every screen counts it, and months before you joined are recorded as history:
 * they show in Insights but are never carried into the current month or counted as saved.
 */
export function absorbHistory(data: AppData, today: string): AppData {
  // Only imported lines move the start back: a spend typed in for an old date is just a late entry.
  const earliest = data.expenses.filter((e) => e.source === 'import').reduce<string | null>((a, e) => (!a || e.date < a ? e.date : a), null)
  if (!earliest || earliest >= data.startedOn) return data
  const joinedOn = data.joinedOn ?? data.startedOn
  return fillHistory({ ...data, startedOn: earliest, joinedOn }, today)
}

/** Records every finished period before you joined as history. */
function fillHistory(data: AppData, today: string): AppData {
  if (!data.joinedOn) return data
  const joinedCycle = cycleFor(data.joinedOn, data.settings.payday).start
  let next = data
  for (const p of pendingCloses(next, today)) {
    if (p.cycle.start >= joinedCycle) continue
    next = { ...next, closes: [...next.closes, closeFor(next, p.cycle, 'history')] }
  }
  return next
}

/** Undo absorbHistory once imported spends are removed. */
export function releaseHistory(data: AppData, today: string): AppData {
  if (!data.joinedOn) return data
  const earliest = data.expenses.filter((e) => e.source === 'import').reduce<string | null>((a, e) => (!a || e.date < a ? e.date : a), null)
  const startedOn = earliest && earliest < data.joinedOn ? earliest : data.joinedOn
  const joinedOn = startedOn === data.joinedOn ? undefined : data.joinedOn
  const first = cycleFor(startedOn, data.settings.payday).start
  const closes = data.closes.filter((c) => c.choice !== 'history' || c.start >= first)
  return fillHistory({ ...data, startedOn, joinedOn, closes }, today)
}
