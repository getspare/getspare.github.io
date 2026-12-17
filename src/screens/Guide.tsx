import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { challengeIdeas, challengeStatus, debtFree, habits, learning, mealPlan, moneyScore, nudges, rule503020, savings, type Habit, type Nudge, type Tone } from '../lib/guide'
import { addDays, fmtDayMonth } from '../lib/dates'
import { Icon, type IconName } from '../components/Icon'
import { MerchantLogo } from '../components/Merchant'
import { CategoryTile, EmptyState, Group, Money, NavHeader, Row, Section, Tile } from '../components/ui'

export const TONE: Record<Tone, { color: string; icon: IconName }> = {
  good: { color: 'var(--green)', icon: 'check' },
  warn: { color: 'var(--orange)', icon: 'info' },
  tip: { color: 'var(--blue)', icon: 'sparkles' },
  treat: { color: 'var(--pink)', icon: 'heart' },
}

const when = (h: number) => (h < 11 ? 'mornings' : h < 16 ? 'lunchtime' : h < 19 ? 'evenings' : 'nights')

export function Guide() {
  const { data, today, snap, fmt, startChallenge, endChallenge } = useStore()
  const cur = data.settings.currency
  const learn = useMemo(() => learning(data.expenses, today), [data.expenses, today])
  const advice = useMemo(() => nudges(data, snap, fmt), [data, snap, fmt])
  const saves = useMemo(() => savings(data, snap, fmt), [data, snap, fmt])
  const meal = useMemo(() => mealPlan(data, snap, fmt), [data, snap, fmt])
  const loves = useMemo(() => habits(data.expenses, today).slice(0, 6), [data.expenses, today])
  const monthly = saves.reduce((a, n) => a + (n.impact?.amount ?? 0), 0)
  const score = useMemo(() => moneyScore(data, snap), [data, snap])
  const buckets = useMemo(() => rule503020(data, snap, fmt), [data, snap, fmt])
  const debts = useMemo(() => debtFree(data, today), [data, today])
  const ideas = useMemo(() => challengeIdeas(data, snap, fmt), [data, snap, fmt])
  const active = useMemo(() => (data.challenges ?? []).map((c) => challengeStatus(c, data, snap)), [data, snap])
  const enough = learning(data.expenses, today).stage !== 'learning'

  const [lead, ...rest] = advice

  return (
    <div className="screen guide">
      <div className="ambient mood-guide" aria-hidden="true" />
      <NavHeader title="Guide" subtitle={learn.stage === 'confident' ? 'Knows your habits' : learn.stage === 'growing' ? 'Getting to know you' : 'Learning your habits'} />

      {lead ? (
        <CoachCard n={lead} currency={cur} />
      ) : (
        <div className="card coach coach-good">
          <span className="coach-eyebrow">
            <Icon name="sparkles" size={15} strokeWidth={2.1} /> Your guide
          </span>
          <h2>{data.expenses.length ? 'All calm today' : 'Hi, I’m your money guide'}</h2>
          <p>{data.expenses.length ? `You have ${fmt(snap.status.left)} free today. I'll speak up when there's something worth knowing.` : 'Log what you spend and I’ll learn your habits, then show you where to save and when it’s fine to treat yourself.'}</p>
        </div>
      )}

      {enough && <ScoreCard score={score} />}

      {rest.length > 0 && (
        <div className="nudges">
          {rest.slice(0, 3).map((n) => (
            <NudgeCard key={n.id} n={n} currency={cur} />
          ))}
        </div>
      )}

      {meal && (meal.fits.length > 0 || meal.stretch) && (
        <Section title="Today’s Food Budget">
          <div className="card meal">
            <p className="meal-note">{meal.note}</p>
            {meal.fits.length > 0 && (
              <>
                <span className="eyebrow">Fits the budget</span>
                <div className="meal-fits">
                  {meal.fits.map((h) => (
                    <div key={h.key} className="meal-item">
                      {h.merchant ? <MerchantLogo m={h.merchant} size={40} /> : <CategoryTile id={h.category} size={40} />}
                      <div>
                        <strong>{h.favourite ?? h.label}</strong>
                        <span>
                          {h.favourite ? `${h.label} · ` : ''}about {fmt(h.avg)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
            {meal.stretch && (
              <p className="meal-stretch">
                <Icon name="heart" size={15} strokeWidth={2.2} />
                Craving {meal.stretch.habit.favourite ?? meal.stretch.habit.label}? At about {fmt(meal.stretch.habit.avg)} it still fits if the other {meal.meals.length === 2 ? 'meal stays' : 'meals stay'} around {fmt(meal.stretch.others)}.
              </p>
            )}
          </div>
        </Section>
      )}

      <Section title="Challenges" footer="Small, short goals. They build the habit faster than a budget alone.">
        {active.length > 0 && (
          <Group>
            {active.map((a) => (
              <div key={a.c.id} className="row">
                <span className="row-icon">
                  <ChallengeRing fraction={a.fraction} state={a.state} />
                </span>
                <span className="row-body">
                  <span className="row-title">{a.title}</span>
                  <span className={`row-sub ${a.state === 'won' ? 'tone-good' : a.state === 'lost' ? 'tone-warn' : ''}`}>{a.progress}</span>
                </span>
                <button type="button" className="btn-text" onClick={() => endChallenge(a.c.id)}>
                  {a.state === 'active' ? 'Stop' : 'Clear'}
                </button>
              </div>
            ))}
          </Group>
        )}
        {ideas.length > 0 && (
          <div className="ideas">
            {ideas.map((i) => {
              const startDay = i.kind === 'no-spend-day' && new Date().getHours() >= 11 ? addDays(today, 1) : today
              return (
                <div key={i.kind + (i.merchant ?? '')} className="card idea">
                  <strong>{i.title}</strong>
                  <p>{i.body}</p>
                  <span className="idea-saves">Keeps about {fmt(i.saves)}</span>
                  <button type="button" className="btn-tinted" onClick={() => startChallenge({ kind: i.kind, start: startDay, end: addDays(startDay, i.days - 1), merchant: i.merchant, createdAt: Date.now() })}>
                    Start
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </Section>

      {loves.some((h) => h.perWeek >= 0.5 && h.category !== 'bills') && <WhatIf habits={loves.filter((h) => h.perWeek >= 0.5 && h.category !== 'bills')} daysLeft={snap.status.daysLeft} />}

      <Section title="Ways to Save" action={monthly > 0 ? <span className="section-meta">up to {fmt(monthly)}/mo</span> : undefined}>
        {saves.length ? (
          <>
            <div className="card save-total">
              <div>
                <span className="eyebrow">If you did all of these</span>
                <Money value={monthly * 12} currency={cur} className="save-year" />
                <span className="muted"> a year</span>
              </div>
              <Tile icon="piggy" color="var(--green)" size={44} />
            </div>
            <div className="nudges">
              {saves.map((n) => (
                <NudgeCard key={n.id} n={n} currency={cur} />
              ))}
            </div>
          </>
        ) : (
          <EmptyState icon="piggy" title="Nothing to cut yet" body={learn.stage === 'learning' ? 'I need a week or so of your spending to find real savings.' : 'Your habits look lean. I’ll tell you when something changes.'} />
        )}
      </Section>

      {enough && (
        <Section title="The 50/30/20 Check" footer="A simple rule of thumb: half your income on needs, 30% on wants, 20% saved. Needs here are fixed costs and EMIs; wants are everything you spend day to day.">
          <div className="card rule">
            <div className="split" role="img" aria-label="Needs, wants and savings">
              {buckets.map((bk) => (
                <span key={bk.label} style={{ flexGrow: Math.max(0.01, bk.amount), background: bk.label === 'Needs' ? 'var(--blue)' : bk.label === 'Wants' ? 'var(--orange)' : 'var(--green)' }} />
              ))}
            </div>
            {buckets.map((bk) => (
              <div key={bk.label} className="rule-row">
                <i style={{ background: bk.label === 'Needs' ? 'var(--blue)' : bk.label === 'Wants' ? 'var(--orange)' : 'var(--green)' }} />
                <div>
                  <strong>
                    {bk.label} <span className="muted">· {Math.round(bk.pct * 100)}% of income, aim {Math.round(bk.target * 100)}%</span>
                  </strong>
                  <span>{bk.verdict}</span>
                </div>
                <Money value={bk.amount} currency={cur} />
              </div>
            ))}
          </div>
        </Section>
      )}

      {debts.length > 0 && (
        <Section title="Debt-Free Dates" footer="When each EMI ends, that money goes back into your daily limit.">
          <Group>
            {debts.map((d) => (
              <Row
                key={d.name}
                icon={<Tile icon="card" color="var(--orange)" />}
                title={d.name}
                subtitle={`${d.left} left${d.last ? ` · last one ${fmtDayMonth(d.last)}` : ''}${d.months !== null ? ` · ${d.months <= 1 ? 'next month' : `in ${d.months} months`}` : ''}`}
                value={<span className="tone-good">+{fmt(d.amount)}/mo</span>}
              />
            ))}
          </Group>
        </Section>
      )}

      {loves.length > 0 && (
        <Section title="What You Love" footer="Your usual places and orders. I use these to suggest cheaper swaps and treats that fit.">
          <Group>
            {loves.map((h) => (
              <Row
                key={h.key}
                icon={h.merchant ? <MerchantLogo m={h.merchant} /> : <CategoryTile id={h.category} />}
                title={h.favourite ? `${h.favourite}` : h.label}
                subtitle={`${h.favourite ? `${h.label} · ` : ''}${h.perWeek >= 1 ? `${h.perWeek.toFixed(h.perWeek < 3 ? 1 : 0)}× a week` : `${Math.max(1, Math.round(h.perWeek * 4.33))}× a month`} · mostly ${when(h.hour)}`}
                value={`~${fmt(h.avg)}`}
              />
            ))}
          </Group>
        </Section>
      )}

      <p className="guide-foot">
        <Icon name="sparkles" size={14} strokeWidth={2} /> {learn.label} Everything is worked out on this phone. Nothing leaves it.
      </p>
    </div>
  )
}

function CoachCard({ n, currency }: { n: Nudge; currency: string }) {
  const t = TONE[n.tone]
  return (
    <div className={`card coach coach-${n.tone}`} style={{ ['--tone' as string]: t.color }}>
      <span className="coach-eyebrow">
        <Icon name="sparkles" size={15} strokeWidth={2.1} /> Your guide
      </span>
      <h2>{n.title}</h2>
      <p>{n.body}</p>
      {n.impact && (
        <span className="coach-impact">
          <Money value={n.impact.amount} currency={currency} /> {n.impact.label}
        </span>
      )}
    </div>
  )
}

export function NudgeCard({ n, currency, compact }: { n: Nudge; currency: string; compact?: boolean }) {
  const t = TONE[n.tone]
  return (
    <div className={`card nudge ${compact ? 'is-compact' : ''}`} style={{ ['--tone' as string]: t.color }}>
      <div className="nudge-icon">{n.merchant ? <MerchantLogo m={n.merchant} size={36} /> : <Tile icon={t.icon} color={t.color} size={36} />}</div>
      <div className="nudge-body">
        <strong>{n.title}</strong>
        <p>{n.body}</p>
      </div>
      {n.impact && (
        <div className="nudge-impact">
          <Money value={n.impact.amount} currency={currency} />
          <span>{n.impact.label}</span>
        </div>
      )}
    </div>
  )
}

function ScoreCard({ score }: { score: ReturnType<typeof moneyScore> }) {
  const color = score.score >= 65 ? 'var(--green)' : score.score >= 50 ? 'var(--orange)' : 'var(--red)'
  const size = 92
  const stroke = 10
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="card score">
      <div className="score-top">
        <div className="score-ring">
          <svg width={size} height={size} aria-hidden="true">
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.18} strokeWidth={stroke} />
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(c * score.score) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} className="score-arc" />
          </svg>
          <span className="score-num">{score.score}</span>
        </div>
        <div>
          <span className="eyebrow">Money health</span>
          <h3 style={{ color }}>{score.label}</h3>
          <p className="muted">Out of 100, from how you spend, save, pace the month and borrow.</p>
        </div>
      </div>
      <div className="score-parts">
        {score.parts.map((p) => (
          <div key={p.label} className="score-part">
            <div>
              <strong>{p.label}</strong>
              <span>{p.note}</span>
            </div>
            <b>
              {p.points}
              <small>/{p.max}</small>
            </b>
          </div>
        ))}
      </div>
    </div>
  )
}

function ChallengeRing({ fraction, state }: { fraction: number; state: 'active' | 'won' | 'lost' }) {
  const color = state === 'won' ? 'var(--green)' : state === 'lost' ? 'var(--orange)' : 'var(--indigo)'
  const size = 34
  const stroke = 4.5
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <span className="challenge-ring">
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.2} strokeWidth={stroke} />
        {fraction > 0.01 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * Math.min(1, fraction)} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <Icon name={state === 'won' ? 'check' : state === 'lost' ? 'repeat' : 'flame'} size={14} strokeWidth={2.3} />
    </span>
  )
}

/** "What if I skipped some of these?" with the effect on the daily limit, month and year. */
function WhatIf({ habits: list, daysLeft }: { habits: Habit[]; daysLeft: number }) {
  const { fmt, data } = useStore()
  const cur = data.settings.currency
  const [pick, setPick] = useState(list[0].key)
  const h = list.find((x) => x.key === pick) ?? list[0]
  const max = Math.max(1, Math.round(h.perWeek))
  const [skip, setSkip] = useState(1)
  // Never skip more than you actually have: half a time a week can only save half.
  const n = Math.min(skip, max)
  const monthly = Math.min(n, h.perWeek) * 4.33 * h.avg
  return (
    <Section title="What If…" footer="Move the slider to see what cutting back would give you. Nothing changes until you do it.">
      <div className="card whatif">
        <div className="whatif-picks">
          {list.slice(0, 5).map((x) => (
            <button key={x.key} type="button" className={`whatif-pick ${x.key === h.key ? 'is-on' : ''}`} onClick={() => setPick(x.key)}>
              {x.merchant ? <MerchantLogo m={x.merchant} size={28} /> : <CategoryTile id={x.category} size={28} />}
              <span>{x.favourite ?? x.label}</span>
            </button>
          ))}
        </div>
        <p className="whatif-q">
          Skip <b>{n}</b> {h.favourite ?? h.label} {n === 1 ? 'a week' : 'a week'} <span className="muted">(you have about {h.perWeek.toFixed(1)}, ~{fmt(h.avg)} each)</span>
        </p>
        <input className="slider" type="range" min={0} max={max} step={1} value={n} onChange={(e) => setSkip(Number(e.target.value))} aria-label="Skips per week" />
        <div className="whatif-out">
          <div>
            <Money value={monthly / 30.4} currency={cur} />
            <span>more a day</span>
          </div>
          <div>
            <Money value={monthly} currency={cur} />
            <span>a month</span>
          </div>
          <div>
            <Money value={monthly * 12} currency={cur} />
            <span>a year</span>
          </div>
        </div>
        {n > 0 && <p className="muted whatif-note">Starting today, that's about {fmt((n * h.avg * daysLeft) / 7)} more before payday.</p>}
      </div>
    </Section>
  )
}
