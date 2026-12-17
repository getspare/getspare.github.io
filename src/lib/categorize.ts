/**
 * Turns raw statement lines into spends: a readable name, a brand when we know it,
 * a category, and whether it should be imported at all.
 */
import type { AppData, CategoryId, Expense, OneOff, PlanPayment } from './types'
import type { RawTxn } from './statement'
import { MERCHANTS, merchant as findMerchant } from './merchants'
import { matchRoutine, routinesOf } from './routines'

export interface ImportRow {
  key: string
  date: string
  time?: [number, number]
  amount: number
  name: string
  category: CategoryId
  merchant?: string
  include: boolean
  /** Why it's left out by default, shown under the row */
  reason?: string
  /** The routine that labelled it */
  routine?: string
  /** A payment to a person (not a shop or brand), so it can be tagged with "Who is this?" */
  person?: string
  /** Paying back money owed to a friend: the split it pays off */
  split?: string
  /** A plan item it belongs to (rent, send home, a Pay Later bill…), so it isn't counted again */
  planned?: string
  /** Money in that counts: added to that month's budget as income */
  income?: boolean
  /** The other half of a move between your own accounts, already imported from another statement */
  cancels?: { expense?: string; oneOff?: string }
  /** Already in GetSpare from an earlier import */
  dupe?: boolean
}

/** Whole-phrase match in normalised text: "AMIT" matches "PAID TO AMIT" but not "AMIT GOYAL". */
const hasPhrase = (text: string, phrase: string) => {
  const p = normal(phrase).trim()
  return p.length >= 3 && text.includes(` ${p} `)
}

/** The name shown on a statement line, for matching people: "Paid to A Person" → "A Person". */
export function payeeOf(description: string): string {
  return cleanName(description)
}

/** Company and payment names that don't look like the brand, as they appear on statements. */
const ALIASES: [RegExp, string][] = [
  // Bundl Technologies is Swiggy's company name; only lines that say Instamart are Instamart.
  [/INSTAMART/, 'instamart'],
  [/BUNDL|SWIGGY/, 'swiggy'],
  [/ZOMATO|ETERNAL\s*(LTD|LIMITED)/, 'zomato'],
  [/BLINK\s*COMMERCE|GROFERS|BLINKIT/, 'blinkit'],
  [/KIRANAKART|ZEPTO|ZEPTONOW/, 'zepto'],
  [/INNOVATIVE\s*RETAIL|BIGBASKET|BB\s*NOW|SUPERMARKET\s*GROCERY\s*SUPPLIES/, 'bigbasket'],
  [/ROPPEN|RAPIDO/, 'rapido'],
  [/ANI\s*TECHNOLOGIES|\bOLA\s*(CABS|MONEY)?\b|OLACABS/, 'ola'],
  [/\bUBER(?:\b|INDIA|TRIP|EATS)/, 'uber'],
  [/AMAZON\s*NOW/, 'amazonnow'],
  [/AMAZON|AMZN/, 'amazon'],
  [/FLIPKART/, 'flipkart'],
  [/MYNTRA/, 'myntra'],
  [/RELIANCE\s*RETAIL.*AJIO|AJIO/, 'ajio'],
  [/MEESHO|FASHNEAR/, 'meesho'],
  [/NYKAA|FSN\s*E.?COMMERCE/, 'nykaa'],
  [/BIGTREE|BOOKMYSHOW/, 'bookmyshow'],
  [/\bPVR\b|\bINOX\b/, 'pvr'],
  [/NETFLIX/, 'netflix'],
  [/SPOTIFY/, 'spotify'],
  [/YOUTUBE|GOOGLE\s*\*?YOUTUBE/, 'youtube'],
  [/HOTSTAR|JIOHOTSTAR|NOVI\s*DIGITAL/, 'hotstar'],
  [/BHARTI\s*AIRTEL|\bAIRTEL\b/, 'airtel'],
  [/RELIANCE\s*JIO|\bJIO\b/, 'jio'],
  [/VODAFONE|\bVI\s*PREPAID|VODAFONEIDEA/, 'vi'],
  [/JUBILANT|DOMINO/, 'dominos'],
  [/MCDONALD|HARDCASTLE|CONNAUGHT\s*PLAZA/, 'mcdonalds'],
  [/\bKFC\b|DEVYANI/, 'kfc'],
  [/STARBUCKS|TATA\s*STARBUCKS/, 'starbucks'],
  [/BURGER\s*KING/, 'burgerking'],
  [/IRCTC/, 'irctc'],
  [/MAKEMYTRIP|\bMMT\b/, 'makemytrip'],
  [/REDBUS/, 'redbus'],
  [/\bINDIGO\b|INTERGLOBE/, 'indigo'],
  [/AIR\s*INDIA/, 'airindia'],
  [/INDIAN\s*OIL|IOCL/, 'indianoil'],
  [/HPCL|HINDUSTAN\s*PETROLEUM/, 'hp'],
  [/BPCL|BHARAT\s*PETROLEUM/, 'bpcl'],
  [/APOLLO/, 'apollo'],
  [/PHARMEASY/, 'pharmeasy'],
  [/1MG|TATA\s*1MG/, '1mg'],
  [/CULT\s*FIT|CUREFIT/, 'cultfit'],
  [/DMART|AVENUE\s*SUPERMARTS/, 'dmart'],
  [/JIOMART/, 'jiomart'],
  [/DECATHLON/, 'decathlon'],
  [/LENSKART/, 'lenskart'],
  [/\bH\s*&\s*M\b|\bH AND M\b|HENNES/, 'hm'],
  [/\bZARA\b/, 'zara'],
  [/UNIQLO/, 'uniqlo'],
  [/\bIKEA\b/, 'ikea'],
  [/CROMA|INFINITI\s*RETAIL/, 'croma'],
]

/** Plain words that point to a category when the brand isn't known. */
const KEYWORDS: [RegExp, CategoryId][] = [
  [/RESTAURANT|\bCAFE|COFFEE|\bFOODS?\b|BIRYANI|DHABA|BAKERY|BAKERS|PIZZA|KITCHEN|TIFFIN|CANTEEN|SWEETS|JUICE|\bCHAI\b|\bTEA\b/, 'food'],
  [/MART\b|KIRANA|GROCER|SUPERMARKET|PROVISION|VEGETABLE|\bFRUITS?\b|DAIRY|\bMILK|\bMEAT|CHICKEN/, 'groceries'],
  [/\bFUELS?\b|PETROL|DIESEL|FILLING\s*STATION|\bMETRO\b|PARKING|FASTAG|\bTOLL\b|\bAUTO\b|\bCABS?\b|\bTAXI/, 'transport'],
  [/PHARMA|MEDICAL|CHEMIST|HOSPITAL|CLINIC|DIAGNOSTIC|\bLABS?\b|DENTAL|HEALTH/, 'health'],
  [/ELECTRICITY|\bPOWER\b|BESCOM|MSEDCL|ADANI\s*ELEC|\bGAS\b|WATER\s*BILL|RECHARGE|BROADBAND|FIBERNET|\bDTH\b|POSTPAID|PREPAID|INSURANCE|\bLIC\b/, 'bills'],
  [/HOTEL|RESORT|OYO|AIRBNB|AIRLINE|AIRWAYS|RAILWAY|TRAVEL|TOURS|HOLIDAY/, 'travel'],
  [/MOVIE|CINEMA|GAMING|\bGAMES\b|\bCLUB\b|\bPUB\b|\bBAR\b|LOUNGE|\bEVENTS?\b|TICKET/, 'fun'],
  [/FASHION|APPAREL|CLOTH|FOOTWEAR|\bSHOES\b|ELECTRONIC|\bMOBILES?\b|\bSTORES?\b|\bSHOPP?E?\b|\bSHOPPING\b|RETAIL|LIFESTYLE/, 'shopping'],
  [/\bGIFTS?\b|FLOWER|\bFNP\b/, 'gifts'],
]

const SKIP: [RegExp, string][] = [
  [/\bSELF\b|OWN\s*A\/?C|TO\s*SELF|SELF\s*TRANSFER|SWEEP/, 'Transfer between your own accounts'],
  [/ZERODHA|GROWW|UPSTOX|KUVERA|\bCOIN\b|MUTUAL\s*FUND|\bMF\b|\bSIP\b|\bPPF\b|\bNPS\b|\bRD\s*INST|FIXED\s*DEP|\bFD\b|SMALLCASE|INDMONEY/, 'Investment: part of your savings'],
]

/** Repayments of credit you took elsewhere. Planned ones are cut out; unplanned ones count as spending. */
const CREDIT_BILL = /CREDIT\s*CARD|CC\s*(BILL|PAYMENT)|CARD\s*BILL|\bCRED\b|CRED\s*CLUB|AUTOPAY.*CARD|PAY\s*LATER|PAYLATER|LAZYPAY|\bSIMPL\b|POSTPE|\bEMI\b|LOAN/

const normal = (s: string) => ` ${s.toUpperCase().replace(/[^A-Z0-9&]+/g, ' ').replace(/\s+/g, ' ').trim()} `

/** For brand and word matching: drop the bank part of UPI IDs ("98…@airtel", "name@jio"), which names the bank, not the shop. */
const forWords = (s: string) => normal(s.replace(/@[a-z0-9.\-]+/gi, ' '))

/** A readable name from a statement line: "UPI/DR/4123/ZOMATO LTD/YESB/…" → "Zomato Ltd". */
export function cleanName(description: string): string {
  let s = description
  const who = /(?:paid to|sent to|received from|self transfer to)\s+(.+)/i.exec(s)
  if (who) s = who[1]
  else if (/upi|imps|neft|pos|ach|nach/i.test(s) && /[/|-]/.test(s)) {
    // Banks separate the fields with "/", "|" or "-" (e.g. "UPI-PRIYA SINGH-priya@okaxis-UTIB0000001-6123…").
    const sep = /[/|]/.test(s) ? /[/|]/ : /-/
    const parts = s.split(sep).map((p) => p.trim())
    const words = parts.filter((p) => /[a-z]{3}/i.test(p) && !/^(upi|imps|neft|rtgs|pos|ach|nach|dr|cr|p2a|p2m|payment|pay|transfer|sent using|via)$/i.test(p) && !/@/.test(p) && !/^[A-Z]{4}0?[A-Z0-9]{0,7}$/.test(p))
    if (words.length) s = words.sort((a, b) => b.replace(/[^a-z ]/gi, '').length - a.replace(/[^a-z ]/gi, '').length)[0]
  }
  s = s
    .replace(/\S+@\S+/g, ' ')
    .replace(/\b\d{5,}\b/g, ' ')
    .replace(/\b(upi|ref|txn|id|no|transaction|payment|pvt|private|limited|ltd|india|technologies)\b\.?/gi, (m) => (/(ltd|limited|pvt|private|technologies|india)/i.test(m) ? '' : ' '))
    .replace(/[_*#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!s) return 'Payment'
  const title = s
    .toLowerCase()
    .split(' ')
    .map((w) => (w.length <= 2 && w !== 'to' ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ')
  return title.length > 40 ? `${title.slice(0, 38)}…` : title
}

function brandFor(text: string): string | undefined {
  for (const [re, id] of ALIASES) if (re.test(text)) return id
  const squashed = text.replace(/\s+/g, '')
  for (const m of MERCHANTS) {
    const key = m.name.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (key.length >= 5 && squashed.includes(key)) return m.id
  }
  return undefined
}

/** Classifies every line and marks which ones to import by default. */
export function classify(txns: RawTxn[], data: AppData): ImportRow[] {
  const plan = data.plan.filter((p) => p.kind !== 'income')
  const routines = routinesOf(data)
  const owed = data.splits.filter((x) => !x.settledOn)
  const paidSoFar = new Map<string, number>()
  for (const e of data.expenses) if (e.split) paidSoFar.set(e.split, (paidSoFar.get(e.split) ?? 0) + e.amount)

  // A plan item claims a line when one of its "Paid to" names, or its own name, appears in it.
  const planFor = (text: string) =>
    plan.find((p) => (p.payee ?? '').split(',').some((w) => hasPhrase(text, w))) ?? plan.find((p) => p.name.trim().split(/\s+/).length >= 2 && hasPhrase(text, p.name))

  const salary = data.settings.salary
  // Your own name on a line means money moved between your accounts. Only a full name counts, so a
  // first name shared with a friend isn't mistaken for you.
  const ownName = (data.settings.name ?? '').trim()
  const isOwnName = (words: string) => ownName.split(/\s+/).length >= 2 && hasPhrase(words, ownName)
  // Two statements from two of your accounts show one move twice: paid out of one, received in the other.
  // A large amount on the same or next day, already imported the other way round, is that move.
  const usedPairs = new Set<string>()
  const moved = (t: RawTxn, want: 'expense' | 'income'): string | undefined => {
    if (t.amount < 1000) return undefined
    const near = (d: string) => Math.abs(Date.parse(d) - Date.parse(t.date)) <= 86_400_000 * 1.01
    const hit =
      want === 'expense'
        ? data.expenses.find((e) => e.source === 'import' && !e.merchant && !e.split && !usedPairs.has(e.id) && Math.abs(e.amount - t.amount) < 0.5 && near(e.date))
        : data.oneOffs.find((o) => o.source === 'import' && o.type === 'income' && !usedPairs.has(o.id) && Math.abs(o.amount - t.amount) < 0.5 && near(o.date))
    if (hit) usedPairs.add(hit.id)
    return hit?.id
  }

  const rows: ImportRow[] = txns.map((t, i) => {
    const text = normal(t.description)
    const words = forWords(t.description)
    const base = { key: `${t.date}-${i}-${Math.round(t.amount * 100)}`, date: t.date, time: t.time, amount: Math.round(t.amount * 100) / 100 }
    const name0 = cleanName(t.description)

    const skip = { ...base, name: name0, category: 'other' as CategoryId, include: false }
    if (t.type === 'transfer') return { ...skip, reason: 'Transfer between your own accounts' }
    if (t.type === 'credit') {
      if (/SALARY|\bSAL\b|PAYROLL|STIPEND/.test(words) || (salary > 0 && t.amount >= salary * 0.7 && t.amount <= salary * 1.3)) return { ...skip, reason: 'Salary: already counted in your plan' }
      if (SKIP[0][0].test(words) || isOwnName(words)) return { ...skip, reason: 'Moved between your own accounts' }
      if (SKIP[1][0].test(words)) return { ...skip, reason: 'From your investments: not part of spending money' }
      const pair = moved(t, 'expense')
      if (pair) return { ...skip, reason: 'Moved between your own accounts: matches a payment in another statement', cancels: { expense: pair } }
      return { ...skip, include: true, income: true, reason: 'Money in: added to that month’s budget' }
    }
    for (const [re, reason] of SKIP) if (re.test(words)) return { ...skip, reason }
    if (isOwnName(words)) return { ...skip, reason: 'Moved between your own accounts' }
    const pairIn = moved(t, 'income')
    if (pairIn) return { ...skip, reason: 'Moved between your own accounts: matches money in from another statement', cancels: { oneOff: pairIn } }

    // 1. Something already in your plan: rent to your landlords, home to your family, a Pay Later bill…
    const toPlan = planFor(text)
    if (toPlan) {
      const diff = t.amount - toPlan.amount
      const note = diff > toPlan.amount * 0.05 && toPlan.amount > 0 && !(toPlan.payee ?? '').includes(',') ? ` (more than the ${Math.round(toPlan.amount)} planned)` : ''
      const label = name0.toLowerCase() === toPlan.name.toLowerCase() ? toPlan.name : `${toPlan.name} · ${name0}`
      return { ...base, name: label, category: 'bills' as CategoryId, include: false, planned: toPlan.id, person: name0, reason: `${toPlan.name}: already set aside in your plan${note}` }
    }

    // 2. Paying back a friend you owe.
    const friend = owed.find((x) => hasPhrase(text, x.friend) && t.amount <= x.amount - (paidSoFar.get(x.id) ?? 0) + 1)
    if (friend) {
      paidSoFar.set(friend.id, (paidSoFar.get(friend.id) ?? 0) + t.amount)
      return { ...base, name: `Paid back ${friend.friend}`, category: 'friends' as CategoryId, include: true, split: friend.id, person: name0 }
    }

    const known = brandFor(words)
    const isCash = /\bATM\b|CASH\s*(WDL|WITHDRAW)|\bNWD\b/.test(words)
    const shopWords = KEYWORDS.some(([re]) => re.test(words))
    const person = !known && !shopWords && !isCash && !CREDIT_BILL.test(words) ? name0 : undefined

    // 3. A card or Pay Later repayment that isn't in your plan: it's real spending you haven't counted elsewhere.
    if (CREDIT_BILL.test(words)) {
      const m = findMerchant(known)
      return { ...base, name: name0, category: 'bills' as CategoryId, merchant: m && m.category === 'bills' ? m.id : undefined, include: true, reason: 'Counted as spending. If it’s a monthly bill, add it to Credits in Plan.' }
    }

    // 4. Your routines label what the bank shows only as a name. A known brand still wins.
    if (!known) {
      const r = matchRoutine(routines, { date: t.date, time: t.time, amount: t.amount, text, noTimeOk: !t.time && !!person })
      if (r) return { ...base, name: r.merchant ? findMerchant(r.merchant)?.name ?? r.name : r.name, category: r.category, merchant: r.merchant, include: true, routine: r.name, person }
    }

    const m = findMerchant(known)
    let category: CategoryId = m?.category ?? 'other'
    if (!m) for (const [re, c] of KEYWORDS) if (re.test(words)) {
      category = c
      break
    }
    const name = m?.name ?? (isCash ? 'Cash withdrawal' : name0)

    // 5. A big payment to a person that exactly matches one plan item with nobody named yet: a likely guess, shown as one.
    if (person && t.amount >= 2000) {
      const same = plan.filter((p) => !p.payee && Math.abs(p.amount - t.amount) <= Math.max(1, p.amount * 0.01))
      if (same.length === 1) return { ...base, name, category: 'bills' as CategoryId, include: false, planned: same[0].id, person, reason: `Looks like ${same[0].name}. Tap “Who is this?” to confirm.` }
    }

    return { ...base, name, category, merchant: known, include: true, person }
  })
  return matchRefunds(txns, rows)
}

/**
 * A refund cancels the spend it refunds: money back from the same place, for the same amount,
 * within two weeks. Both lines are left out, so a cancelled order costs nothing.
 */
function matchRefunds(txns: RawTxn[], rows: ImportRow[]): ImportRow[] {
  const used = new Set<number>()
  const out = rows.slice()
  const who = (i: number) => brandFor(forWords(txns[i].description)) ?? normal(cleanName(txns[i].description)).trim()
  txns.forEach((t, i) => {
    if (t.type !== 'credit') return
    const looksLikeRefund = /REFUND|REVERS|CASHBACK|RETURN/.test(normal(t.description))
    for (let j = 0; j < txns.length; j++) {
      const d = txns[j]
      if (used.has(j) || d.type !== 'debit' || !out[j].include) continue
      const gap = (Date.parse(t.date) - Date.parse(d.date)) / 86_400_000
      if (gap < 0 || gap > 14 || Math.abs(d.amount - t.amount) > 0.5) continue
      if (who(i) !== who(j) && !looksLikeRefund) continue
      used.add(j)
      out[j] = { ...out[j], include: false, reason: `Refunded on ${t.date.slice(8, 10)}/${t.date.slice(5, 7)}` }
      out[i] = { ...out[i], include: false, income: false, reason: `Refund for ${out[j].name}` }
      break
    }
  })
  return out
}

export interface SalaryGuess {
  /** Day of the month it usually arrives */
  day: number
  amount: number
  count: number
}

/**
 * Finds your salary among the money that came in: lines that say salary or payroll,
 * or credits close to the salary you entered. Used to suggest the right payday.
 */
export function findSalary(txns: RawTxn[], data: AppData): SalaryGuess | null {
  const salary = data.settings.salary
  const hits = txns.filter((t) => {
    if (t.type !== 'credit') return false
    const text = normal(t.description)
    if (/SALARY|\bSAL\b|PAYROLL|STIPEND/.test(text)) return true
    return salary > 0 && t.amount >= salary * 0.7 && t.amount <= salary * 1.3
  })
  if (!hits.length) return null
  const days = new Map<number, number>()
  for (const h of hits) {
    const d = Number(h.date.slice(8, 10))
    days.set(d, (days.get(d) ?? 0) + 1)
  }
  const [day] = [...days.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]
  const amounts = hits.map((h) => h.amount).sort((a, b) => a - b)
  return { day, amount: amounts[Math.floor(amounts.length / 2)], count: hits.length }
}

/** Marks lines that match a spend you already logged (same day, same amount) so they aren't added twice. */
export function markDuplicates(rows: ImportRow[], existing: Expense[], incomes: OneOff[] = [], paid: PlanPayment[] = []): ImportRow[] {
  const count = (list: { date: string; amount: number }[]) => {
    const m = new Map<string, number>()
    for (const e of list) m.set(`${e.date}|${Math.round(e.amount)}`, (m.get(`${e.date}|${Math.round(e.amount)}`) ?? 0) + 1)
    return m
  }
  const spends = count(existing)
  const ins = count(incomes.filter((o) => o.type === 'income' && o.source === 'import'))
  const bills = count(paid)
  const take = (m: Map<string, number>, k: string) => {
    const n = m.get(k) ?? 0
    if (n > 0) m.set(k, n - 1)
    return n > 0
  }
  return rows.map((r) => {
    const k = `${r.date}|${Math.round(r.amount)}`
    if (r.income && r.include && take(ins, k)) return { ...r, include: false, dupe: true, reason: 'Already imported' }
    if (r.planned && !r.include && take(bills, k)) return { ...r, dupe: true, reason: 'Already recorded as paid' }
    if (!r.income && r.include && take(spends, k)) return { ...r, include: false, dupe: true, reason: 'Already logged in GetSpare' }
    return r
  })
}

export interface Recurring {
  key: string
  name: string
  /** Typical amount (the median) */
  amount: number
  /** Usual day of the month */
  day: number
  months: number
  merchant?: string
  kind: 'fixed' | 'credit'
  /** One of its lines, for "Who is this?" */
  sample: number
}

/**
 * Regular monthly payments in a statement: the same payee, about the same amount (±15%),
 * around the same date (±4 days), in at least three different months. Already-planned lines are skipped.
 */
const EVERYDAY = new Set<CategoryId>(['food', 'groceries', 'transport', 'shopping'])

export function findRecurring(txns: RawTxn[], rows: ImportRow[]): Recurring[] {
  const groups = new Map<string, { i: number; month: string; day: number; amount: number }[]>()
  rows.forEach((r, i) => {
    if (!r.include || r.planned || r.split || txns[i].type !== 'debit') return
    const key = r.merchant ?? normal(r.name).trim()
    // Everyday spending (food, groceries, rides, shopping) is never a monthly bill, even when it's steady.
    if (!key || r.name === 'Cash withdrawal' || EVERYDAY.has(r.category)) return
    groups.set(key, [...(groups.get(key) ?? []), { i, month: r.date.slice(0, 7), day: Number(r.date.slice(8, 10)), amount: r.amount }])
  })
  const out: Recurring[] = []
  for (const [key, list] of groups) {
    const months = new Set(list.map((x) => x.month))
    if (months.size < 3) continue
    const amounts = list.map((x) => x.amount).sort((a, b) => a - b)
    const median = amounts[Math.floor(amounts.length / 2)]
    // One payment per month, close to the typical amount and date.
    const days = list.map((x) => x.day).sort((a, b) => a - b)
    const day = days[Math.floor(days.length / 2)]
    const steady = [...months].filter((m) => list.some((x) => x.month === m && Math.abs(x.amount - median) <= median * 0.15 && Math.abs(x.day - day) <= 4))
    if (steady.length < 3 || list.length > months.size * 1.5 || median < 99) continue
    const r = rows[list[0].i]
    out.push({ key, name: r.name, amount: Math.round(median), day, months: steady.length, merchant: r.merchant, sample: list[0].i, kind: CREDIT_BILL.test(forWords(txns[list[0].i].description)) ? 'credit' : 'fixed' })
  }
  return out.sort((a, b) => b.amount - a.amount)
}
