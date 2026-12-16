import { useEffect, useMemo, useState } from 'react'
import { Sheet } from './Sheet'
import { Keypad } from './Keypad'
import { Icon } from './Icon'
import { CategoryTile, useOverlay } from './ui'
import { MerchantLogo } from './Merchant'
import { merchant as findMerchant, merchantsFor, searchMerchants, type Merchant } from '../lib/merchants'
import { openSplits, splitLeft } from '../lib/splits'
import { useStore } from '../lib/store'
import { CATEGORIES, category } from '../lib/categories'
import { previewSpend, recentNotes, suggestCategory } from '../lib/budget'
import { addDays, fmtDayMonth, fmtWeekday } from '../lib/dates'
import { currencySymbol, moneyExact } from '../lib/format'
import type { CategoryId, Expense } from '../lib/types'

interface Props {
  open: boolean
  onClose: () => void
  editing?: Expense | null
  /** Start with this brand picked, from a shortcut on Today */
  brand?: string
  /** Called with a newly added spend, so the guide can react to it */
  onAdded?: (e: Expense) => void
}

export function SpendSheet({ open, onClose, editing, brand, onAdded }: Props) {
  return (
    <Sheet open={open} onClose={onClose} label={editing ? 'Edit spend' : 'New spend'} tall>
      {open && <SpendForm key={editing?.id ?? `new-${brand ?? ''}`} onClose={onClose} editing={editing ?? null} initialBrand={brand} onAdded={onAdded} />}
    </Sheet>
  )
}

function SpendForm({ onClose, editing, initialBrand, onAdded }: { onClose: () => void; editing: Expense | null; initialBrand?: string; onAdded?: (e: Expense) => void }) {
  const { data, today, snap, fmt, addExpense, updateExpense, deleteExpense, restoreExpense } = useStore()
  const { toast, confirm } = useOverlay()
  const cur = data.settings.currency
  const [amount, setAmount] = useState(editing ? String(editing.amount) : '')
  const [cat, setCat] = useState<CategoryId>(editing?.category ?? findMerchant(initialBrand)?.category ?? suggestCategory(data.expenses))
  const [note, setNote] = useState(editing?.note ?? '')
  const [date, setDate] = useState(editing?.date ?? today)
  const [shake, setShake] = useState(false)
  const [brand, setBrand] = useState<string | undefined>(editing?.merchant ?? initialBrand)
  const [paying, setPaying] = useState<string | undefined>(editing?.split)
  const owed = useMemo(() => openSplits(data).filter((x) => x.id !== editing?.split).concat(editing?.split ? data.splits.filter((x) => x.id === editing.split) : []), [data, editing?.split])
  const payingSplit = data.splits.find((x) => x.id === paying)
  // Paying back money that was set aside doesn't come out of today again.
  const fromReserve = !!payingSplit?.budget
  const [browsing, setBrowsing] = useState(false)
  const brands = useMemo(() => merchantsFor(cat, data.expenses), [cat, data.expenses])
  const picked = findMerchant(brand)
  // Keep the picked brand visible at the front of the row even if it isn't in the top few.
  const row = picked && !brands.slice(0, 10).some((b) => b.id === picked.id) ? [picked, ...brands.slice(0, 9)] : brands.slice(0, 10)

  const pickFriend = (id: string) => {
    if (paying === id) {
      setPaying(undefined)
      return
    }
    const x = data.splits.find((y) => y.id === id)
    if (!x) return
    setPaying(id)
    setCat('friends')
    setBrand(undefined)
    if (!amount) setAmount(String(Math.round(splitLeft(data, x))))
    if (!note) setNote(`Paid back ${x.friend}`)
  }

  const pickCategory = (c: CategoryId) => {
    setCat(c)
    if (c !== 'friends') setPaying(undefined)
    if (picked && picked.category !== c) setBrand(undefined)
  }
  const pickBrand = (b: Merchant) => {
    if (brand === b.id) {
      setBrand(undefined)
      return
    }
    setBrand(b.id)
    setCat(b.category)
    setPaying(undefined)
  }

  const value = Number(amount) || 0
  const notes = useMemo(() => recentNotes(data.expenses, cat).filter((n) => n !== note), [data.expenses, cat, note])
  const preview = editing || fromReserve ? null : previewSpend(snap, value, date)

  useEffect(() => {
    if (!shake) return
    const t = window.setTimeout(() => setShake(false), 420)
    return () => window.clearTimeout(t)
  }, [shake])

  const save = () => {
    if (value <= 0) {
      setShake(true)
      return
    }
    const fields = { amount: value, category: paying ? ('friends' as const) : cat, note: note.trim(), date, merchant: paying ? undefined : brand, split: paying }
    if (editing) {
      updateExpense({ ...editing, ...fields })
      toast('Saved')
    } else {
      const e = addExpense(fields)
      onAdded?.(e)
      toast(`${moneyExact(value, cur)} · ${payingSplit ? `paid ${payingSplit.friend}` : picked?.name ?? category(cat).label}`, { label: 'Undo', run: () => deleteExpense(e.id) })
    }
    onClose()
  }

  const remove = async () => {
    if (!editing) return
    const ok = await confirm({
      title: `Delete ${moneyExact(editing.amount, cur)}?`,
      message: 'Your daily limit will be worked out again without it.',
      confirmLabel: 'Delete Spend',
      destructive: true,
    })
    if (!ok) return
    deleteExpense(editing.id)
    onClose()
    toast('Spend deleted', { label: 'Undo', run: () => restoreExpense(editing) })
  }

  const yesterday = addDays(today, -1)
  const isOther = date !== today && date !== yesterday
  const fontSize = amount.length > 7 ? 52 : amount.length > 5 ? 64 : 76

  if (browsing) {
    return (
      <BrandBrowser
        current={brand}
        onBack={() => setBrowsing(false)}
        onPick={(b) => {
          setBrand(b.id)
          setCat(b.category)
          setBrowsing(false)
        }}
      />
    )
  }

  return (
    <div className="spend">
      <div className="sheet-bar">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <Icon name="xmark" size={18} />
        </button>
        <strong>{editing ? 'Edit Spend' : 'New Spend'}</strong>
        {editing ? (
          <button type="button" className="icon-btn is-danger" onClick={remove} aria-label="Delete spend">
            <Icon name="trash" size={19} />
          </button>
        ) : (
          <span className="icon-btn-spacer" />
        )}
      </div>

      <div className={`amount ${shake ? 'is-shaking' : ''} ${amount ? '' : 'is-empty'}`} style={{ ['--fs' as string]: `${fontSize}px` }} aria-live="polite">
        <span className="amount-sym">{currencySymbol(cur)}</span>
        {amount || '0'}
      </div>

      <div className={`consequence ${preview || fromReserve ? 'is-shown' : ''} ${preview?.worse ? 'is-warn' : ''}`}>
        {fromReserve ? (
          <>Already set aside, so today’s limit stays the same</>
        ) : null}
        {!fromReserve && (<>
        {preview ? (
          <>
            {preview.label} <strong>{fmt(preview.value)}</strong>
          </>
        ) : editing ? (
          <>Logged {fmtWeekday(editing.date)}, {fmtDayMonth(editing.date)}</>
        ) : (
          snap.status.left < 0 ? (
            <span className="is-over-note">
              You're <strong>{fmt(-snap.status.left)}</strong> over today
            </span>
          ) : (
            <>
              Today you have <strong>{fmt(snap.status.left)}</strong> left
            </>
          )
        )}
        </>)}
      </div>

      <div className="chips-scroll" role="radiogroup" aria-label="Category">
        {CATEGORIES.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={cat === c.id} className={`cat-chip ${cat === c.id ? 'is-on' : ''}`} onClick={() => pickCategory(c.id)} style={{ ['--c' as string]: c.color }}>
            <CategoryTile id={c.id} size={26} />
            {c.label}
          </button>
        ))}
      </div>

      {owed.length > 0 && (cat === 'friends' || paying || !brand) && (
        <div className="payback">
          <span className="payback-label">Paying back</span>
          <div className="payback-chips" role="radiogroup" aria-label="Paying back a friend">
            {owed.map((x) => (
              <button key={x.id} type="button" role="radio" aria-checked={paying === x.id} className={`payback-chip ${paying === x.id ? 'is-on' : ''}`} onClick={() => pickFriend(x.id)}>
                <span className="payback-avatar">{x.friend.charAt(0).toUpperCase()}</span>
                {x.friend}
                <b>{fmt(splitLeft(data, x))}</b>
              </button>
            ))}
          </div>
        </div>
      )}

      {brands.length > 0 && !paying && (
        <div className="brand-scroll" role="radiogroup" aria-label="Brand">
          {row.map((b) => (
            <button key={b.id} type="button" role="radio" aria-checked={brand === b.id} className={`brand-chip ${brand === b.id ? 'is-on' : ''}`} onClick={() => pickBrand(b)} style={{ ['--c' as string]: b.color }}>
              <MerchantLogo m={b} size={44} />
              <span>{b.name}</span>
            </button>
          ))}
          <button type="button" className="brand-chip brand-more" onClick={() => setBrowsing(true)}>
            <span className="brand-more-icon">
              <Icon name="search" size={20} strokeWidth={2} />
            </span>
            <span>All brands</span>
          </button>
        </div>
      )}

      <div className="note-row">
        <input className="note-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={picked ? `What at ${picked.name}?` : 'Add a note'} maxLength={60} aria-label="Note" enterKeyHint="done" onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        <div className="date-chips" role="radiogroup" aria-label="Day">
          <button type="button" role="radio" aria-checked={date === today} className={date === today ? 'is-on' : ''} onClick={() => setDate(today)}>
            Today
          </button>
          <button type="button" role="radio" aria-checked={date === yesterday} className={date === yesterday ? 'is-on' : ''} onClick={() => setDate(yesterday)} disabled={yesterday < snap.cycle.start}>
            Yesterday
          </button>
          <label className={`date-pick ${isOther ? 'is-on' : ''}`}>
            {isOther ? fmtDayMonth(date) : <Icon name="calendar" size={17} />}
            <input type="date" value={date} min={snap.cycle.start} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Pick a date" />
          </label>
        </div>
      </div>

      {notes.length > 0 && (
        <div className="suggest" aria-label="Recent notes">
          {notes.map((n) => (
            <button key={n} type="button" onClick={() => setNote(n)}>
              {n}
            </button>
          ))}
        </div>
      )}

      <div className="spend-bottom">
        <Keypad value={amount} onChange={setAmount} />
        <button type="button" className="btn-primary" onClick={save} disabled={!value}>
          {editing ? 'Save Changes' : value ? `Add ${moneyExact(value, cur)}` : 'Add Spend'}
        </button>
      </div>
    </div>
  )
}

/** Every brand, searchable and grouped by category, like picking a contact. */
function BrandBrowser({ current, onBack, onPick }: { current?: string; onBack: () => void; onPick: (m: Merchant) => void }) {
  const [q, setQ] = useState('')
  const results = searchMerchants(q)
  const groups = CATEGORIES.map((c) => ({ c, items: results.filter((m) => m.category === c.id) })).filter((g) => g.items.length)
  return (
    <div className="brands">
      <div className="sheet-bar">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
          <Icon name="chevronLeft" size={18} strokeWidth={2.2} />
        </button>
        <strong>Brands</strong>
        <span className="icon-btn-spacer" />
      </div>
      <div className="pad">
        <label className="search">
          <Icon name="search" size={17} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Swiggy, Amazon, Uber…" aria-label="Search brands" type="search" autoFocus />
        </label>
      </div>
      <div className="brands-list">
        {groups.length === 0 && <p className="section-foot center">No brand called “{q}”. Close this and add it as a note instead.</p>}
        {groups.map(({ c, items }) => (
          <section key={c.id} className="brands-group">
            <h3>
              <CategoryTile id={c.id} size={20} /> {c.label}
            </h3>
            <div className="brands-grid">
              {items.map((m) => (
                <button key={m.id} type="button" className={`brand-cell ${current === m.id ? 'is-on' : ''}`} onClick={() => onPick(m)} style={{ ['--c' as string]: m.color }}>
                  <MerchantLogo m={m} size={52} />
                  <span>{m.name}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
