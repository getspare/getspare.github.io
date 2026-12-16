import { useState } from 'react'
import { useStore } from '../lib/store'
import { describe, routinesOf, ROUTINE_TEMPLATES } from '../lib/routines'
import { CATEGORIES } from '../lib/categories'
import { MERCHANTS, merchant } from '../lib/merchants'
import { uid } from '../lib/format'
import type { CategoryId, Routine } from '../lib/types'
import { Icon } from './Icon'
import { MerchantLogo } from './Merchant'
import { CategoryTile, Group, Section, Toggle, useOverlay } from './ui'

/** Settings → Routines: your patterns for labelling statement lines. */
export function Routines({ onBack }: { onBack: () => void }) {
  const { data, fmt, setRoutines } = useStore()
  const list = routinesOf(data)
  const [editing, setEditing] = useState<Routine | null>(null)

  if (editing) {
    return (
      <RoutineForm
        r={editing}
        onBack={() => setEditing(null)}
        onSave={(r) => {
          setRoutines(list.some((x) => x.id === r.id) ? list.map((x) => (x.id === r.id ? r : x)) : [...list, r])
          setEditing(null)
        }}
        onDelete={() => {
          setRoutines(list.filter((x) => x.id !== editing.id))
          setEditing(null)
        }}
      />
    )
  }

  return (
    <div className="form">
      <div className="sheet-bar">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
          <Icon name="chevronLeft" size={18} strokeWidth={2.2} />
        </button>
        <strong>Routines</strong>
        <span className="icon-btn-spacer" />
      </div>
      <Section footer="When you import a statement, payments that only show a person’s or shop’s name are labelled by these, using the time, the amount and words in the name. A known brand like Zomato always wins.">
        <Group>
          {list.map((r) => {
            const m = merchant(r.merchant)
            return (
              <div key={r.id} className="row">
                <button type="button" className="routine-open" onClick={() => setEditing(r)}>
                  <span className="row-icon">{m ? <MerchantLogo m={m} /> : <CategoryTile id={r.category} />}</span>
                  <span className="row-body">
                    <span className="row-title">{r.name}</span>
                    <span className="row-sub">{describe(r, fmt)}</span>
                  </span>
                </button>
                <Toggle label={r.name} on={!r.off} onChange={(v) => setRoutines(list.map((x) => (x.id === r.id ? { ...x, off: !v } : x)))} />
              </div>
            )
          })}
          {list.length === 0 && <p className="section-foot routines-empty">No routines yet. Start from a suggestion below, or add your own.</p>}
          <button type="button" className="row row-tint" onClick={() => setEditing({ id: uid(), name: '', category: 'food' })}>
            <span className="row-icon">
              <Icon name="plus" size={18} />
            </span>
            <span className="row-body">
              <span className="row-title">Add Routine</span>
            </span>
          </button>
        </Group>
      </Section>

      {ROUTINE_TEMPLATES.some((t) => !list.some((r) => r.name === t.name)) && (
        <Section title="Suggestions" footer="Tap one to start from it, then set your own times, amounts and names.">
          <Group>
            {ROUTINE_TEMPLATES.filter((t) => !list.some((r) => r.name === t.name)).map((t) => (
              <button key={t.name} type="button" className="row" onClick={() => setEditing({ ...t, id: uid() })}>
                <span className="row-icon">
                  <CategoryTile id={t.category} />
                </span>
                <span className="row-body">
                  <span className="row-title">{t.name}</span>
                  <span className="row-sub">{describe({ ...t, id: '' }, fmt)}</span>
                </span>
                <Icon name="plus" size={18} className="row-chevron" />
              </button>
            ))}
          </Group>
        </Section>
      )}
    </div>
  )
}

function RoutineForm({ r, onBack, onSave, onDelete }: { r: Routine; onBack: () => void; onSave: (r: Routine) => void; onDelete: () => void }) {
  const { data } = useStore()
  const { confirm } = useOverlay()
  const [v, setV] = useState<Routine>(r)
  const set = (p: Partial<Routine>) => setV((x) => ({ ...x, ...p }))
  const num = (s: string) => (s.trim() === '' ? undefined : Math.max(0, Number(s) || 0))
  const exists = routinesOf(data).some((x) => x.id === r.id)
  const ok = v.name.trim() && (v.words?.trim() || v.from || v.to)

  return (
    <div className="form">
      <div className="sheet-bar">
        <button type="button" className="btn-text" onClick={onBack}>
          Cancel
        </button>
        <strong>{exists ? 'Routine' : 'New Routine'}</strong>
        <button type="button" className="btn-text is-bold" disabled={!ok} onClick={() => onSave({ ...v, name: v.name.trim(), words: v.words?.trim() || undefined })}>
          Done
        </button>
      </div>

      <Section title="Label it as">
        <div className="group">
          <div className="field">
            <span className="field-label">Name</span>
            <input value={v.name} onChange={(e) => set({ name: e.target.value })} placeholder="Office lunch" maxLength={40} />
          </div>
          <div className="field">
            <span className="field-label">Category</span>
            <select value={v.category} onChange={(e) => set({ category: e.target.value as CategoryId, merchant: undefined })}>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <span className="field-label">Brand</span>
            <select value={v.merchant ?? ''} onChange={(e) => set({ merchant: e.target.value || undefined })}>
              <option value="">None</option>
              {MERCHANTS.filter((m) => m.category === v.category).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Section>

      <Section title="When it matches" footer="The amount has to be in range. Then it matches if the time is in the window or the payee’s name has one of the words. Time only works for statements that show times, like Google Pay’s.">
        <div className="group">
          <div className="field">
            <span className="field-label">From</span>
            <input type="time" value={v.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
          </div>
          <div className="field">
            <span className="field-label">To</span>
            <input type="time" value={v.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />
          </div>
          <div className="field">
            <span className="field-label">Min ₹</span>
            <input inputMode="numeric" value={v.min ?? ''} onChange={(e) => set({ min: num(e.target.value) })} placeholder="Any" />
          </div>
          <div className="field">
            <span className="field-label">Max ₹</span>
            <input inputMode="numeric" value={v.max ?? ''} onChange={(e) => set({ max: num(e.target.value) })} placeholder="Any" />
          </div>
          <div className="field">
            <span className="field-label">Words</span>
            <input value={v.words ?? ''} onChange={(e) => set({ words: e.target.value })} placeholder="cafe, canteen" />
          </div>
          <div className="row">
            <span className="row-body">
              <span className="row-title">Weekdays only</span>
            </span>
            <Toggle label="Weekdays only" on={!!v.weekdaysOnly} onChange={(x) => set({ weekdaysOnly: x })} />
          </div>
        </div>
      </Section>

      {exists && (
        <button
          type="button"
          className="btn-danger-row"
          onClick={async () => {
            if (await confirm({ title: `Delete “${r.name}”?`, confirmLabel: 'Delete Routine', destructive: true })) onDelete()
          }}
        >
          Delete Routine
        </button>
      )}
    </div>
  )
}
