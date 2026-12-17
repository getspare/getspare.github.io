/**
 * Reads bank and UPI statements on the phone: Google Pay PDF, bank PDF, CSV or Excel.
 * Nothing is uploaded. The output is a plain list of dated debits and credits;
 * categorize.ts decides what each one was.
 */
import { toISO } from './dates'

export interface RawTxn {
  date: string
  /** Hour and minute, when the statement shows a time */
  time?: [number, number]
  amount: number
  type: 'debit' | 'credit' | 'transfer'
  description: string
}

export interface ParseResult {
  txns: RawTxn[]
  /** What kind of statement it looked like */
  kind: 'Google Pay statement' | 'bank statement' | 'spreadsheet'
  /** The balance at the end of the statement, when it shows one (bank statements do, Google Pay doesn't) */
  balance?: { amount: number; date: string }
  /** Last four digits of the account number, when the statement shows it */
  account?: string
}

/** "A/c No: XXXXXXX1234" → "1234" */
export function findAccount(text: string): string | undefined {
  const m = /\b(?:a\/?c|account)\s*(?:no\.?|number|num)?\s*[:.\-]?\s*[x*\d\s-]{0,18}(\d{4})\b/i.exec(text)
  return m?.[1]
}

/** Picks the balance at the end: the latest date; on that date, the last line in date order. */
function endBalance(list: { date: string; amount: number }[]): { amount: number; date: string } | undefined {
  if (!list.length) return undefined
  const ascending = list[0].date <= list[list.length - 1].date
  const latest = list.reduce((a, x) => (x.date > a ? x.date : a), list[0].date)
  const same = list.filter((x) => x.date === latest)
  const pick = ascending ? same[same.length - 1] : same[0]
  return { amount: pick.amount, date: pick.date }
}

/** The closing balance column of a spreadsheet statement. */
export function balanceFromRows(rows: unknown[][]): { amount: number; date: string } | undefined {
  const text = (v: unknown) => (v == null ? '' : v instanceof Date ? toISO(v) : String(v)).trim()
  for (let r = 0; r < Math.min(rows.length, 60); r++) {
    const h = rows[r].map((c) => text(c).toLowerCase())
    const bal = h.findIndex((x) => has(x, 'balance'))
    const date = h.findIndex((x) => has(x, 'date') && !has(x, 'value date'))
    if (bal < 0 || date < 0) continue
    const list: { date: string; amount: number }[] = []
    for (const row of rows.slice(r + 1)) {
      const d = cellDate(row[date])
      const a = toAmount(row[bal])
      if (d && a != null) list.push({ date: d, amount: a })
    }
    return endBalance(list)
  }
  return undefined
}

export class NeedsPassword extends Error {
  wrong: boolean
  constructor(wrong: boolean) {
    super(wrong ? 'Wrong password' : 'Password needed')
    this.wrong = wrong
  }
}

export class Unreadable extends Error {}

/* ---------- Dates and amounts ---------- */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*'

const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y))
const valid = (y: number, m: number, d: number) => y > 2000 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31

/** Finds the first date in a piece of text. Indian statements put the day first. */
export function findDate(text: string): { iso: string; index: number } | null {
  const patterns: [RegExp, (m: RegExpExecArray) => [number, number, number]][] = [
    [new RegExp(`\\b(\\d{1,2})[\\s\\-/]+${MON}[\\s,\\-/]+(\\d{2,4})\\b`, 'i'), (m) => [fullYear(m[3]), MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, Number(m[1])]],
    [new RegExp(`\\b${MON}\\s+(\\d{1,2}),?\\s+(\\d{4})\\b`, 'i'), (m) => [Number(m[3]), MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, Number(m[2])]],
    [/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => [Number(m[1]), Number(m[2]), Number(m[3])]],
    [/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})\b/, (m) => [fullYear(m[3]), Number(m[2]), Number(m[1])]],
  ]
  let best: { iso: string; index: number } | null = null
  for (const [re, pick] of patterns) {
    const m = re.exec(text)
    if (!m) continue
    const [y, mo, d] = pick(m)
    if (!valid(y, mo, d)) continue
    if (!best || m.index < best.index) best = { iso: toISO(new Date(y, mo - 1, d)), index: m.index }
  }
  return best
}

function cellDate(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return toISO(new Date(v.getFullYear(), v.getMonth(), v.getDate()))
  if (typeof v === 'number' && v > 30000 && v < 80000) {
    // Excel serial date
    const d = new Date(Math.round((v - 25569) * 86400000))
    return toISO(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  }
  if (typeof v === 'string') return findDate(v)?.iso ?? null
  return null
}

function findTime(text: string): [number, number] | undefined {
  const m = /\b(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?\b/i.exec(text)
  if (!m) return undefined
  let h = Number(m[1])
  const min = Number(m[2])
  if (m[3]) {
    const pm = m[3].toLowerCase() === 'pm'
    if (pm && h < 12) h += 12
    if (!pm && h === 12) h = 0
  }
  return h < 24 && min < 60 ? [h, min] : undefined
}

/** "₹1,23,456.50", "Rs. 350", "1,234.00 Dr", "-450" → number (negative for debits when marked). */
export function toAmount(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null
  if (typeof v !== 'string') return null
  const s = v.trim()
  if (!s) return null
  const m = /(-)?\s*(?:₹|rs\.?|inr)?\s*(-)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(cr|dr)?\b/i.exec(s)
  if (!m) return null
  const n = Number(m[3].replace(/,/g, ''))
  if (!isFinite(n)) return null
  const negative = !!(m[1] || m[2]) || (m[4] ?? '').toLowerCase() === 'dr'
  return negative ? -n : n
}

/* ---------- Spreadsheets and CSV ---------- */

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  const delim = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === delim) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

const has = (h: string, ...words: string[]) => words.some((w) => h.includes(w))

/** Works out which column is which from the header row, then reads every line under it. */
export function fromRows(rows: unknown[][]): RawTxn[] {
  const text = (v: unknown) => (v == null ? '' : v instanceof Date ? toISO(v) : String(v)).trim()
  let headerAt = -1
  let cols = { date: -1, desc: [] as number[], debit: -1, credit: -1, amount: -1, type: -1, status: -1, time: -1 }

  for (let r = 0; r < Math.min(rows.length, 60); r++) {
    const h = rows[r].map((c) => text(c).toLowerCase())
    const date = h.findIndex((x) => has(x, 'date') && !has(x, 'value date'))
    const dateAny = date >= 0 ? date : h.findIndex((x) => has(x, 'date'))
    const debit = h.findIndex((x) => has(x, 'debit', 'withdrawal', 'withdrawl', 'paid out', 'dr amount') || x === 'dr')
    const credit = h.findIndex((x) => has(x, 'credit', 'deposit', 'paid in', 'cr amount') || x === 'cr')
    const amount = h.findIndex((x) => has(x, 'amount') && !has(x, 'balance'))
    if (dateAny >= 0 && (debit >= 0 || amount >= 0)) {
      headerAt = r
      cols = {
        date: dateAny,
        desc: h.map((x, i) => (has(x, 'narration', 'description', 'particular', 'detail', 'remark', 'payee', 'merchant', 'to/from', 'beneficiary', 'name') ? i : -1)).filter((i) => i >= 0),
        debit,
        credit,
        amount: debit >= 0 ? -1 : amount,
        type: h.findIndex((x) => x === 'type' || has(x, 'dr/cr', 'cr/dr', 'debit/credit', 'transaction type')),
        status: h.findIndex((x) => has(x, 'status')),
        time: h.findIndex((x) => has(x, 'time') && !has(x, 'date')),
      }
      break
    }
  }
  if (headerAt < 0) throw new Unreadable("Couldn't find the date and amount columns.")

  // One signed amount column with no type: minus is money out, plus is money in, but only when the
  // file uses both signs. A file of only positive numbers is a list of spends.
  const body = rows.slice(headerAt + 1)
  const signed = cols.amount >= 0 && cols.type < 0 && body.some((r) => (toAmount(r[cols.amount]) ?? 0) < 0) && body.some((r) => (toAmount(r[cols.amount]) ?? 0) > 0)
  const CR = /^(cr|c|credit|credited|received|refund|deposit|in)\b|\bcr\.?$/
  const DR = /^(dr|d|debit|debited|paid|sent|withdrawal|out)\b|\bdr\.?$/

  const out: RawTxn[] = []
  for (const row of body) {
    const date = cellDate(row[cols.date])
    if (!date) continue
    const description = cols.desc.map((i) => text(row[i])).filter(Boolean).join(' ') || text(row.find((c, i) => i !== cols.date && typeof c === 'string' && /[a-z]{3}/i.test(c)))
    const typeText = cols.type >= 0 ? text(row[cols.type]).toLowerCase() : ''
    let amount: number | null = null
    let type: RawTxn['type'] = 'debit'
    if (cols.debit >= 0) {
      const d = toAmount(row[cols.debit])
      const c = cols.credit >= 0 ? toAmount(row[cols.credit]) : null
      if (d && Math.abs(d) > 0) amount = Math.abs(d)
      else if (c && Math.abs(c) > 0) {
        amount = Math.abs(c)
        type = 'credit'
      }
    } else if (cols.amount >= 0) {
      const a = toAmount(row[cols.amount])
      if (a == null || a === 0) continue
      amount = Math.abs(a)
      const marked = typeText || text(row[cols.amount]).toLowerCase().replace(/[\d,.₹\s-]+/g, ' ').trim()
      type = CR.test(marked) ? 'credit' : DR.test(marked) ? 'debit' : signed && a > 0 ? 'credit' : 'debit'
    }
    if (!amount) continue
    const status = cols.status >= 0 ? text(row[cols.status]).toLowerCase() : typeText
    if (has(status, 'fail', 'declin', 'pending', 'revers', 'cancel')) continue
    out.push({ date, time: findTime(cols.time >= 0 ? text(row[cols.time]) : text(row[cols.date])), amount, type, description })
  }
  return out
}

/* ---------- PDF ---------- */

async function pdfLines(file: File, password?: string): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  let doc
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password }).promise
  } catch (e) {
    const err = e as { name?: string; code?: number }
    if (err.name === 'PasswordException') throw new NeedsPassword(err.code === 2)
    throw new Unreadable("This PDF couldn't be opened.")
  }
  const lines: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    // Group words into lines by their height on the page, then read each line left to right.
    const rows: { y: number; parts: { x: number; w: number; s: string }[] }[] = []
    for (const it of content.items as { str: string; transform: number[]; width: number }[]) {
      if (!it.str || !it.str.trim()) continue
      const x = it.transform[4]
      const y = it.transform[5]
      let row = rows.find((r) => Math.abs(r.y - y) < 3)
      if (!row) rows.push((row = { y, parts: [] }))
      row.parts.push({ x, w: it.width ?? 0, s: it.str })
    }
    rows.sort((a, b) => b.y - a.y)
    for (const r of rows) {
      // Words in the same column get one space; a wide gap means a new column, marked with two.
      const parts = r.parts.sort((a, b) => a.x - b.x)
      let line = ''
      let end = -Infinity
      for (const q of parts) {
        const gap = q.x - end
        line += line ? (gap > 12 ? '  ' : gap > 0.8 || /\s$/.test(line) ? ' ' : '') : ''
        line += q.s.replace(/\s+/g, ' ').trim()
        end = q.x + q.w
      }
      lines.push(line)
    }
  }
  return lines
}

const MONEY = /(?:₹|rs\.?\s?|inr\s?)\s?-?\d[\d,]*(?:\.\d{1,2})?|-?\b\d{1,3}(?:,\d{2,3})+(?:\.\d{2})\b|-?\b\d+\.\d{2}\b/gi

/** Splits statement text into one block per transaction (each starts with a date) and reads each block. */
export function fromLines(lines: string[]): ParseResult {
  const all = lines.join('\n')
  // Google Pay style: lines that say who was paid. Transaction IDs are optional (some exports and lists leave them out).
  const gpay = (all.match(/paid\s+to|received\s+from|self\s+transfer\s+to/gi) ?? []).length >= 3

  const blocks: string[][] = []
  for (const line of lines) {
    const d = findDate(line)
    // A new transaction starts with a date near the start of the line.
    if (d && d.index < 14) blocks.push([line])
    else if (blocks.length) blocks[blocks.length - 1].push(line)
  }

  const out: RawTxn[] = []
  // The opening balance (often in the header, above the first dated line) tells the first line's direction.
  const opening = lines.find((l) => /opening balance/i.test(l))
  const openNums = opening ? [...opening.matchAll(MONEY)].map((m) => toAmount(m[0])).filter((n): n is number => n != null) : []
  let prevBalance: number | null = openNums.length ? openNums[openNums.length - 1] : null
  const balances: { date: string; amount: number }[] = []
  for (const b of blocks) {
    const text = b.join('  ')
    const date = findDate(text)
    if (!date) continue
    if (/opening balance|closing balance|statement period|page \d+ of/i.test(text) && !/paid to|received from|upi/i.test(text)) {
      // The opening balance tells the first line's direction.
      const ob = /opening balance/i.test(text) ? [...text.matchAll(MONEY)].map((m) => toAmount(m[0])).filter((n): n is number => n != null).pop() : undefined
      if (ob != null && prevBalance == null) prevBalance = ob
      continue
    }
    const monies = [...text.slice(date.index + 6).matchAll(MONEY)].map((m) => m[0])
    if (!monies.length) continue

    if (gpay) {
      const rupee = monies.find((m) => /₹|rs|inr/i.test(m)) ?? monies[0]
      const amount = Math.abs(toAmount(rupee) ?? 0)
      if (!amount) continue
      const who = /(paid\s+to|sent\s+to|received\s+from|self\s+transfer\s+to)\s+(.+?)(?=\s{2,}|upi transaction|paid by|credited to|debited from|[+-]?₹|$)/i.exec(text)
      const verb = (who?.[1] ?? '').toLowerCase().replace(/\s+/g, ' ')
      out.push({
        date: date.iso,
        time: findTime(text),
        amount,
        type: verb.startsWith('received') ? 'credit' : verb.startsWith('self') ? 'transfer' : 'debit',
        description: who ? `${who[1]} ${who[2]}`.trim() : text.slice(0, 80),
      })
      continue
    }

    // Bank statement: the last number is usually the running balance; its change tells debit from credit.
    const nums = monies.map((m) => toAmount(m)).filter((n): n is number => n != null)
    if (!nums.length) continue
    if (nums.length >= 2) balances.push({ date: date.iso, amount: nums[nums.length - 1] })
    // Dr/Cr only counts right next to an amount: "CREDIT CARD PAYMENT" in a narration is not a direction.
    // A Dr/Cr after the last number belongs to the running balance, so it's left out.
    const found = [...text.matchAll(MONEY)]
    const head = found.length >= 2 ? text.slice(0, found[found.length - 1].index) : text
    const explicit = /\d\s*\(?dr\b\)?|\bdr\.?\s*(?:₹|rs|inr)?\s*\d/i.test(head) ? 'debit' : /\d\s*\(?cr\b\)?|\bcr\.?\s*(?:₹|rs|inr)?\s*\d/i.test(head) ? 'credit' : null
    let amount = Math.abs(nums[0])
    let type: RawTxn['type'] = explicit ?? 'debit'
    if (nums.length >= 2) {
      const balance = nums[nums.length - 1]
      amount = Math.abs(nums[nums.length - 2])
      if (prevBalance != null) {
        const diff = Math.abs(balance - prevBalance)
        // When the balance moved by one of the amounts on the line, that's the amount and its direction.
        if (nums.slice(0, -1).some((n) => Math.abs(Math.abs(n) - diff) < 0.01)) {
          amount = diff
          type = balance < prevBalance ? 'debit' : 'credit'
        } else if (!explicit) type = balance < prevBalance - 0.001 ? 'debit' : 'credit'
      }
      prevBalance = balance
    }
    if (!amount) continue
    const description = text
      .slice(date.index)
      .replace(MONEY, ' ')
      .replace(/\b\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}\b/g, ' ')
      .replace(new RegExp(`\\b\\d{1,2}[\\s\\-]${MON}[\\s,\\-]+\\d{2,4}\\b`, 'gi'), ' ')
      .replace(/\s+/g, ' ')
      .trim()
    out.push({ date: date.iso, time: findTime(text), amount, type, description })
  }
  if (!out.length) throw new Unreadable("Couldn't find any transactions in this PDF.")
  if (gpay) return { txns: out, kind: 'Google Pay statement' }
  // A closing balance line wins over the last running balance.
  const closing = lines.find((l) => /closing balance/i.test(l))
  const closeNums = closing ? [...closing.matchAll(MONEY)].map((m) => toAmount(m[0])).filter((n): n is number => n != null) : []
  const last = endBalance(balances)
  const balance = closeNums.length && last ? { amount: closeNums[closeNums.length - 1], date: last.date } : last
  return { txns: out, kind: 'bank statement', balance, account: findAccount(all) }
}

/* ---------- Entry point ---------- */

export async function parseStatement(file: File, password?: string): Promise<ParseResult> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return fromLines(await pdfLines(file, password))
  const sheet = (rows: unknown[][]): ParseResult => ({
    txns: fromRows(rows),
    kind: 'spreadsheet',
    balance: balanceFromRows(rows),
    account: findAccount(rows.slice(0, 30).map((r) => r.join(' ')).join(' ')),
  })
  if (name.endsWith('.csv') || file.type === 'text/csv' || name.endsWith('.txt')) return sheet(parseCsv(await file.text()))
  if (name.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser')
    return sheet(await readSheet(file))
  }
  if (name.endsWith('.xls')) throw new Unreadable('Old .xls files can’t be read. Open it and save as .xlsx or .csv, or download the PDF instead.')
  throw new Unreadable('Choose a PDF, CSV or Excel (.xlsx) statement.')
}
