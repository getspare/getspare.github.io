import { useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { parseStatement, NeedsPassword, Unreadable, type ParseResult } from '../lib/statement'
import { classify, markDuplicates, type ImportRow } from '../lib/categorize'
import { CATEGORIES } from '../lib/categories'
import { merchant } from '../lib/merchants'
import { addDays, fmtDayMonth, fromISO } from '../lib/dates'
import type { CategoryId } from '../lib/types'
import { Icon } from './Icon'
import { MerchantLogo } from './Merchant'
import { CategoryTile, Segmented, Tile, useOverlay } from './ui'

type Stage = 'pick' | 'reading' | 'password' | 'review'
type Range = '6' | '3' | 'all'

const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' })

/** Settings → Import a statement. Reads the file on this phone, then lets you review before adding anything. */
export function ImportFlow({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const { data, today, fmt, importExpenses } = useStore()
  const { toast } = useOverlay()
  const file = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<Stage>('pick')
  const [picked, setPicked] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [wrongPassword, setWrongPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ParseResult | null>(null)
  const [rows, setRows] = useState<ImportRow[]>([])
  const [range, setRange] = useState<Range>('6')

  const read = async (f: File, pw?: string) => {
    setError(null)
    setStage('reading')
    try {
      const r = await parseStatement(f, pw)
      setResult(r)
      setRows(markDuplicates(classify(r.txns, data), data.expenses))
      setStage('review')
      setPassword('')
    } catch (e) {
      if (e instanceof NeedsPassword) {
        setWrongPassword(e.wrong)
        setStage('password')
      } else {
        setError(e instanceof Unreadable ? e.message : 'Something went wrong reading this file.')
        setStage('pick')
      }
    }
  }

  const from = range === 'all' ? '0000' : addDays(today, range === '6' ? -183 : -92)
  const visible = useMemo(() => rows.filter((r) => r.date >= from && r.date <= today), [rows, from, today])
  const chosen = visible.filter((r) => r.include)
  const total = chosen.reduce((a, r) => a + r.amount, 0)
  const months = useMemo(() => {
    const m = new Map<string, ImportRow[]>()
    for (const r of [...visible].sort((a, b) => (a.date < b.date ? 1 : -1))) {
      const k = r.date.slice(0, 7)
      m.set(k, [...(m.get(k) ?? []), r])
    }
    return [...m.entries()]
  }, [visible])

  const toggle = (key: string) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, include: !r.include } : r)))
  const setCategory = (key: string, c: CategoryId) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, category: c, merchant: r.merchant && merchant(r.merchant)?.category === c ? r.merchant : undefined } : r)))

  const doImport = () => {
    const n = importExpenses(
      chosen.map((r) => {
        const d = fromISO(r.date)
        d.setHours(r.time?.[0] ?? 12, r.time?.[1] ?? 0)
        return { amount: r.amount, date: r.date, createdAt: d.getTime(), note: r.merchant ? '' : r.name, category: r.category, merchant: r.merchant }
      }),
    )
    toast(`Imported ${n} ${n === 1 ? 'spend' : 'spends'}`)
    onDone()
  }

  const header = (
    <div className="sheet-bar">
      <button type="button" className="icon-btn" onClick={stage === 'review' ? () => setStage('pick') : onBack} aria-label="Back">
        <Icon name="chevronLeft" size={18} strokeWidth={2.2} />
      </button>
      <strong>Import Statement</strong>
      <span className="icon-btn-spacer" />
    </div>
  )

  if (stage === 'reading') {
    return (
      <div className="form import">
        {header}
        <div className="import-reading">
          <span className="import-spinner" />
          <p>Reading {picked?.name ?? 'your statement'}…</p>
          <span className="muted">This happens on your phone. Nothing is uploaded.</span>
        </div>
      </div>
    )
  }

  if (stage === 'password') {
    return (
      <div className="form import">
        {header}
        <div className="import-intro">
          <Tile icon="info" color="var(--orange)" size={52} />
          <h3>{wrongPassword ? 'That password didn’t work' : 'This PDF is locked'}</h3>
          <p>Bank statements are often protected with a password your bank told you, like part of your name and date of birth. It’s only used to open the file on this phone.</p>
        </div>
        <div className="group">
          <div className="field">
            <span className="field-label">Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="PDF password" autoFocus autoComplete="off" onKeyDown={(e) => e.key === 'Enter' && picked && password && read(picked, password)} />
          </div>
        </div>
        <button type="button" className="btn-primary btn-wide" disabled={!password || !picked} onClick={() => picked && read(picked, password)}>
          Open
        </button>
      </div>
    )
  }

  if (stage === 'review' && result) {
    return (
      <div className="form import import-review">
        {header}
        <div className="card import-summary">
          <span className="eyebrow">{result.kind}</span>
          <strong>
            {chosen.length} {chosen.length === 1 ? 'spend' : 'spends'} · {fmt(total)}
          </strong>
          <span className="muted">
            {visible.length ? `${fmtDayMonth(visible.reduce((m, r) => (r.date < m ? r.date : m), today))} – ${fmtDayMonth(visible.reduce((m, r) => (r.date > m ? r.date : m), '0000'))}` : 'Nothing in this period'}
            {visible.length - chosen.length > 0 ? ` · ${visible.length - chosen.length} left out` : ''}
          </span>
        </div>
        <div className="pad">
          <Segmented
            label="Period"
            value={range}
            onChange={setRange}
            options={[
              { value: '6', label: '6 Months' },
              { value: '3', label: '3 Months' },
              { value: 'all', label: 'All' },
            ]}
          />
        </div>
        {visible.some((r) => r.routine) && (
          <p className="section-foot import-hint">
            {visible.filter((r) => r.routine).length} labelled by your routines (like office rides and lunch). Change them in Settings → Routines.
          </p>
        )}
        <p className="section-foot import-hint">Tap a line to leave it out or add it back. Tap an icon to change its category.</p>
        {months.map(([k, list]) => (
          <section key={k} className="section">
            <div className="section-head">
              <h2>{monthName.format(fromISO(`${k}-01`))}</h2>
              <span className="section-meta">{fmt(list.filter((r) => r.include).reduce((a, r) => a + r.amount, 0))}</span>
            </div>
            <div className="group">
              {list.map((r) => {
                const m = merchant(r.merchant)
                return (
                  <div key={r.key} className={`row import-row ${r.include ? '' : 'is-off'}`}>
                    <label className="import-icon" aria-label={`Category for ${r.name}`}>
                      {m ? <MerchantLogo m={m} size={34} /> : <CategoryTile id={r.category} size={34} />}
                      <select value={r.category} onChange={(e) => setCategory(r.key, e.target.value as CategoryId)}>
                        {CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button type="button" className="import-main" onClick={() => toggle(r.key)} aria-pressed={r.include}>
                      <span className="row-body">
                        <span className="row-title">{r.name}</span>
                        <span className="row-sub">
                          {fmtDayMonth(r.date)}
                          {r.time ? `, ${String(r.time[0] % 12 || 12)}:${String(r.time[1]).padStart(2, '0')} ${r.time[0] < 12 ? 'am' : 'pm'}` : ''}
                          {r.reason ? ` · ${r.reason}` : r.routine ? ` · your “${r.routine}” routine` : ''}
                        </span>
                      </span>
                      <span className="row-value">{fmt(r.amount)}</span>
                      <span className={`import-check ${r.include ? 'is-on' : ''}`}>{r.include && <Icon name="check" size={14} strokeWidth={2.6} />}</span>
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        ))}
        <div className="import-bar">
          <button type="button" className="btn-primary" disabled={!chosen.length} onClick={doImport}>
            Import {chosen.length} {chosen.length === 1 ? 'Spend' : 'Spends'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="form import">
      {header}
      <div className="import-intro">
        <Tile icon="download" color="var(--blue)" size={52} />
        <h3>Bring in your past spending</h3>
        <p>Add a Google Pay or bank statement and GetSpare fills in your history, so the Guide and Insights know your habits from day one.</p>
      </div>
      {error && <p className="import-error">{error}</p>}
      <button type="button" className="btn-primary btn-wide" onClick={() => file.current?.click()}>
        Choose Statement
      </button>
      <input
        ref={file}
        type="file"
        accept=".pdf,.csv,.xlsx,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setPicked(f)
          read(f)
        }}
      />
      <div className="group import-how">
        <div className="import-step">
          <b>Google Pay</b>
          <span>Open Google Pay → See transaction history → ⋮ → Get Statement → choose 3 or 6 months → save the PDF.</span>
        </div>
        <div className="import-step">
          <b>Your bank</b>
          <span>In net banking or the bank app, download your account statement as PDF, CSV or Excel.</span>
        </div>
      </div>
      <p className="section-foot">Read on this phone only; the file is never uploaded. You review every spend before it’s added, and money you received, transfers to yourself, card bills and investments are left out for you.</p>
    </div>
  )
}
