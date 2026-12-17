import { useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { parseStatement, NeedsPassword, Unreadable, type ParseResult } from '../lib/statement'
import { classify, findRecurring, findSalary, markDuplicates, type ImportRow } from '../lib/categorize'
import { ordinal } from '../lib/dates'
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
  const { data, today, fmt, importStatement, savePlanItem, updateSettings } = useStore()
  const { toast } = useOverlay()
  const file = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<Stage>('pick')
  const [picked, setPicked] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [wrongPassword, setWrongPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ParseResult | null>(null)
  // Your changes on top of the automatic sorting. Rows are re-sorted whenever your plan changes,
  // so tagging someone as Rent updates every line paid to them.
  const [overrides, setOverrides] = useState<Record<string, { include?: boolean; category?: CategoryId }>>({})
  const [tagging, setTagging] = useState<ImportRow | null>(null)
  const rows = useMemo<ImportRow[]>(() => {
    if (!result) return []
    return markDuplicates(classify(result.txns, data), data.expenses, data.oneOffs, data.paid).map((r) => {
      const o = overrides[r.key]
      if (!o) return r
      const category = o.category ?? r.category
      return { ...r, include: o.include ?? r.include, category, merchant: o.category && r.merchant && merchant(r.merchant)?.category !== o.category ? undefined : r.merchant }
    })
  }, [result, data, overrides])
  const salary = useMemo(() => (result ? findSalary(result.txns, data) : null), [result, data])
  const regular = useMemo(() => (result ? findRecurring(result.txns, rows) : []), [result, rows])
  const [range, setRange] = useState<Range>('6')

  const read = async (f: File, pw?: string) => {
    setError(null)
    setStage('reading')
    try {
      const r = await parseStatement(f, pw)
      setResult(r)
      setOverrides({})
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
  const chosen = visible.filter((r) => r.include && !r.income)
  const total = chosen.reduce((a, r) => a + r.amount, 0)
  const moneyIn = visible.filter((r) => r.include && r.income)
  const inTotal = moneyIn.reduce((a, r) => a + r.amount, 0)
  const bills = visible.filter((r) => r.planned && !r.include && !r.dupe)
  const anything = chosen.length + moneyIn.length + bills.length > 0 || !!result?.balance
  const months = useMemo(() => {
    const m = new Map<string, ImportRow[]>()
    for (const r of [...visible].sort((a, b) => (a.date < b.date ? 1 : -1))) {
      const k = r.date.slice(0, 7)
      m.set(k, [...(m.get(k) ?? []), r])
    }
    return [...m.entries()]
  }, [visible])

  const toggle = (key: string) => setOverrides((o) => ({ ...o, [key]: { ...o[key], include: !(rows.find((r) => r.key === key)?.include ?? false) } }))
  const setCategory = (key: string, c: CategoryId) => setOverrides((o) => ({ ...o, [key]: { ...o[key], category: c } }))

  /** "Who is this?": remember the person on a plan item, or forget them so their payments count as spending. */
  const tagAs = (row: ImportRow, planId: string | null) => {
    const who = row.person?.trim()
    if (!who) return
    const strip = (payee?: string) => (payee ?? '').split(',').map((w) => w.trim()).filter((w) => w && w.toLowerCase() !== who.toLowerCase())
    for (const p of data.plan) {
      const names = strip(p.payee)
      const want = p.id === planId ? [...names, who] : names
      if (want.join(',') !== (p.payee ?? '').split(',').map((w) => w.trim()).filter(Boolean).join(',')) savePlanItem({ ...p, payee: want.join(', ') || undefined })
    }
    // Clear manual choices for this person's lines so the new rule applies to all of them.
    setOverrides((o) => Object.fromEntries(Object.entries(o).filter(([k]) => rows.find((x) => x.key === k)?.person?.toLowerCase() !== who.toLowerCase())))
    setTagging(null)
  }

  const doImport = () => {
    const cancels = visible.filter((r) => r.cancels)
    importStatement({
      spends: chosen.map((r) => {
        const d = fromISO(r.date)
        d.setHours(r.time?.[0] ?? 12, r.time?.[1] ?? 0)
        return { amount: r.amount, date: r.date, createdAt: d.getTime(), note: r.merchant ? '' : r.name, category: r.category, merchant: r.merchant, split: r.split }
      }),
      income: moneyIn.map((r) => ({ name: r.name, amount: r.amount, date: r.date, type: 'income' as const })),
      paid: bills.map((r) => ({ plan: r.planned!, date: r.date, amount: r.amount })),
      cancelExpenses: cancels.flatMap((r) => (r.cancels?.expense ? [r.cancels.expense] : [])),
      cancelIncome: cancels.flatMap((r) => (r.cancels?.oneOff ? [r.cancels.oneOff] : [])),
      bank: result?.balance ? { account: result.account ? `••${result.account}` : result.kind === 'spreadsheet' ? 'Spreadsheet account' : 'Bank account', ...result.balance } : undefined,
    })
    const parts = [
      chosen.length ? `${chosen.length} ${chosen.length === 1 ? 'spend' : 'spends'}` : '',
      moneyIn.length ? `${fmt(inTotal)} in` : '',
      bills.length ? `${bills.length} ${bills.length === 1 ? 'bill' : 'bills'} paid` : '',
    ].filter(Boolean)
    toast(`Imported ${parts.join(' · ') || 'your balance'}`)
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
          {(moneyIn.length > 0 || bills.length > 0) && (
            <span className="muted">
              {[moneyIn.length ? `+${fmt(inTotal)} money in, added to the months it came` : '', bills.length ? `${bills.length} plan ${bills.length === 1 ? 'payment' : 'payments'} marked paid` : ''].filter(Boolean).join(' · ')}
            </span>
          )}
          <span className="muted">
            {visible.length ? `${fmtDayMonth(visible.reduce((m, r) => (r.date < m ? r.date : m), today))} – ${fmtDayMonth(visible.reduce((m, r) => (r.date > m ? r.date : m), '0000'))}` : 'Nothing in this period'}
            {visible.length - chosen.length > 0 ? ` · ${visible.length - chosen.length} left out` : ''}
          </span>
        </div>
        {result.balance ? (
          <div className="card import-payday">
            <div>
              <strong>Balance {fmt(result.balance.amount)} on {fmtDayMonth(result.balance.date)}</strong>
              <span>Saved for the Bank Check in Plan, which lines GetSpare up with what your bank really holds.</span>
            </div>
          </div>
        ) : result.kind === 'Google Pay statement' ? (
          <p className="section-foot import-hint">Google Pay statements don’t show your balance, salary, card spends or auto-debits. To line GetSpare up with your bank, add your balance in Plan → Bank Check.</p>
        ) : null}
        {salary && salary.day !== data.settings.payday && (
          <div className="card import-payday">
            <div>
              <strong>Your salary lands on the {ordinal(salary.day)}</strong>
              <span>
                Found {salary.count} salary {salary.count === 1 ? 'payment' : 'payments'} of about {fmt(salary.amount)}. GetSpare thinks your payday is the {ordinal(data.settings.payday)}, so spends before your salary would land in the wrong month.
              </span>
            </div>
            <button type="button" className="btn-tinted" onClick={() => updateSettings({ payday: salary.day })}>
              Use the {ordinal(salary.day)}
            </button>
          </div>
        )}
        {regular.length > 0 && (
          <section className="section">
            <div className="section-head">
              <h2>Regular Payments</h2>
            </div>
            <div className="group">
              {regular.slice(0, 6).map((g) => (
                <div key={g.key} className="row">
                  <span className="row-body">
                    <span className="row-title">{g.name}</span>
                    <span className="row-sub">
                      {fmt(g.amount)} around the {ordinal(g.day)} · {g.months} months
                    </span>
                  </span>
                  {rows[g.sample]?.person && (
                    <button type="button" className="import-who" onClick={() => setTagging(rows[g.sample])} aria-label={`Who is ${g.name}?`}>
                      <Icon name="person" size={15} strokeWidth={2.2} />
                    </button>
                  )}
                  <button type="button" className="btn-tinted import-add" onClick={() => savePlanItem({ kind: g.kind, name: g.name, amount: g.amount, dueDay: g.day, payee: g.name })}>
                    Add to Plan
                  </button>
                </div>
              ))}
            </div>
            <p className="section-foot">Monthly bills belong in your Plan: they’re set aside on payday instead of eating into each day.</p>
          </section>
        )}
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
              <span className="section-meta">{fmt(list.filter((r) => r.include && !r.income).reduce((a, r) => a + r.amount, 0))}</span>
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
                      <span className={`row-value ${r.income && r.include ? 'tone-good' : ''}`}>
                        {r.income ? '+' : ''}
                        {fmt(r.amount)}
                      </span>
                      <span className={`import-check ${r.include ? 'is-on' : ''}`}>{r.include && <Icon name="check" size={14} strokeWidth={2.6} />}</span>
                    </button>
                    {r.person && (
                      <button type="button" className="import-who" onClick={() => setTagging(r)} aria-label={`Who is ${r.person}?`}>
                        <Icon name="person" size={15} strokeWidth={2.2} />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        ))}
        {tagging && (
          <div className="import-who-panel" role="dialog" aria-label={`Who is ${tagging.person}?`}>
            <div className="sheet-backdrop" onClick={() => setTagging(null)} />
            <div className="import-who-card">
              <strong>Who is {tagging.person}?</strong>
              <span className="muted">Every payment to them, now and in future imports, follows this.</span>
              <div className="group">
                {data.plan
                  .filter((p) => p.kind !== 'income')
                  .map((p) => (
                    <button key={p.id} type="button" className="row" onClick={() => tagAs(tagging, p.id)}>
                      <span className="row-body">
                        <span className="row-title">{p.name}</span>
                        <span className="row-sub">{p.kind === 'fixed' ? 'Fixed cost' : p.kind === 'credit' ? 'Credit' : 'Savings'} · already set aside, not counted again</span>
                      </span>
                      {tagging.planned === p.id && <Icon name="check" size={18} strokeWidth={2.4} className="row-chevron" />}
                    </button>
                  ))}
                <button type="button" className="row" onClick={() => tagAs(tagging, null)}>
                  <span className="row-body">
                    <span className="row-title">Just spending</span>
                    <span className="row-sub">Count payments to them as everyday spends</span>
                  </span>
                  {!tagging.planned && <Icon name="check" size={18} strokeWidth={2.4} className="row-chevron" />}
                </button>
              </div>
              <span className="muted">Missing something, like “Family”? Add it in Plan first, then tag them here.</span>
            </div>
          </div>
        )}

        <div className="import-bar">
          <button type="button" className="btn-primary" disabled={!anything} onClick={doImport}>
            {chosen.length ? `Import ${chosen.length} ${chosen.length === 1 ? 'Spend' : 'Spends'}${moneyIn.length || bills.length ? ' and More' : ''}` : 'Import'}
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
