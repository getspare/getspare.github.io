import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { cycleLeftover, moodFor, pendingCloses, tomorrowAtLeast, upcoming, type DayStatus, type Mood, type Snapshot } from '../lib/budget'
import { addDays, fmtDayMonth, fmtWeekday, fromISO, ordinal } from '../lib/dates'
import { plural } from '../lib/format'
import { MERCHANTS, merchant, type Merchant } from '../lib/merchants'
import { nudges } from '../lib/guide'
import { openSplits, payWhen, splitLeft } from '../lib/splits'
import { TONE } from './Guide'
import { Ring } from '../components/Ring'
import { Icon } from '../components/Icon'
import { ExpenseRow, MerchantLogo } from '../components/Merchant'
import { EmptyState, Group, Money, NavHeader, Row, Section, Tile } from '../components/ui'
import type { Expense } from '../lib/types'

const MOOD_COLOR: Record<Mood, string> = { good: 'var(--green)', tight: 'var(--orange)', over: 'var(--red)' }
const FALLBACK_SPOTS = ['swiggy', 'blinkit', 'uber', 'zomato', 'zepto', 'amazon']

/** The ring scales with the screen: 272px on most phones, smaller on narrow ones. */
function useRingSize(): number {
  const calc = () => Math.round(Math.max(200, Math.min(272, window.innerWidth - 88)))
  const [size, setSize] = useState(calc)
  useEffect(() => {
    const on = () => setSize(calc())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return size
}

function greeting(): string {
  const h = new Date().getHours()
  if (h < 5) return 'Up late'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

export function Today({ onEdit, onQuickAdd, onOpenGuide }: { onEdit: (e: Expense) => void; onQuickAdd: (merchantId: string) => void; onOpenGuide: () => void }) {
  const { data, today, snap, fmt, needsRolloverChoice, resolveRollover } = useStore()
  const { status, mood, delta, baseline } = snap
  const cur = data.settings.currency
  const over = status.left < 0
  const broke = status.remainingBefore <= 0

  const todays = useMemo(() => data.expenses.filter((e) => e.date === today).sort((a, z) => z.createdAt - a.createdAt), [data.expenses, today])
  const due = useMemo(() => upcoming(data.plan, today, 7), [data.plan, today])
  const owing = openSplits(data)
  const owedTotal = owing.reduce((s, x) => s + splitLeft(data, x), 0)
  const owingThisMonth = owing.filter((x) => payWhen(x, today, data.settings.payday) === 'this')
  const pending = needsRolloverChoice ? pendingCloses(data, today) : []
  const pendingLeftover = pending.length ? cycleLeftover(data, pending[0].cycle) : 0

  // Your most-used brands, or popular ones until you have some.
  const spots = useMemo(() => {
    const uses = new Map<string, number>()
    for (const e of data.expenses.slice(-300)) if (e.merchant) uses.set(e.merchant, (uses.get(e.merchant) ?? 0) + 1)
    const mine = [...uses.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => merchant(id)).filter((m): m is Merchant => !!m)
    const fill = FALLBACK_SPOTS.map((id) => MERCHANTS.find((m) => m.id === id)!).filter((m) => !mine.includes(m))
    return [...mine, ...fill].slice(0, 8)
  }, [data.expenses])

  const tip = useMemo(() => nudges(data, snap, fmt)[0], [data, snap, fmt])
  const ringSize = useRingSize()
  const tomorrow = tomorrowAtLeast(status)
  const fraction = broke ? 1 : over ? -status.left / Math.max(1, status.limit) : status.left / Math.max(1, status.limit)

  // One plain sentence on why tomorrow's number is what it is.
  let explain: string | null = null
  if (broke) explain = "This month's spending money is used up. Anything more comes out of savings."
  else if (status.tomorrow !== null && status.spent > 0) {
    const diff = status.tomorrow - status.limit
    const days = status.daysLeft - 1
    if (diff < -0.5) explain = `Spread over the next ${plural(days, 'day')}, today costs you ${fmt(-diff)} a day.`
    else if (diff > 0.5) explain = `Keep it here and every day left gets ${fmt(diff)} more.`
  }

  return (
    <div className="screen today">
      <div className={`ambient mood-${mood}`} aria-hidden="true" />
      <NavHeader title="Today" subtitle={`${greeting()} · ${fmtWeekday(today)} ${fmtDayMonth(today)}`} />

      {pending.length > 0 && (
        <div className="card rollover">
          <div className="rollover-head">
            <Tile icon="repeat" color={pendingLeftover >= 0 ? 'var(--green)' : 'var(--orange)'} />
            <div>
              <strong>{pendingLeftover >= 0 ? `${fmt(pendingLeftover)} left from last month` : `Last month went ${fmt(-pendingLeftover)} over`}</strong>
              <span>{pendingLeftover >= 0 ? 'Where should it go?' : 'How do you want to cover it?'}</span>
            </div>
          </div>
          <div className="btn-row">
            <button type="button" className="btn-tinted" onClick={() => resolveRollover('savings')}>
              {pendingLeftover >= 0 ? 'Add to Savings' : 'Take from Savings'}
            </button>
            <button type="button" className="btn-tinted" onClick={() => resolveRollover('carry')}>
              {pendingLeftover >= 0 ? 'Spend This Month' : 'Take from This Month'}
            </button>
          </div>
        </div>
      )}

      <div className="hero">
        <Ring fraction={fraction} mood={mood} size={ringSize} stroke={Math.round(ringSize * 0.103)}>
          <span className="ring-label">{broke ? 'Budget used' : over ? 'Over today' : 'Left today'}</span>
          <Money value={broke ? status.remainingBefore - status.spent : Math.abs(status.left)} currency={cur} animate className="ring-amount" />
          <span className="ring-of">of {fmt(Math.max(0, status.limit))}</span>
        </Ring>

        {/* When over, the ring and the sentence below say it all; a green "more than yesterday" would mix signals. */}
        {delta !== null && Math.abs(delta) >= 0.5 && !over && !broke ? (
          <span className={`pill ${delta > 0 ? 'pill-good' : 'pill-warn'}`}>
            <Icon name={delta > 0 ? 'arrowUp' : 'arrowDown'} size={14} strokeWidth={2.4} />
            {fmt(Math.abs(delta))} {delta > 0 ? 'more' : 'less'} than yesterday
          </span>
        ) : (
          <span className="pill">
            Day {snap.daysElapsed} of {snap.cycle.days}
          </span>
        )}
        {explain && <p className="explain">{explain}</p>}
      </div>

      <WeekStrip snap={snap} today={today} />

      {tip && (
        <button type="button" className="card guide-tip" onClick={onOpenGuide} style={{ ['--tone' as string]: TONE[tip.tone].color }}>
          <span className="guide-tip-icon">
            <Icon name="sparkles" size={18} strokeWidth={2.1} />
          </span>
          <span className="guide-tip-body">
            <span className="guide-tip-eyebrow">Guide · {tip.title}</span>
            <span className="guide-tip-text">{tip.body}</span>
          </span>
          <Icon name="chevronRight" size={16} strokeWidth={2.2} className="row-chevron" />
        </button>
      )}

      <div className="stats">
        <div className="stat card">
          <span className="stat-label">
            <Icon name="bag" size={14} strokeWidth={2.2} className="stat-glyph" />
            Spent
          </span>
          <Money value={status.spent} currency={cur} animate className="stat-value" />
        </div>
        <div className="stat card">
          <span className="stat-label">
            <Icon name="sun" size={14} strokeWidth={2.2} className="stat-glyph" />
            Tomorrow
          </span>
          {tomorrow === null ? <span className="stat-value">Payday</span> : <Money value={Math.max(0, tomorrow)} currency={cur} animate className={`stat-value ${tomorrow < baseline - 0.5 ? 'is-warn' : ''}`} />}
        </div>
        <div className="stat card">
          <span className="stat-label">
            <Icon name="calendar" size={14} strokeWidth={2.2} className="stat-glyph" />
            Days left
          </span>
          <span className="stat-value">{status.daysLeft}</span>
        </div>
      </div>

      <Section title="Your Usual Spots">
        <div className="spots" role="list">
          {spots.map((m) => (
            <button key={m.id} type="button" role="listitem" className="spot" onClick={() => onQuickAdd(m.id)} aria-label={`Add a spend at ${m.name}`}>
              <MerchantLogo m={m} size={52} />
              <span>{m.name}</span>
            </button>
          ))}
        </div>
      </Section>

      <MonthCard snap={snap} fmt={fmt} currency={cur} payday={data.settings.payday} />

      {(due.length > 0 || owing.length > 0) && (
        <Section title="Coming Up">
          <Group>
            {owing.length > 0 && (
              <Row
                icon={<Tile icon="person" color="var(--cyan)" />}
                title={owing.length === 1 ? `You owe ${owing[0].friend}` : `You owe ${owing.length} friends`}
                subtitle={owingThisMonth.length ? `${owingThisMonth.map((x) => x.friend).slice(0, 3).join(', ')} this month` : 'Next month'}
                value={fmt(owedTotal)}
              />
            )}
            {due.map(({ item, inDays }) => (
              <Row
                key={item.id}
                icon={<Tile icon={item.kind === 'credit' ? 'card' : item.kind === 'saving' ? 'piggy' : 'house'} color={item.kind === 'credit' ? 'var(--orange)' : item.kind === 'saving' ? 'var(--green)' : 'var(--blue)'} />}
                title={item.name}
                subtitle={inDays === 0 ? 'Due today' : inDays === 1 ? 'Due tomorrow' : `Due in ${inDays} days`}
                value={fmt(item.amount)}
              />
            ))}
          </Group>
          <p className="section-foot">Bills are already set aside. Money owed to friends only counts when you pay it.</p>
        </Section>
      )}

      <Section title="Today's Spends" action={todays.length > 0 ? <span className="section-meta">{fmt(status.spent)}</span> : undefined}>
        {todays.length ? (
          <Group>
            {todays.map((e) => (
              <ExpenseRow key={e.id} e={e} fmt={fmt} onClick={() => onEdit(e)} />
            ))}
          </Group>
        ) : (
          <EmptyState icon="sparkles" title="Nothing spent yet" body={`Tap + or one of your usual spots when you spend. You have ${fmt(status.limit)} for today.`} />
        )}
      </Section>
    </div>
  )
}

/** The last seven days as mini rings, like the week row in Fitness. */
function WeekStrip({ snap, today }: { snap: Snapshot; today: string }) {
  const byDate = new Map(snap.days.map((d) => [d.date, d]))
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  return (
    <div className="week" aria-label="The last seven days">
      {days.map((d) => {
        const st = byDate.get(d)
        return (
          <div key={d} className={`week-day ${d === today ? 'is-today' : ''}`}>
            <span className="week-label">{fmtWeekday(d).charAt(0)}</span>
            <MiniRing st={st} />
            <span className="week-date">{fromISO(d).getDate()}</span>
          </div>
        )
      })}
    </div>
  )
}

function MiniRing({ st }: { st?: DayStatus }) {
  const size = 34
  const stroke = 5
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  if (!st) {
    return (
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--fill-2)" strokeWidth={stroke} strokeDasharray="2 4" />
      </svg>
    )
  }
  const mood = moodFor(st.left, st.limit)
  const f = st.limit <= 0 ? 1 : mood === 'over' ? Math.min(1, -st.left / st.limit) : Math.max(0, st.left) / st.limit
  const color = MOOD_COLOR[mood]
  return (
    <svg width={size} height={size} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.18} strokeWidth={stroke} />
      {f > 0.01 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * f} ${c}`}
          transform={`${mood === 'over' ? `translate(${size} 0) scale(-1 1) ` : ''}rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
    </svg>
  )
}

/** Money left this month as a Stocks-style line, against the even pace you planned. */
function MonthCard({ snap, fmt, currency, payday }: { snap: Snapshot; fmt: (n: number) => string; currency: string; payday: number }) {
  const { cycle, days, breakdown: b } = snap
  const W = 320
  const H = 96
  const total = Math.max(1, b.spendable)
  const x = (i: number) => (cycle.days <= 1 ? 0 : (i / (cycle.days - 1)) * W)
  const y = (v: number) => H - Math.max(0, Math.min(1, v / total)) * (H - 8) - 4
  const points = days.map((d, i) => [x(i), y(d.remainingBefore - d.spent)] as const)
  const line = points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ')
  const area = points.length ? `${line} L${points[points.length - 1][0].toFixed(1)} ${H} L0 ${H} Z` : ''
  const last = points[points.length - 1]
  const ahead = snap.projectedLeftover >= 0
  const color = MOOD_COLOR[snap.mood]

  return (
    <div className="card month">
      <div className="month-top">
        <div>
          <span className="eyebrow">This month</span>
          <Money value={snap.remaining} currency={currency} animate className="month-value" />
          <span className="muted"> left of {fmt(b.spendable)}</span>
        </div>
        {snap.streak >= 2 && (
          <span className="streak" title="Days in a row within your limit">
            <Icon name="flame" size={16} strokeWidth={2} />
            {snap.streak}
          </span>
        )}
      </div>

      <div className="pace-wrap">
      <svg className="pace" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="pace-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.32" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" y1={y(total)} x2={W} y2={y(0)} className="pace-plan" vectorEffect="non-scaling-stroke" />
        {area && <path d={area} fill="url(#pace-fill)" />}
        {line && <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      </svg>
      {last && <span className="pace-dot" style={{ left: `${(last[0] / W) * 100}%`, top: `${(last[1] / H) * 100}%`, background: color }} />}
      </div>

      <div className="month-facts">
        <span className={ahead ? 'tone-good' : 'tone-warn'}>
          <Icon name="trend" size={16} /> {snap.daysElapsed < 3 ? 'Forecast after day 3' : ahead ? `On pace for ${fmt(snap.projectedLeftover)} spare` : `On pace to run ${fmt(-snap.projectedLeftover)} short`}
        </span>
        <span>
          <Icon name="calendar" size={16} /> Payday {ordinal(payday)}
        </span>
      </div>
    </div>
  )
}
