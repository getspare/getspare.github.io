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

/** Amount reserved from a period's budget: only splits marked "set aside", in the period they're planned for. */
export function reservedIn(data: AppData, cycle: Cycle): number {
  return data.splits.filter((s) => s.budget && (s.payBy ?? s.date) >= cycle.start && (s.payBy ?? s.date) <= cycle.end).reduce((a, s) => a + s.amount, 0)
}

/** Spends that count against the budget: everything except payments for splits that were already set aside. */
export function budgetExpenses(data: AppData): Expense[] {
  const reserved = new Set(data.splits.filter((s) => s.budget).map((s) => s.id))
  if (!reserved.size) return data.expenses
  return data.expenses.filter((e) => !e.split || !reserved.has(e.split))
}
