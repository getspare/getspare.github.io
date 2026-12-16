/**
 * Money owed to friends.
 *
 * By default it lives outside the budget: owing someone doesn't change today's limit.
 * Paying them back is logged like any spend (linked to the split), so it counts on the
 * day you pay and takes that amount off what you owe.
 * With "set aside" on, the full amount is instead reserved from the budget of the period
 * you plan to pay in, and the payment itself no longer counts as day-to-day spending.
 */
import type { AppData, Cycle, Expense, Split } from './types'
import { cycleFor, addDays } from './dates'

export const splitPaid = (data: AppData, id: string) => data.expenses.filter((e) => e.split === id).reduce((a, e) => a + e.amount, 0)

export const splitLeft = (data: AppData, s: Split) => Math.max(0, s.amount - splitPaid(data, s.id))

export const isSettled = (data: AppData, s: Split) => !!s.settledOn || splitLeft(data, s) < 0.5

/** When it was paid off: by hand, or the day of the last payment. */
export function settledOn(data: AppData, s: Split): string | undefined {
  if (s.settledOn) return s.settledOn
  if (splitLeft(data, s) >= 0.5) return undefined
  return data.expenses.filter((e) => e.split === s.id).reduce<string | undefined>((a, e) => (!a || e.date > a ? e.date : a), undefined)
}

export const openSplits = (data: AppData) => data.splits.filter((s) => !isSettled(data, s))

/** Last day of this pay period, or of the next one. */
export function payByDate(today: string, payday: number, when: 'this' | 'next'): string {
  const c = cycleFor(today, payday)
  return when === 'this' ? c.end : cycleFor(addDays(c.end, 1), payday).end
}

/** Which period a split is planned for, relative to today. */
export function payWhen(s: Split, today: string, payday: number): 'this' | 'next' | 'later' {
  const due = s.payBy ?? s.date
  const c = cycleFor(today, payday)
  if (due <= c.end) return 'this'
  return due <= cycleFor(addDays(c.end, 1), payday).end ? 'next' : 'later'
}

/** Start of the pay period a set-aside split is planned for. */
const plannedStart = (data: AppData, s: Split) => cycleFor(s.payBy ?? s.date, data.settings.payday).start

/**
 * Amount reserved from a period's budget: splits marked "set aside", in the period they're planned for,
 * less anything already paid before that period (an early payment was counted as a spend when it was made).
 */
export function reservedIn(data: AppData, cycle: Cycle): number {
  return data.splits
    .filter((s) => s.budget && (s.payBy ?? s.date) >= cycle.start && (s.payBy ?? s.date) <= cycle.end)
    .reduce((a, s) => {
      const paidEarly = data.expenses.filter((e) => e.split === s.id && e.date < cycle.start).reduce((x, e) => x + e.amount, 0)
      return a + Math.max(0, s.amount - paidEarly)
    }, 0)
}

/**
 * Spends that count against the budget. Payments towards a set-aside split are left out from the
 * planned period on, up to the amount that was reserved; a payment made earlier, or paying back more
 * than was set aside, counts as a normal spend.
 */
export function budgetExpenses(data: AppData): Expense[] {
  const aside = data.splits.filter((s) => s.budget)
  if (!aside.length) return data.expenses
  // How much of each reserved split is still covered, worked out in date order.
  const counted = new Map<string, number>()
  for (const s of aside) {
    const from = plannedStart(data, s)
    const payments = data.expenses.filter((e) => e.split === s.id).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0))
    let cover = s.amount - payments.filter((e) => e.date < from).reduce((x, e) => x + e.amount, 0)
    for (const e of payments) {
      if (e.date < from) continue
      const covered = Math.max(0, Math.min(cover, e.amount))
      cover -= covered
      counted.set(e.id, e.amount - covered)
    }
  }
  return data.expenses.flatMap((e) => {
    const n = counted.get(e.id)
    if (n === undefined) return [e]
    return n > 0.005 ? [{ ...e, amount: n }] : []
  })
}
