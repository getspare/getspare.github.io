/**
 * Turns raw statement lines into spends: a readable name, a brand when we know it,
 * a category, and whether it should be imported at all.
 */
import type { AppData, CategoryId, Expense } from './types'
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
  [/UBER/, 'uber'],
  [/AMAZON\s*NOW/, 'amazonnow'],
  [/AMAZON|AMZN/, 'amazon'],
  [/FLIPKART/, 'flipkart'],
  [/MYNTRA/, 'myntra'],
  [/RELIANCE\s*RETAIL.*AJIO|AJIO/, 'ajio'],
  [/MEESHO|FASHNEAR/, 'meesho'],
  [/NYKAA|FSN\s*E.?COMMERCE/, 'nykaa'],
  [/BIGTREE|BOOKMYSHOW/, 'bookmyshow'],
  [/PVR|INOX/, 'pvr'],
  [/NETFLIX/, 'netflix'],
  [/SPOTIFY/, 'spotify'],
  [/YOUTUBE|GOOGLE\s*\*?YOUTUBE/, 'youtube'],
  [/HOTSTAR|JIOHOTSTAR|NOVI\s*DIGITAL/, 'hotstar'],
  [/BHARTI\s*AIRTEL|AIRTEL/, 'airtel'],
  [/RELIANCE\s*JIO|\bJIO\b/, 'jio'],
  [/VODAFONE|\bVI\s*PREPAID|VODAFONEIDEA/, 'vi'],
  [/JUBILANT|DOMINO/, 'dominos'],
  [/MCDONALD|HARDCASTLE|CONNAUGHT\s*PLAZA/, 'mcdonalds'],
  [/\bKFC\b|DEVYANI/, 'kfc'],
  [/STARBUCKS|TATA\s*STARBUCKS/, 'starbucks'],
  [/BURGER\s*KING/, 'burgerking'],
  [/IRCTC/, 'irctc'],
  [/MAKEMYTRIP|MMT/, 'makemytrip'],
  [/REDBUS/, 'redbus'],
  [/INDIGO|INTERGLOBE/, 'indigo'],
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
  [/ZARA/, 'zara'],
  [/UNIQLO/, 'uniqlo'],
  [/IKEA/, 'ikea'],
  [/CROMA|INFINITI\s*RETAIL/, 'croma'],
]

/** Plain words that point to a category when the brand isn't known. */
const KEYWORDS: [RegExp, CategoryId][] = [
  [/RESTAURANT|CAFE|COFFEE|FOOD|BIRYANI|DHABA|BAKERY|PIZZA|KITCHEN|TIFFIN|CANTEEN|SWEETS|JUICE|CHAI|TEA\b/, 'food'],
  [/MART|KIRANA|GROCER|SUPERMARKET|PROVISION|VEGETABLE|FRUIT|DAIRY|MILK|MEAT|CHICKEN/, 'groceries'],
  [/FUEL|PETROL|DIESEL|FILLING|METRO|PARKING|FASTAG|TOLL|AUTO|CAB|TAXI/, 'transport'],
  [/PHARMA|MEDICAL|CHEMIST|HOSPITAL|CLINIC|DIAGNOSTIC|LAB\b|DENTAL|HEALTH/, 'health'],
  [/ELECTRICITY|POWER|BESCOM|MSEDCL|TATA\s*POWER|ADANI\s*ELEC|GAS\b|WATER\s*BILL|RECHARGE|BROADBAND|FIBERNET|DTH|POSTPAID|PREPAID|INSURANCE|LIC\b/, 'bills'],
  [/HOTEL|RESORT|OYO|AIRBNB|AIRLINE|AIRWAYS|RAILWAY|TRAVEL|TOURS|HOLIDAY/, 'travel'],
  [/MOVIE|CINEMA|GAMING|GAMES|CLUB|PUB|BAR\b|LOUNGE|EVENT|TICKET/, 'fun'],
  [/FASHION|APPAREL|CLOTH|FOOTWEAR|SHOES|ELECTRONIC|MOBILE|STORE|SHOP|RETAIL|LIFESTYLE/, 'shopping'],
  [/GIFT|FLOWER|FNP/, 'gifts'],
]

const SKIP: [RegExp, string][] = [
  [/\bSELF\b|OWN\s*A\/?C|TO\s*SELF|SELF\s*TRANSFER|SWEEP/, 'Transfer between your own accounts'],
  [/CREDIT\s*CARD|CC\s*(BILL|PAYMENT)|CARD\s*BILL|CRED\b|CRED\s*CLUB|AUTOPAY.*CARD/, 'Card bill: the spends were counted when you used the card'],
  [/PAY\s*LATER|PAYLATER|LAZYPAY|\bSIMPL\b|FLIPKART\s*PAY\s*LATER|POSTPE/, 'Pay Later bill: the spends were counted when you bought'],
  [/ZERODHA|GROWW|UPSTOX|KUVERA|COIN\b|MUTUAL\s*FUND|\bMF\b|\bSIP\b|\bPPF\b|\bNPS\b|RD\s*INST|FIXED\s*DEP|\bFD\b|SMALLCASE|INDMONEY/, 'Investment: part of your savings'],
]

const normal = (s: string) => ` ${s.toUpperCase().replace(/[^A-Z0-9&]+/g, ' ').replace(/\s+/g, ' ').trim()} `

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
  return txns.map((t, i) => {
    const text = normal(t.description)
    const base = { key: `${t.date}-${i}`, date: t.date, time: t.time, amount: Math.round(t.amount * 100) / 100 }

    if (t.type === 'credit') return { ...base, name: cleanName(t.description), category: 'other' as CategoryId, include: false, reason: 'Money in, not a spend' }
    if (t.type === 'transfer') return { ...base, name: cleanName(t.description), category: 'other' as CategoryId, include: false, reason: 'Transfer between your own accounts' }
    for (const [re, reason] of SKIP) if (re.test(text)) return { ...base, name: cleanName(t.description), category: 'other' as CategoryId, include: false, reason }

    // Payments to someone named on a plan item (a parent for "Send home", a landlord for rent) are already set aside.
    const toPlan = plan.find((p) => p.payee && p.payee.split(',').map((w) => w.trim().toUpperCase()).filter((w) => w.length >= 3).some((w) => text.includes(` ${w}`)))
    if (toPlan) return { ...base, name: toPlan.name, category: 'bills' as CategoryId, include: false, reason: `${toPlan.name}: already set aside in your plan` }

    const known = brandFor(text)

    // Your routines label what the bank shows only as a name. A known brand still wins.
    if (!known) {
      // With no times on the statement, a payment to a person (no shop words) can still match a routine by amount and day.
      const person = !KEYWORDS.some(([re]) => re.test(text)) && !/\bATM\b|CASH/.test(text)
      const r = matchRoutine(routines, { date: t.date, time: t.time, amount: t.amount, text, noTimeOk: !t.time && person })
      if (r) return { ...base, name: r.merchant ? findMerchant(r.merchant)?.name ?? r.name : r.name, category: r.category, merchant: r.merchant, include: true, routine: r.name }
    }

    const brand = known
    const m = findMerchant(brand)
    let category: CategoryId = m?.category ?? 'other'
    if (!m) for (const [re, c] of KEYWORDS) if (re.test(text)) {
      category = c
      break
    }
    const isCash = /\bATM\b|CASH\s*(WDL|WITHDRAW)|NWD\b/.test(text)
    const name = m?.name ?? (isCash ? 'Cash withdrawal' : cleanName(t.description))

    // A payment the size of a planned bill (rent, EMI, SIP…) is already set aside in Plan.
    // Only for sizeable payments to someone who isn't a known brand, and never for cash withdrawals.
    const planned = !brand && !isCash && t.amount >= 1000 ? plan.find((p) => Math.abs(p.amount - t.amount) <= Math.max(1, p.amount * 0.02)) : undefined
    if (planned) return { ...base, name, category: 'bills' as CategoryId, merchant: brand, include: false, reason: `Looks like ${planned.name}, already in your plan` }

    return { ...base, name, category, merchant: brand, include: true }
  })
}

/** Marks lines that match a spend you already logged (same day, same amount) so they aren't added twice. */
export function markDuplicates(rows: ImportRow[], existing: Expense[]): ImportRow[] {
  const seen = new Map<string, number>()
  for (const e of existing) {
    const k = `${e.date}|${Math.round(e.amount)}`
    seen.set(k, (seen.get(k) ?? 0) + 1)
  }
  return rows.map((r) => {
    const k = `${r.date}|${Math.round(r.amount)}`
    const n = seen.get(k) ?? 0
    if (n > 0 && r.include) {
      seen.set(k, n - 1)
      return { ...r, include: false, reason: 'Already logged in GetSpare' }
    }
    return r
  })
}
