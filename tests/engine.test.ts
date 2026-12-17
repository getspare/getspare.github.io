/**
 * Engine tests: run with `npm test`.
 * Every expected value here is worked out by hand from how the app is meant to behave.
 */
import { cycleFor, addDays } from '../src/lib/dates'
import { absorbHistory, breakdown, changePayday, closeAll, closeLeftover, dayStatuses, freezeCloses, instalments, activeIn, pendingCloses, releaseHistory, snapshot, spentByDay, cycleLeftover } from '../src/lib/budget'
import { debtFree } from '../src/lib/guide'
import { bankCheck, matchBank } from '../src/lib/bank'
import { budgetExpenses, reservedIn } from '../src/lib/splits'
import { classify, findRecurring, findSalary, markDuplicates } from '../src/lib/categorize'
import { balanceFromRows, findAccount, findDate, fromLines, fromRows, toAmount, type RawTxn } from '../src/lib/statement'
import type { AppData, Expense } from '../src/lib/types'

let pass = 0
const fails: string[] = []
const near = (a: number, b: number, eps = 0.01) => Math.abs(a - b) <= eps
function check(name: string, ok: boolean, detail = '') {
  if (ok) pass++
  else fails.push(`✗ ${name}${detail ? `: ${detail}` : ''}`)
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
const approx = (name: string, got: number, want: number, eps = 0.01) => check(name, near(got, want, eps), `got ${got}, want ${want}`)

let n = 0
const exp = (date: string, amount: number, extra: Partial<Expense> = {}): Expense => ({ id: `e${n++}`, amount, date, createdAt: Date.parse(`${date}T12:00:00`), note: '', category: 'food', ...extra })

function data(over: Partial<AppData> = {}): AppData {
  return {
    version: 1,
    onboarded: true,
    startedOn: '2026-12-01',
    settings: { name: '', salary: 31000, payday: 1, currency: 'INR', rollover: 'ask', appearance: 'system' },
    plan: [],
    expenses: [],
    oneOffs: [],
    splits: [],
    closes: [],
    ...over,
  }
}

/* ---------- Pay periods ---------- */
{
  const c = cycleFor('2026-12-16', 1)
  eq('cycle: plain month', [c.start, c.end, c.days], ['2026-12-01', '2026-12-31', 31])
  const f = cycleFor('2027-02-15', 31)
  eq('cycle: payday 31 into February', [f.start, f.end, f.days], ['2027-01-31', '2027-02-27', 28])
  const g = cycleFor('2027-02-28', 31)
  eq('cycle: payday 31 on Feb 28', [g.start, g.end], ['2027-02-28', '2027-03-30'])
  const l = cycleFor('2028-02-29', 30)
  eq('cycle: leap year', [l.start, l.end], ['2028-02-29', '2028-03-29'])
  const y = cycleFor('2027-01-01', 2)
  eq('cycle: across new year', [y.start, y.end], ['2026-12-02', '2027-01-01'])
  eq('cycle: spend on payday starts the new period', cycleFor('2026-12-02', 2).start, '2026-12-02')
  eq('cycle: day before payday is the old period', cycleFor('2026-12-01', 2).start, '2026-11-02')
}

/* ---------- Daily limit maths ---------- */
{
  const c = cycleFor('2026-12-01', 1)
  const even = new Map<string, number>()
  for (let i = 0; i < 31; i++) even.set(addDays(c.start, i), 1000)
  const days = dayStatuses(31000, even, c, c.end)
  check('limit: spending exactly the limit keeps it flat', days.every((d) => near(d.limit, 1000)), days.map((d) => Math.round(d.limit)).join(','))
  approx('limit: nothing left at the end', days[30].remainingBefore - days[30].spent, 0)

  const over = new Map([['2026-12-01', 2000]])
  const d2 = dayStatuses(3100, over, c, '2026-12-02')
  approx('limit: overspend spreads over the days left', d2[1].limit, (3100 - 2000) / 30)
  approx('limit: tomorrow shown on day 1 matches day 2', d2[0].tomorrow ?? NaN, d2[1].limit)

  const neg = dayStatuses(100, new Map([['2026-12-01', 500]]), c, '2026-12-02')
  check('limit: no NaN when the month is overspent', Number.isFinite(neg[1].limit), String(neg[1].limit))
}

/* ---------- Part-month and imported history ---------- */
{
  const d = data({ startedOn: '2026-12-16' })
  const s = snapshot(d, '2026-12-16')
  approx('join mid-month: daily limit equals the full-month daily rate', s.status.limit, 1000)
  eq('join mid-month: period counts from the join day', [s.cycle.start, s.cycle.days], ['2026-12-16', 16])

  const imported = absorbHistory(data({ startedOn: '2026-12-16', expenses: [exp('2026-12-05', 5000, { source: 'import' })] }), '2026-12-16')
  const s2 = snapshot(imported, '2026-12-16')
  eq('import: history starts at the earliest spend', [imported.startedOn, imported.joinedOn], ['2026-12-05', '2026-12-16'])
  approx('import: earlier spends count in this month', s2.spentCycle, 5000)
}

/* ---------- Carry-over ---------- */
{
  const d = data({ startedOn: '2026-11-01', closes: [{ start: '2026-11-01', leftover: -500, choice: 'carry' }] })
  approx('carry: an overspend carried over lowers this month', breakdown(d, cycleFor('2026-12-10', 1)).spendable, 31000 - 500)
  const h = data({ startedOn: '2026-11-01', closes: [{ start: '2026-11-01', leftover: 9000, choice: 'history' }] })
  approx('carry: imported history never carries', breakdown(h, cycleFor('2026-12-10', 1)).spendable, 31000)
}

/* ---------- Instalments ---------- */
{
  const emi = { id: 'p', name: 'Phone EMI', kind: 'credit' as const, amount: 2000, dueDay: 5, total: 3, paid: 1, asOf: '2026-12-01' }
  eq('emi: counts due days that passed', instalments(emi, '2027-01-06')?.left, 0)
  check('emi: still active the month of its last instalment', activeIn(emi, cycleFor('2027-01-10', 1)))
  check('emi: stops counting after the last one', !activeIn(emi, cycleFor('2027-02-10', 1)))
}

/* ---------- Money owed to friends ---------- */
{
  // Set aside for next month, but paid this month: it should count this month and stop being reserved next month.
  const split = { id: 's', friend: 'Friend One', amount: 3000, note: '', date: '2026-12-03', payBy: '2027-01-31', budget: true }
  const d = data({ splits: [split], expenses: [exp('2026-12-10', 3000, { split: 's', category: 'friends' })] })
  const dec = cycleFor('2026-12-10', 1)
  const jan = cycleFor('2027-01-10', 1)
  const decSpent = budgetExpenses(d).filter((e) => e.date >= dec.start && e.date <= dec.end).reduce((a, e) => a + e.amount, 0)
  approx('split: paid early, it counts in the month it was paid', decSpent, 3000)
  approx('split: paid early, nothing stays reserved for later', reservedIn(d, jan), 0)

  // Set aside and paid in the planned month: reserved once, not spent again.
  const d2 = data({ splits: [{ ...split, payBy: '2026-12-31' }], expenses: [exp('2026-12-20', 3000, { split: 's', category: 'friends' })] })
  approx('split: reserved in the planned month', reservedIn(d2, dec), 3000)
  approx('split: and the payment is not counted again', budgetExpenses(d2).length, 0)
}

/* ---------- Statements: dates and amounts ---------- */
{
  eq('date: 05 Dec, 2026', findDate('05 Dec, 2026')?.iso, '2026-12-05')
  eq('date: ISO', findDate('on 2026-12-05')?.iso, '2026-12-05')
  eq('date: dd/mm/yy', findDate('05/12/26 UPI')?.iso, '2026-12-05')
  eq('date: Dec 5, 2026', findDate('Dec 5, 2026')?.iso, '2026-12-05')
  eq('date: 05-Dec-2026', findDate('05-Dec-2026')?.iso, '2026-12-05')
  eq('amount: Indian grouping', toAmount('₹1,23,456.50'), 123456.5)
  eq('amount: Rs.', toAmount('Rs. 350'), 350)
  eq('amount: Dr suffix is a debit', toAmount('1,234.00 Dr'), -1234)
  eq('amount: rupee with a space', toAmount('₹ 99'), 99)
}

/* ---------- Statements: classification ---------- */
{
  const plan = [{ id: 'apl', name: 'Amazon Pay Later', kind: 'credit' as const, amount: 800 }]
  const t = (description: string, amount: number, type: RawTxn['type'] = 'debit', date = '2026-12-05'): RawTxn => ({ date, amount, type, description })
  const rows = classify(
    [
      t('UPI/DR/412345678901/ZOMATO LTD/YESB/zomato@ybl/Payment', 254.99),
      t('Paid to BUNDL TECHNOLOGIES PRIVATE LIMITED', 312),
      t('UPI-RAHUL KUMAR-rahul@oksbi-SBIN0001234-612345678901-UPI', 450),
      t('NEFT CR-ACME TECHNOLOGIES SALARY DEC', 60000, 'credit'),
      t('Paid to Amazon Pay Later', 772.71),
      t('Paid to CRED', 15000),
      t('ATM CASH WDL MG ROAD', 2000),
      t('Self transfer to HDFC Bank 4321', 5000, 'transfer'),
      t('Paid to Zerodha Broking', 10000),
    ],
    data({ plan }),
  )
  const r = (i: number) => rows[i]
  eq('classify: UPI line to a brand', [r(0).merchant, r(0).include], ['zomato', true])
  eq('classify: company name to brand', r(1).merchant, 'swiggy')
  eq('classify: person from a dash-separated UPI line', [r(2).name, r(2).include, !!r(2).person], ['Rahul Kumar', true, true])
  eq('classify: salary is money in', r(3).include, false)
  eq('classify: Pay Later in the plan is cut out', [r(4).include, r(4).planned], [false, 'apl'])
  eq('classify: card bill not in the plan counts', r(5).include, true)
  eq('classify: cash withdrawal counts', [r(6).name, r(6).include], ['Cash withdrawal', true])
  eq('classify: own transfer left out', r(7).include, false)
  eq('classify: investment left out', r(8).include, false)

  // A refund should cancel the spend it refunds instead of leaving it counted.
  const refunded = classify([t('Paid to Zomato', 255), t('Received from Zomato', 255, 'credit', '2026-12-07')], data())
  eq('classify: refunded order is not counted', refunded[0].include, false)

  const dup = markDuplicates(classify([t('Paid to Zomato', 100), t('Paid to Zomato', 100)], data()), [exp('2026-12-05', 100)])
  eq('duplicates: one already logged, the second is new', dup.map((x) => x.include), [false, true])

  const sal = findSalary([t('Received from ACME TECHNOLOGIES SALARY', 60000, 'credit', '2026-11-02'), t('Received from ACME TECHNOLOGIES SALARY', 60000, 'credit', '2026-12-02')], data())
  eq('salary: found on the 2nd', sal?.day, 2)
}

/* ---------- Regular payments ---------- */
{
  const t = (date: string, description: string, amount: number): RawTxn => ({ date, amount, type: 'debit', description })
  const txns = [t('2026-09-05', 'Paid to Netflix', 649), t('2026-10-05', 'Paid to Netflix', 649), t('2026-11-06', 'Paid to Netflix', 649), t('2026-10-12', 'Paid to Zomato', 300), t('2026-11-20', 'Paid to Zomato', 520)]
  const rec = findRecurring(txns, classify(txns, data()))
  const daily = [t('2026-09-20', 'Paid to Zepto', 260), t('2026-10-20', 'Paid to Zepto', 270), t('2026-11-19', 'Paid to Zepto', 265)]
  eq('recurring: steady grocery orders are not a bill', findRecurring(daily, classify(daily, data())).length, 0)
  eq('recurring: monthly subscription found', rec.map((x) => [x.merchant, x.amount, x.day]), [['netflix', 649, 5]])
  const planned = classify(txns, data({ plan: [{ id: 'n', name: 'Netflix', kind: 'fixed', amount: 649, dueDay: 5, payee: 'Netflix' }] }))
  eq('recurring: once in the plan, its payments are left out', planned.slice(0, 3).map((x) => x.include), [false, false, false])
}

/* ---------- Closed months ---------- */
{
  const today = '2026-12-16'
  const base = data({ startedOn: '2026-11-01', expenses: [exp('2026-11-10', 1000)] })
  const closed = closeAll(base, today, 'carry')
  approx('close: November carries its leftover', breakdown(closed, cycleFor(today, 1)).carryIn, 30000)
  const late = { ...closed, expenses: [...closed.expenses, exp('2026-11-20', 500)] }
  approx('close: a spend added later to November still counts', breakdown(late, cycleFor(today, 1)).carryIn, 29500)
  const raised = { ...late, settings: { ...late.settings, salary: 50000 } }
  approx('close: a later salary change does not rewrite November', breakdown(raised, cycleFor(today, 1)).carryIn, 29500)

  const legacy = freezeCloses({ ...base, closes: [{ start: '2026-11-01', leftover: 30000, choice: 'carry' }] })
  eq('close: old saved months get frozen', [legacy.closes[0].spendable, legacy.closes[0].end], [31000, '2026-11-30'])

  const moved = changePayday(closed, 15, today)
  eq('payday change: nothing asks to be closed again', pendingCloses(moved, today).length, 0)
  approx('payday change: money carrying into this month still does', breakdown(moved, cycleFor(today, 15)).carryIn, 30000)
  eq('payday change: November keeps its own dates', moved.closes.find((c) => c.start === '2026-11-01')?.end, '2026-11-30')
  approx('payday change: November keeps its leftover', closeLeftover(moved, moved.closes.find((c) => c.start === '2026-11-01')!), 30000)
}

/* ---------- History from statements ---------- */
{
  const today = '2026-12-16'
  const typed = absorbHistory(data({ expenses: [exp('2026-11-15', 200)] }), today)
  eq('history: a spend typed in for an old date does not move the start', typed.startedOn, '2026-12-01')
  const imported = absorbHistory(data({ expenses: [exp('2026-10-10', 200, { source: 'import' }), exp('2026-11-10', 300, { source: 'import' })] }), today)
  eq('history: imported lines move the start back', [imported.startedOn, imported.closes.map((c) => c.choice)], ['2026-10-10', ['history', 'history']])
  const released = releaseHistory({ ...imported, expenses: imported.expenses.filter((e) => e.date >= '2026-11-01') }, today)
  eq('history: removing October keeps November as history', [released.startedOn, released.closes.map((c) => c.start)], ['2026-11-10', ['2026-11-01']])
  const none = releaseHistory({ ...imported, expenses: [] }, today)
  eq('history: removing every import goes back to the join day', [none.startedOn, none.closes.length, none.joinedOn], ['2026-12-01', 0, undefined])
  const early = snapshot(data({ startedOn: '2026-12-20' }), today)
  eq('snapshot: before the first day shows the first day', early.status.date, '2026-12-20')
}

/* ---------- Editing an EMI mid-month ---------- */
{
  // 6 instalments due on the 5th; the last one was paid on 5 Dec and the count was entered on the 16th.
  const emi = { id: 'c', name: 'Phone', kind: 'credit' as const, amount: 2000, dueDay: 5, total: 6, paid: 6, asOf: '2026-12-16' }
  eq('emi: still counts this month after editing', activeIn(emi, cycleFor('2026-12-16', 1)), true)
  eq('emi: stops next month', activeIn(emi, cycleFor('2027-01-10', 1)), false)
  eq('emi: before the count date, takes back instalments due since', instalments(emi, '2026-11-30')?.paid, 5)
  const loan = { id: 'l', name: 'Loan', kind: 'credit' as const, amount: 1000, dueDay: 5, total: 12, paid: 2, asOf: '2026-12-01' }
  eq('debt free: left and last date', debtFree(data({ plan: [loan] }), '2026-12-16').map((x) => [x.left, x.last]), [[9, '2027-09-05']])
}

/* ---------- Paying back more than was set aside ---------- */
{
  const d = data({ splits: [{ id: 's', friend: 'A Friend', amount: 1000, date: '2026-12-01', payBy: '2026-12-31', budget: true }], expenses: [exp('2026-12-10', 1500, { split: 's' })] })
  eq('split: the extra over what was set aside counts as spending', budgetExpenses(d).map((e) => e.amount), [500])
}

/* ---------- Reading statements ---------- */
{
  const csv = (rows: string[][]) => fromRows(rows).map((t) => [t.type, t.amount])
  eq('csv: minus is out, plus is in', csv([['Date', 'Description', 'Amount'], ['01/12/2026', 'Shop', '-500'], ['02/12/2026', 'Salary', '2000']]), [['debit', 500], ['credit', 2000]])
  eq('csv: only positive numbers are spends', csv([['Date', 'Description', 'Amount'], ['01/12/2026', 'Shop', '500'], ['02/12/2026', 'Cafe', '200']]), [['debit', 500], ['debit', 200]])
  eq('csv: status is not a type, failed lines are skipped', csv([['Date', 'Narration', 'Amount', 'Status'], ['01/12/2026', 'Shop', '300', 'Success'], ['02/12/2026', 'Cafe', '90', 'Failed']]), [['debit', 300]])
  eq('csv: Dr/Cr column', csv([['Date', 'Details', 'Amount', 'Dr/Cr'], ['01/12/2026', 'Shop', '300', 'DR'], ['02/12/2026', 'Refund', '90', 'CR']]), [['debit', 300], ['credit', 90]])
  const pdf = fromLines(['Opening Balance  10,000.00', '01/12/2026  CREDIT CARD PAYMENT  2,000.00  8,000.00', '02/12/2026  NEFT SALARY ACME  31,000.00  39,000.00 Cr', '03/12/2026  UPI SHOP  250.00  38,750.00 Cr'])
  eq('bank pdf: opening balance and balance moves give direction', pdf.txns.map((t) => [t.type, t.amount]), [['debit', 2000], ['credit', 31000], ['debit', 250]])
}

/* ---------- Matching words ---------- */
{
  const t = (description: string, amount = 300): RawTxn => ({ date: '2026-12-05', amount, type: 'debit', description })
  const rows = classify([t('UPI/KUBER ENTERPRISES/kuber@ybl/Payment'), t('UPI-RAHUL KUMAR-9876543210@airtel-AIRP0000001-123'), t('Paid to Amartya Sen'), t('Paid to Chaitanya Rao'), t('UPI/UBER INDIA/uber@axis'), t('Paid to Jio Prepaid')], data())
  eq('words: KUBER is not Uber', rows[0].merchant, undefined)
  eq('words: an @airtel UPI ID is a person, not Airtel', [rows[1].merchant, rows[1].person], [undefined, 'Rahul Kumar'])
  eq('words: Amartya is a person, not a mart', [rows[2].category, rows[2].person], ['other', 'Amartya Sen'])
  eq('words: Chaitanya is a person, not chai', [rows[3].category, rows[3].person], ['other', 'Chaitanya Rao'])
  eq('words: Uber still found', rows[4].merchant, 'uber')
  eq('words: Jio still found', rows[5].merchant, 'jio')
}

/* ---------- Money in, own transfers and paid bills ---------- */
{
  const c = (date: string, description: string, amount: number): RawTxn => ({ date, amount, type: 'credit', description })
  const dr = (date: string, description: string, amount: number): RawTxn => ({ date, amount, type: 'debit', description })
  const d = data({ settings: { name: 'Test Person', salary: 31000, payday: 1, currency: 'INR', rollover: 'ask', appearance: 'system' } })
  const rows = classify([c('2026-12-02', 'NEFT SALARY ACME LTD', 31000), c('2026-12-05', 'Received from A Friend', 450), c('2026-12-06', 'Received from Test Person', 5000), c('2026-12-07', 'Received from Zerodha Broking', 2000)], d)
  eq('money in: salary is left out (already in the plan)', rows[0].include, false)
  eq('money in: a friend paying you counts as income', [rows[1].include, rows[1].income], [true, true])
  eq('money in: your own name is a transfer', rows[2].include, false)
  eq('money in: investments are not spending money', rows[3].include, false)

  const fromOther = data({ expenses: [exp('2026-12-10', 3000, { source: 'import', note: 'A Person', category: 'other' })] })
  const pair = classify([c('2026-12-10', 'Received from Some Bank Account', 3000)], fromOther)
  eq('own transfer: a credit matching an imported payment cancels it', [pair[0].include, pair[0].cancels?.expense], [false, fromOther.expenses[0].id])
  const incomeOther = data({ oneOffs: [{ id: 'in1', name: 'x', amount: 4000, date: '2026-12-11', type: 'income', source: 'import' }] })
  const pairOut = classify([dr('2026-12-12', 'Paid to Some Account', 4000)], incomeOther)
  eq('own transfer: a payment matching imported money in cancels it', [pairOut[0].include, pairOut[0].cancels?.oneOff], [false, 'in1'])
  const small = classify([c('2026-12-10', 'Received from A Friend', 300)], data({ expenses: [exp('2026-12-10', 300, { source: 'import' })] }))
  eq('own transfer: small equal amounts are not paired', small[0].income, true)

  const dupes = markDuplicates(classify([c('2026-12-05', 'Received from A Friend', 450)], data()), [], [{ id: 'o', name: 'A Friend', amount: 450, date: '2026-12-05', type: 'income', source: 'import' }])
  eq('money in: importing the same statement twice skips it', [dupes[0].include, dupes[0].dupe], [false, true])

  const rent = { id: 'r', name: 'Rent', kind: 'fixed' as const, amount: 7000, dueDay: 3 }
  const paidMore = data({ plan: [rent], paid: [{ id: 'p', plan: 'r', date: '2026-12-03', amount: 7500 }] })
  approx('paid bills: paying 500 above the plan counts', breakdown(paidMore, cycleFor('2026-12-16', 1)).overpaid, 500)
  approx('paid bills: paying the plan amount changes nothing', breakdown(data({ plan: [rent], paid: [{ id: 'p', plan: 'r', date: '2026-12-03', amount: 7000 }] }), cycleFor('2026-12-16', 1)).overpaid, 0)
}

/* ---------- Bank check ---------- */
{
  const today = '2026-12-16'
  // Salary 31,000; rent 7,000 paid on the 3rd; a card bill of 2,000 due on the 20th; 5,000 savings kept in the bank.
  const base = data({
    startedOn: '2026-11-01',
    plan: [
      { id: 'r', name: 'Rent', kind: 'fixed', amount: 7000, dueDay: 3 },
      { id: 'c', name: 'Card', kind: 'credit', amount: 2000, dueDay: 20 },
      { id: 's', name: 'Savings', kind: 'saving', amount: 5000 },
    ],
    paid: [{ id: 'p', plan: 'r', date: '2026-12-03', amount: 7000 }],
    expenses: [exp('2026-12-05', 4000), exp('2026-12-16', 500)],
    banks: [{ account: 'Main', amount: 20000, date: '2026-12-15' }],
  })
  const s = snapshot(base, today)
  const check = bankCheck(base, s)!
  // Bank 20,000 − card 2,000 − savings 5,000 − 500 spent after the 15th = 12,500 free.
  approx('bank check: free by the bank', check.free, 12500)
  approx('bank check: GetSpare left (31,000 − 14,000 plan − 4,500 spent)', check.app, 12500)
  approx('bank check: they agree', check.gap, 0)
  const richer = { ...base, banks: [{ account: 'Main', amount: 23000, date: '2026-12-15' }] }
  const c2 = bankCheck(richer, snapshot(richer, today))!
  approx('bank check: 3,000 left from last month shows as a gap', c2.gap, 3000)
  const matched = matchBank(richer, c2, s.cycle, today, 'fix')
  approx('bank check: matching adds it to this month', snapshot(matched, today).remaining, 15500)
  const again = matchBank(matched, bankCheck(matched, snapshot(matched, today))!, s.cycle, today, 'fix2')
  eq('bank check: matching again keeps one correction', again.oneOffs.filter((o) => o.source === 'check').map((o) => o.amount), [3000])
}

/* ---------- Balances in statements ---------- */
{
  eq('balance: csv closing balance (newest first)', balanceFromRows([['Date', 'Narration', 'Debit', 'Credit', 'Balance'], ['16/12/2026', 'Shop', '100', '', '4,900.00'], ['15/12/2026', 'Salary', '', '5000', '5,000.00']]), { amount: 4900, date: '2026-12-16' })
  eq('balance: csv closing balance (oldest first)', balanceFromRows([['Date', 'Narration', 'Debit', 'Credit', 'Balance'], ['15/12/2026', 'Salary', '', '5000', '5,000.00'], ['16/12/2026', 'Shop', '100', '', '4,900.00']]), { amount: 4900, date: '2026-12-16' })
  const pdf = fromLines(['Account No: XXXXXXXX4321', 'Opening Balance  1,000.00', '01/12/2026  UPI SHOP  200.00  800.00', '02/12/2026  UPI CAFE  100.00  700.00'])
  eq('balance: bank pdf end balance and account', [pdf.balance, pdf.account], [{ amount: 700, date: '2026-12-02' }, '4321'])
  eq('account: digits from a header', findAccount('Statement of A/c No. 1234 5678 9012'), '9012')
}

/* ---------- Leftover maths ---------- */
{
  const d = data({ startedOn: '2026-11-01', expenses: [exp('2026-11-10', 1000)] })
  approx('leftover: November', cycleLeftover(d, cycleFor('2026-11-10', 1)), 31000 - 1000)
  approx('spent by day ignores other periods', spentByDay(d.expenses, cycleFor('2026-12-10', 1)).size, 0)
}

console.log(fails.length ? fails.join('\n') : '')
console.log(`${pass} passed, ${fails.length} failed`)
if (fails.length) process.exitCode = 1
