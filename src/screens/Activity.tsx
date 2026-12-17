import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { dayStatuses, effectiveCycle, moodFor, periodSpendable, spentByDay, type DayStatus } from '../lib/budget'
import { budgetExpenses } from '../lib/splits'
import { category } from '../lib/categories'
import { merchant } from '../lib/merchants'
import { cycleFor, eachDay, fmtDayMonth, fmtRelativeDay, fromISO, previousCycle } from '../lib/dates'
import { Icon } from '../components/Icon'
import { ExpenseRow } from '../components/Merchant'
import { EmptyState, Group, NavHeader, Section, Segmented } from '../components/ui'
import type { Expense } from '../lib/types'

type View = 'list' | 'calendar'

export function Activity({ onEdit }: { onEdit: (e: Expense) => void }) {
  const [view, setView] = useState<View>('list')
  return (
    <div className="screen">
      <NavHeader title="Activity" />
      <div className="pad">
        <Segmented
          label="View"
          value={view}
          onChange={setView}
          options={[
            { value: 'list', label: 'List' },
            { value: 'calendar', label: 'Calendar' },
          ]}
        />
      </div>
      {view === 'list' ? <ListView onEdit={onEdit} /> : <CalendarView onEdit={onEdit} />}
    </div>
  )
}

function useDayLimits(): Map<string, DayStatus> {
  const { snap } = useStore()
  return useMemo(() => new Map(snap.days.map((d) => [d.date, d])), [snap.days])
}

function ListView({ onEdit }: { onEdit: (e: Expense) => void }) {
  const { data, today, fmt } = useStore()
  const [q, setQ] = useState('')
  const [shown, setShown] = useState(30)
  const limits = useDayLimits()

  const groups = useMemo(() => {
    const term = q.trim().toLowerCase()
    const list = data.expenses
      .filter((e) => !term || e.note.toLowerCase().includes(term) || category(e.category).label.toLowerCase().includes(term) || (merchant(e.merchant)?.name.toLowerCase().includes(term) ?? false))
      .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1))
    const m = new Map<string, Expense[]>()
    for (const e of list) m.set(e.date, [...(m.get(e.date) ?? []), e])
    return [...m.entries()]
  }, [data.expenses, q])

  if (!data.expenses.length) return <EmptyState icon="list" title="No spends yet" body="Everything you log shows up here, grouped by day." />

  return (
    <>
      <div className="pad">
        <label className="search">
          <Icon name="search" size={17} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search spends" type="search" />
        </label>
      </div>
      {groups.length === 0 && <EmptyState icon="search" title="No results" body={`Nothing matches “${q}”.`} />}
      {groups.slice(0, shown).map(([date, items]) => {
        const lim = limits.get(date)
        // Against the limit, only what counts in the budget (set-aside repayments don't).
        const total = lim && !q ? lim.spent : items.reduce((s, e) => s + e.amount, 0)
        const over = lim && !q && total > lim.limit + 0.5
        return (
          <Section
            key={date}
            title={fmtRelativeDay(date, today)}
            action={
              <span className={`section-meta ${over ? 'is-over' : ''}`}>
                {fmt(total)}
                {lim && !q ? ` / ${fmt(lim.limit)}` : ''}
              </span>
            }
          >
            <Group>
              {items.map((e) => (
                <ExpenseRow key={e.id} e={e} fmt={fmt} onClick={() => onEdit(e)} />
              ))}
            </Group>
          </Section>
        )
      })}
      {groups.length > shown && (
        <div className="pad center">
          <button type="button" className="btn-plain" onClick={() => setShown((s) => s + 30)}>
            Show Earlier Days
          </button>
        </div>
      )}
    </>
  )
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

function CalendarView({ onEdit }: { onEdit: (e: Expense) => void }) {
  const { data, today, fmt } = useStore()
  const payday = data.settings.payday
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState(today)

  const cycle = useMemo(() => {
    let c = cycleFor(today, payday)
    for (let i = 0; i < offset; i++) c = previousCycle(c, payday)
    return c
  }, [today, payday, offset])

  const statuses = useMemo(() => {
    const eff = effectiveCycle(data, cycle)
    return new Map(dayStatuses(periodSpendable(data, cycle), spentByDay(budgetExpenses(data), eff), eff, today).map((d) => [d.date, d]))
  }, [data, cycle, today])

  const earliest = data.expenses.reduce((a, e) => (e.date < a ? e.date : a), data.startedOn)
  const firstCycle = cycleFor(earliest, payday)
  const canGoBack = cycle.start > firstCycle.start
  const days = eachDay(cycle.start, cycle.end)
  const lead = (fromISO(cycle.start).getDay() + 6) % 7
  const sel = statuses.get(selected)
  const selItems = data.expenses.filter((e) => e.date === selected).sort((a, b) => b.createdAt - a.createdAt)
  const under = [...statuses.values()].filter((d) => d.date < today && d.spent <= d.limit + 0.5).length
  const past = [...statuses.values()].filter((d) => d.date < today).length

  const go = (dir: number) => {
    const next = offset + dir
    setOffset(next)
    let c = cycleFor(today, payday)
    for (let i = 0; i < next; i++) c = previousCycle(c, payday)
    setSelected(next === 0 ? today : c.end)
  }

  return (
    <>
      <div className="card cal">
        <div className="cal-head">
          <button type="button" className="icon-btn" onClick={() => go(1)} disabled={!canGoBack} aria-label="Previous month">
            <Icon name="chevronLeft" size={18} strokeWidth={2.2} />
          </button>
          <div className="cal-title">
            <strong>
              {fmtDayMonth(cycle.start)} – {fmtDayMonth(cycle.end)}
            </strong>
            {past > 0 && <span>{under} of {past} days within limit</span>}
          </div>
          <button type="button" className="icon-btn" onClick={() => go(-1)} disabled={offset === 0} aria-label="Next month">
            <Icon name="chevronRight" size={18} strokeWidth={2.2} />
          </button>
        </div>
        <div className="cal-grid">
          {WEEKDAYS.map((w, i) => (
            <span key={i} className="cal-wd">
              {w}
            </span>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <span key={`l${i}`} />
          ))}
          {days.map((d) => {
            const st = statuses.get(d)
            // Days after today, or before the user started, have nothing to show.
            const future = d > today || !st
            const mood = st && st.spent > 0 ? moodFor(st.left, st.limit) : null
            const cls = future ? 'is-future' : !st || st.spent === 0 ? 'is-zero' : `is-${mood}`
            return (
              <button key={d} type="button" className={`cal-day ${cls} ${d === today ? 'is-today' : ''} ${d === selected ? 'is-sel' : ''}`} onClick={() => setSelected(d)} disabled={future} aria-label={`${fmtDayMonth(d)}${st ? `, spent ${fmt(st.spent)}` : ''}`}>
                <span className="cal-num">{fromISO(d).getDate()}</span>
                <span className="cal-dot" />
              </button>
            )
          })}
        </div>
        <div className="cal-legend">
          <span>
            <i className="lg-good" /> Within
          </span>
          <span>
            <i className="lg-tight" /> Close
          </span>
          <span>
            <i className="lg-over" /> Over
          </span>
          <span>
            <i className="lg-zero" /> No spend
          </span>
        </div>
      </div>

      {sel && (
        <Section title={fmtRelativeDay(selected, today)} action={<span className={`section-meta ${sel.spent > sel.limit + 0.5 ? 'is-over' : ''}`}>{fmt(sel.spent)} / {fmt(sel.limit)}</span>}>
          {selItems.length ? (
            <Group>
              {selItems.map((e) => (
                <ExpenseRow key={e.id} e={e} fmt={fmt} onClick={() => onEdit(e)} />
              ))}
            </Group>
          ) : (
            <p className="section-foot">No spends on this day. {selected < today ? `${fmt(sel.limit)} went back into the days after it.` : ''}</p>
          )}
        </Section>
      )}
    </>
  )
}
