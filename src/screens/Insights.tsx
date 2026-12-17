import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { categoryTotals, periodSpendable, closeCycle, closeLeftover, dayStatuses, effectiveCycle, insights, spentByDay, type DayStatus, type Insight } from '../lib/budget'
import { budgetExpenses } from '../lib/splits'
import { category } from '../lib/categories'
import { merchant } from '../lib/merchants'
import { MerchantLogo } from '../components/Merchant'
import { addDays, cycleFor, eachDay, fmtDayMonth, fmtWeekday, fmtWeekdayLong, fromISO, previousCycle } from '../lib/dates'
import { Icon, type IconName } from '../components/Icon'
import { CategoryTile, EmptyState, Group, Money, NavHeader, Row, Section, Segmented, Tile } from '../components/ui'
import type { AppData, CategoryId, Cycle, CycleClose, Expense } from '../lib/types'

const INSIGHT_ICON: Record<Insight['icon'], IconName> = { trend: 'trend', calendar: 'calendar', flame: 'flame', tag: 'tag', arrow: 'arrow', star: 'star' }
const TONE: Record<Insight['tone'], string> = { good: 'var(--green)', warn: 'var(--orange)', neutral: 'var(--blue)' }

/** Everything Insights shows for one pay period. */
interface Period {
  cycle: Cycle
  days: DayStatus[]
  spent: number
  avgDaily: number
  baseline: number
  until: string
}

function periodFor(data: AppData, full: Cycle, today: string): Period {
  const eff = effectiveCycle(data, full)
  const spendable = periodSpendable(data, full)
  const until = today < eff.end ? today : eff.end
  const days = dayStatuses(spendable, spentByDay(budgetExpenses(data), eff), eff, until)
  const spent = days.reduce((a, d) => a + d.spent, 0)
  return { cycle: eff, days, spent, avgDaily: days.length ? spent / days.length : 0, baseline: spendable / eff.days, until }
}

export function Insights() {
  const { data, snap, fmt, today } = useStore()
  const cur = data.settings.currency
  const payday = data.settings.payday
  const [which, setWhich] = useState<'this' | 'last'>('this')

  const thisFull = cycleFor(today, payday)
  const lastFull = previousCycle(thisFull, payday)
  const hasLast = lastFull.end >= data.startedOn || data.expenses.some((e) => e.date >= lastFull.start && e.date <= lastFull.end)
  const current = useMemo(() => periodFor(data, thisFull, today), [data, thisFull.start, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const last = useMemo(() => (hasLast ? periodFor(data, lastFull, today) : null), [data, lastFull.start, today, hasLast]) // eslint-disable-line react-hooks/exhaustive-deps
  const p = which === 'last' && last ? last : current
  const { cycle, baseline } = p

  const highlights = useMemo(() => (which === 'this' ? insights(data, snap, fmt) : []), [data, snap, fmt, which])
  // Same spends the budget counts, so the shares add up to 100%.
  const cats = useMemo(() => categoryTotals(budgetExpenses(data), cycle.start, cycle.end), [data, cycle])
  const catSum = cats.reduce((a, c) => a + c.total, 0)
  const diff = p.avgDaily - baseline
  const places = useMemo(() => {
    const totals = new Map<string, { total: number; count: number }>()
    for (const e of data.expenses) {
      if (!e.merchant || e.date < cycle.start || e.date > cycle.end) continue
      const t = totals.get(e.merchant) ?? { total: 0, count: 0 }
      t.total += e.amount
      t.count++
      totals.set(e.merchant, t)
    }
    return [...totals.entries()].map(([id, t]) => ({ m: merchant(id), ...t })).filter((x) => x.m).sort((a, b) => b.total - a.total).slice(0, 5)
  }, [data.expenses, cycle])

  return (
    <div className="screen">
      <NavHeader title="Insights" subtitle={`${fmtDayMonth(cycle.start)} – ${fmtDayMonth(cycle.end)}`} />

      {hasLast && (
        <div className="pad">
          <Segmented
            label="Month"
            value={which}
            onChange={setWhich}
            options={[
              { value: 'this', label: 'This Month' },
              { value: 'last', label: 'Last Month' },
            ]}
          />
        </div>
      )}

      <div className="card avg wash" style={{ ['--wash' as string]: 'var(--blue)' }}>
        <span className="eyebrow">Daily average</span>
        <Money value={p.avgDaily} currency={cur} animate className="avg-value" />
        <span className={`avg-cmp ${diff > 0.5 ? 'is-warn' : 'is-good'}`}>
          <Icon name={diff > 0.5 ? 'arrowUp' : 'arrowDown'} size={14} strokeWidth={2.4} />
          {Math.abs(diff) < 0.5 ? 'Right on plan' : `${fmt(Math.abs(diff))} ${diff > 0 ? 'above' : 'below'} your ${fmt(baseline)} plan`}
        </span>
        <DailyBars period={p} today={today} />
      </div>

      {which === 'this' && last && last.spent > 0 && <Compare data={data} now={current} before={last} />}

      {which === 'this' && <SavedCard data={data} />}

      {highlights.length > 0 && (
        <Section title="Highlights">
          <div className="highlights">
            {highlights.map((h) => (
              <div key={h.id} className="card highlight">
                <div className="highlight-head" style={{ color: TONE[h.tone] }}>
                  <Icon name={INSIGHT_ICON[h.icon]} size={17} strokeWidth={2.1} />
                  <span>{h.title}</span>
                </div>
                <p>{h.body}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Categories" action={p.spent > 0 ? <span className="section-meta">{fmt(p.spent)}</span> : undefined}>
        {cats.length ? (
          <>
            <div className="card">
              <div className="stack" role="img" aria-label="Share of spending by category">
                {cats.map((c) => (
                  <span key={c.id} style={{ flexGrow: c.total, background: category(c.id).color }} />
                ))}
              </div>
            </div>
            <Group>
              {cats.map((c) => (
                <Row key={c.id} icon={<CategoryTile id={c.id} />} title={category(c.id).label} subtitle={`${c.count} ${c.count === 1 ? 'spend' : 'spends'} · ${Math.round((c.total / Math.max(1, catSum)) * 100)}%`} value={fmt(c.total)} />
              ))}
            </Group>
          </>
        ) : (
          <EmptyState icon="tag" title="No categories yet" body="Once you log a few spends, you'll see where the money goes." />
        )}
      </Section>

      {places.length > 0 && (
        <Section title="Top Places">
          <Group>
            {places.map(({ m, total, count }) =>
              m ? <Row key={m.id} icon={<MerchantLogo m={m} />} title={m.name} subtitle={`${count} ${count === 1 ? 'time' : 'times'} · ${category(m.category).label}`} value={fmt(total)} /> : null,
            )}
          </Group>
        </Section>
      )}

      {data.expenses.length >= 10 && <WhenYouSpend expenses={data.expenses} today={today} />}

      {data.closes.some((c) => c.choice !== 'closed') && (
        <Section title="Past Months">
          <Group>
            {[...data.closes].filter((c) => c.choice !== 'closed').sort((a, b) => b.start.localeCompare(a.start)).map((c) => {
              const left = closeLeftover(data, c)
              return (
              <Row
                key={c.start}
                icon={c.choice === 'history' ? <Tile icon="download" color="var(--gray)" /> : <Tile icon={left >= 0 ? 'check' : 'info'} color={left >= 0 ? 'var(--green)' : 'var(--orange)'} />}
                title={`From ${fmtDayMonth(c.start)}`}
                subtitle={c.choice === 'history' ? 'Spent · from your imported statement' : c.choice === 'savings' ? (left >= 0 ? 'Added to savings' : 'Covered from savings') : 'Carried into the next month'}
                value={
                  c.choice === 'history' ? (
                    // Imported months weren't planned in GetSpare: show what was spent, not a leftover against today's plan.
                    <span>{fmt(spentIn(data, c))}</span>
                  ) : (
                    <span className={left >= 0 ? 'tone-good' : 'tone-warn'}>
                      {left >= 0 ? '+' : '−'}
                      {fmt(Math.abs(left))}
                    </span>
                  )
                }
              />
              )
            })}
          </Group>
        </Section>
      )}
    </div>
  )
}

/** Everything spent in a closed pay period. */
function spentIn(data: AppData, close: CycleClose): number {
  const c = closeCycle(data, close)
  return data.expenses.filter((e) => e.date >= c.start && e.date <= c.end).reduce((a, e) => a + e.amount, 0)
}

/** Screen Time–style bars: one per day, a dashed line for the planned amount. */
function DailyBars({ period, today }: { period: Period; today: string }) {
  const { fmt } = useStore()
  const { cycle, baseline } = period
  const days = eachDay(cycle.start, cycle.end)
  const spent = new Map(period.days.map((d) => [d.date, d]))
  const max = Math.max(baseline * 1.4, ...period.days.map((d) => d.spent), 1)
  const [sel, setSel] = useState<string | null>(null)
  const active = sel ? spent.get(sel) : null
  const linePct = (baseline / max) * 100
  const todayIdx = days.indexOf(today)

  return (
    <div className="bars-wrap">
      <div className="bars-tip">{active ? `${fmtWeekday(active.date)} ${fmtDayMonth(active.date)} · ${fmt(active.spent)} of ${fmt(active.limit)}` : ' '}</div>
      <div className="bars" onMouseLeave={() => setSel(null)}>
        <div className="bars-line" style={{ bottom: `${linePct}%` }}>
          <span>{fmt(baseline)}</span>
        </div>
        {days.map((d) => {
          const st = spent.get(d)
          const h = st ? (st.spent / max) * 100 : 0
          const over = st && st.spent > st.limit + 0.5
          return (
            <button key={d} type="button" className={`bar ${d > today ? 'is-future' : ''} ${over ? 'is-over' : ''} ${sel === d ? 'is-sel' : ''}`} onClick={() => setSel(sel === d ? null : d)} onMouseEnter={() => st && setSel(d)} disabled={d > today} aria-label={`${fmtDayMonth(d)}${st ? `: ${fmt(st.spent)}` : ''}`}>
              <span style={{ height: `${Math.max(h, st && st.spent > 0 ? 3 : 0)}%` }} />
            </button>
          )
        })}
      </div>
      <div className="bars-axis">
        {days.map((d, i) => (
          // Every 7th day plus today, but not a weekly label right next to today's (they'd run together).
          <span key={d}>{d === today || (i % 7 === 0 && (todayIdx < 0 || Math.abs(i - todayIdx) > 2)) ? fromISO(d).getDate() : ''}</span>
        ))}
      </div>
    </div>
  )
}

/** This month against last, per day so a part-month compares fairly. */
function Compare({ data, now, before }: { data: AppData; now: Period; before: Period }) {
  const { fmt } = useStore()
  const change = now.avgDaily - before.avgDaily
  const per = (from: string, to: string, days: number) => {
    const m = new Map<CategoryId, number>()
    for (const e of data.expenses) if (e.date >= from && e.date <= to) m.set(e.category, (m.get(e.category) ?? 0) + e.amount / Math.max(1, days))
    return m
  }
  const a = per(now.cycle.start, now.until, now.days.length)
  const b = per(before.cycle.start, before.until, before.days.length)
  const ids = new Set([...a.keys(), ...b.keys()])
  const moves = [...ids]
    .map((id) => ({ id, delta: (a.get(id) ?? 0) - (b.get(id) ?? 0) }))
    .filter((x) => Math.abs(x.delta) >= 10)
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta))
    .slice(0, 4)

  return (
    <Section title="Compared with Last Month" footer="Per day, so a month in progress compares fairly.">
      <div className="card compare">
        <div className="compare-top">
          <div>
            <span className="eyebrow">Now</span>
            <b>{fmt(now.avgDaily)}</b>
            <span className="muted">a day</span>
          </div>
          <span className={`compare-delta ${change > 0 ? 'is-up' : 'is-down'}`}>
            <Icon name={change > 0 ? 'arrowUp' : 'arrowDown'} size={14} strokeWidth={2.4} />
            {fmt(Math.abs(change))}
          </span>
          <div>
            <span className="eyebrow">Last month</span>
            <b>{fmt(before.avgDaily)}</b>
            <span className="muted">a day</span>
          </div>
        </div>
        {moves.length > 0 && (
          <div className="compare-moves">
            {moves.map((mv) => (
              <div key={mv.id} className="compare-move">
                <CategoryTile id={mv.id} size={28} />
                <span>{category(mv.id).label}</span>
                <b className={mv.delta > 0 ? 'tone-warn' : 'tone-good'}>
                  {mv.delta > 0 ? '+' : '−'}
                  {fmt(Math.abs(mv.delta))}/day
                </b>
              </div>
            ))}
          </div>
        )}
      </div>
    </Section>
  )
}

/** Money set aside since starting GetSpare: savings goals each period, plus leftovers moved to savings. */
function SavedCard({ data }: { data: AppData }) {
  const { fmt, snap } = useStore()
  const perMonth = snap.breakdown.saving
  // Imported months weren't planned in GetSpare, so they don't count as set aside.
  const periods = data.closes.filter((c) => c.choice === 'savings' || c.choice === 'carry').length + 1
  const leftovers = data.closes.filter((c) => c.choice === 'savings').reduce((a, c) => a + closeLeftover(data, c), 0)
  const total = perMonth * periods + leftovers
  if (total <= 0) return null
  return (
    <div className="card saved wash" style={{ ['--wash' as string]: 'var(--green)' }}>
      <div>
        <span className="eyebrow">Set aside since you started</span>
        <Money value={total} currency={data.settings.currency} animate className="saved-value" />
        <span className="muted">
          {fmt(perMonth)} a month in goals{leftovers !== 0 ? ` · ${leftovers > 0 ? '+' : '−'}${fmt(Math.abs(leftovers))} from leftovers` : ''}
        </span>
      </div>
      <Tile icon="piggy" color="var(--green)" size={44} />
    </div>
  )
}

const BANDS = [
  { label: 'Morning', many: 'mornings', from: 5, to: 11 },
  { label: 'Lunch', many: 'lunchtimes', from: 11, to: 15 },
  { label: 'Evening', many: 'evenings', from: 15, to: 19 },
  { label: 'Night', many: 'nights', from: 19, to: 23 },
  { label: 'Late', many: 'late nights', from: 23, to: 29 },
]
const WEEK = [1, 2, 3, 4, 5, 6, 0]

/** A weekday × time-of-day grid of where the money goes, plus average spend per weekday. */
function WhenYouSpend({ expenses, today }: { expenses: Expense[]; today: string }) {
  const { fmt } = useStore()
  const from = addDays(today, -59)
  const grid = WEEK.map(() => BANDS.map(() => 0))
  const byDay = new Array(7).fill(0)
  const dayCount = new Array(7).fill(0)
  for (let d = from; d <= today; d = addDays(d, 1)) dayCount[fromISO(d).getDay()]++
  for (const e of expenses) {
    if (e.date < from || e.date > today) continue
    const wd = fromISO(e.date).getDay()
    let h = new Date(e.createdAt).getHours()
    if (h < 5) h += 24
    const band = BANDS.findIndex((b) => h >= b.from && h < b.to)
    if (band >= 0) grid[WEEK.indexOf(wd)][band] += e.amount
    byDay[wd] += e.amount
  }
  const max = Math.max(1, ...grid.flat())
  let peak = { r: 0, c: 0, v: 0 }
  grid.forEach((row, r) => row.forEach((v, c) => v > peak.v && (peak = { r, c, v })))
  const avgs = WEEK.map((wd) => (dayCount[wd] ? byDay[wd] / dayCount[wd] : 0))
  const maxAvg = Math.max(1, ...avgs)
  const dates = WEEK.map((wd) => addDays(today, (wd - fromISO(today).getDay() + 7) % 7))
  const names = dates.map(fmtWeekday)

  return (
    <Section title="When You Spend" footer="The last 60 days. Darker means more money.">
      <div className="card heat">
        <p className="heat-headline">
          Most of your money goes on <b>{fmtWeekdayLong(dates[peak.r])} {BANDS[peak.c].many}</b>.
        </p>
        <div className="heat-grid" role="img" aria-label="Spending by weekday and time of day">
          <span />
          {BANDS.map((b) => (
            <span key={b.label} className="heat-col">
              {b.label}
            </span>
          ))}
          {grid.map((row, r) => (
            <div key={r} className="heat-row">
              <span className="heat-day">{names[r].charAt(0)}</span>
              {row.map((v, c) => (
                <span key={c} className="heat-cell" title={`${names[r]} ${BANDS[c].label}: ${fmt(v)}`} style={{ ['--a' as string]: v ? 0.12 + 0.88 * (v / max) : 0 }} />
              ))}
            </div>
          ))}
        </div>

        <span className="eyebrow heat-sub">Average day</span>
        <div className="wk">
          {avgs.map((v, i) => (
            <div key={i} className={`wk-col ${v === maxAvg ? 'is-max' : ''}`}>
              <span className="wk-val">{v >= 1000 ? `${(v / 1000).toFixed(1)}k` : Math.round(v)}</span>
              <span className="wk-bar">
                <span style={{ height: `${Math.max(4, (v / maxAvg) * 100)}%` }} />
              </span>
              <span className="wk-day">{names[i].charAt(0)}</span>
            </div>
          ))}
        </div>
      </div>
    </Section>
  )
}
