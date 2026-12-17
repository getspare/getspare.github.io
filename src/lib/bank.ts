/**
 * Bank check: lines GetSpare up with what your bank actually holds.
 *
 * GetSpare plans a month from your salary; your bank also holds money from before (last month's
 * leftover), savings you haven't moved yet, and bills that haven't gone out. So the two numbers
 * differ even when nothing is wrong. This works out what the bank balance leaves free to spend
 * once everything still to come out this period is held back, and the gap to GetSpare's number.
 */
import type { AppData, BankBalance, Cycle, OneOff, PlanItem } from './types'
import { activeIn, paidIn, type Snapshot } from './budget'
import { budgetExpenses, reservedIn } from './splits'
import { fromISO, paydayIn } from './dates'

export interface StillToPay {
  item: PlanItem
  /** What's left to pay this period */
  amount: number
  /** When it's due this period, if it has a due day */
  due?: string
}

export interface BankCheck {
  /** Latest balance of every account */
  accounts: BankBalance[]
  total: number
  /** The oldest balance date used: spends after it haven't left the bank in these numbers yet */
  asOf: string
  bills: StillToPay[]
  /** Savings goals: held back unless a statement shows the money moved out */
  savings: StillToPay[]
  /** Money set aside for friends, not yet paid back */
  owed: number
  /** Spends logged after the balance date, so not in the balance yet */
  later: number
  /** What the bank leaves free to spend this period */
  free: number
  /** GetSpare's "left this period" */
  app: number
  /** free − app: above zero, the bank has more than GetSpare thinks */
  gap: number
}

/** Each account's newest balance. */
export function latestBalances(data: AppData): BankBalance[] {
  const m = new Map<string, BankBalance>()
  for (const b of data.banks ?? []) {
    const cur = m.get(b.account)
    if (!cur || b.date >= cur.date) m.set(b.account, b)
  }
  return [...m.values()]
}

/** A plan item's due date inside a period, if it has a due day. */
function dueIn(item: PlanItem, cycle: Cycle): string | undefined {
  if (!item.dueDay) return undefined
  const s = fromISO(cycle.start)
  for (let k = 0; k < 2; k++) {
    const d = paydayIn(s.getFullYear(), s.getMonth() + k, item.dueDay)
    if (d >= cycle.start && d <= cycle.end) return d
  }
  return undefined
}

/**
 * What's still to come out of the bank this period. A bill counts as paid when a statement shows it.
 * When no statement covers its due date, a bill due before the balance date is taken as already paid
 * (it's in the balance either way); one due after it is still to pay.
 */
export function stillToPay(data: AppData, cycle: Cycle, asOf: string): { bills: StillToPay[]; savings: StillToPay[] } {
  const bills: StillToPay[] = []
  const savings: StillToPay[] = []
  for (const item of data.plan) {
    if (item.kind === 'income' || item.amount <= 0) continue
    if (item.kind === 'credit' && !activeIn(item, cycle)) continue
    const paid = paidIn(data, item, cycle)
    const left = item.amount - paid
    if (left < 1) continue
    const due = dueIn(item, cycle)
    if (item.kind === 'saving') {
      savings.push({ item, amount: left, due })
      continue
    }
    // Not seen in a statement and due before the balance date: it already left the bank.
    if (paid === 0 && due && due <= asOf) continue
    bills.push({ item, amount: left, due })
  }
  return { bills, savings }
}

export function bankCheck(data: AppData, s: Snapshot): BankCheck | null {
  const accounts = latestBalances(data)
  if (!accounts.length) return null
  const total = accounts.reduce((a, b) => a + b.amount, 0)
  const asOf = accounts.reduce((a, b) => (b.date < a ? b.date : a), accounts[0].date)
  const cycle = s.cycle
  const { bills, savings } = stillToPay(data, cycle, asOf)
  const owedAll = reservedIn(data, cycle)
  // Set-aside payments already made are out of the bank and out of what's reserved.
  const paidBack = data.expenses.filter((e) => e.split && e.date >= cycle.start && e.date <= asOf && data.splits.find((x) => x.id === e.split)?.budget).reduce((a, e) => a + e.amount, 0)
  const owed = Math.max(0, owedAll - paidBack)
  const later = budgetExpenses(data).filter((e) => e.date > asOf && e.date <= s.today && e.date >= cycle.start).reduce((a, e) => a + e.amount, 0)
  const held = bills.reduce((a, b) => a + b.amount, 0) + savings.reduce((a, b) => a + b.amount, 0) + owed
  const free = total - held - later
  const app = s.remaining
  return { accounts, total, asOf, bills, savings, owed, later, free, app, gap: free - app }
}

/** The correction that makes this period match the bank: replaces any earlier one in the same period. */
export function matchBank(data: AppData, check: BankCheck, cycle: Cycle, today: string, id: string): AppData {
  const kept = data.oneOffs.filter((o) => !(o.source === 'check' && o.date >= cycle.start && o.date <= cycle.end))
  const before = data.oneOffs.filter((o) => o.source === 'check' && o.date >= cycle.start && o.date <= cycle.end).reduce((a, o) => a + (o.type === 'income' ? o.amount : -o.amount), 0)
  const net = before + check.gap
  if (Math.abs(net) < 1) return { ...data, oneOffs: kept }
  const fix: OneOff = { id, name: 'Bank check', amount: Math.round(Math.abs(net) * 100) / 100, date: today, type: net > 0 ? 'income' : 'expense', source: 'check' }
  return { ...data, oneOffs: [...kept, fix] }
}
