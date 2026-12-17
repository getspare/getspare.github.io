import { useEffect, useRef, useState } from 'react'
import { useStore, isAppData } from '../lib/store'
import { cycleFor, diffDays, fmtDayMonth, addDays, ordinal } from '../lib/dates'
import { uid } from '../lib/format'
import { Icon, type IconName } from '../components/Icon'
import { Money, Tile, useOverlay } from '../components/ui'
import { Ring } from '../components/Ring'
import { BrandMark, Wordmark } from '../components/Brand'
import { AmountField } from '../components/Fields'
import { payByDate } from '../lib/splits'
import type { PlanKind } from '../lib/types'

interface Draft {
  key: string
  /** 'split' is money owed to a friend, entered on the credits step */
  kind: PlanKind | 'split'
  name: string
  amount: string
  dueDay?: number
  /** Instalments in all; 0 means it never ends, like a credit card */
  total: number
  paid: number
}

interface StepMeta {
  kind: Exclude<PlanKind, 'income'>
  title: string
  body: string
  icon: IconName
  color: string
  suggestions: string[]
}

const LIST_STEPS: StepMeta[] = [
  { kind: 'fixed', title: 'Fixed costs', body: 'Money that leaves every month, no matter what.', icon: 'house', color: 'var(--blue)', suggestions: ['Rent', 'Send home', 'Electricity', 'Internet', 'Phone', 'Subscriptions', 'Gym'] },
  { kind: 'credit', title: 'Credits & EMIs', body: 'Card bills and loans you pay back each month.', icon: 'card', color: 'var(--orange)', suggestions: ['Credit card', 'Phone EMI', 'Car loan', 'Personal loan', 'Education loan'] },
  { kind: 'saving', title: 'Pay yourself first', body: 'Set aside before anything else, so it never gets spent.', icon: 'piggy', color: 'var(--green)', suggestions: ['Emergency fund', 'Investments', 'Travel fund', 'Big purchase'] },
]

/** Salary, the list steps, then the reveal. Step 0 is the welcome screen. */
const TOTAL_STEPS = LIST_STEPS.length + 2

export function Onboarding() {
  const { today, data, finishOnboarding, replaceAll } = useStore()
  const { toast } = useOverlay()
  const [step, setStep] = useState(0)
  const [salary, setSalary] = useState('')
  const [payday, setPayday] = useState(1)
  const [items, setItems] = useState<Draft[]>([])
  const file = useRef<HTMLInputElement>(null)
  const cur = data.settings.currency

  const sal = Number(salary) || 0
  const amt = (i: Draft) => Number(i.amount) || 0
  const committed = items.reduce((s, i) => s + amt(i), 0)
  const owed = items.filter((i) => i.kind === 'split').reduce((s, i) => s + amt(i), 0)
  const spendable = sal - committed
  const cycle = cycleFor(today, payday)
  const daysLeft = diffDays(today, cycle.end) + 1
  // Same sum the budget engine does: the regular month spread over the full period, splits taken from the days left.
  const perDay = (sal - (committed - owed)) / cycle.days - owed / daysLeft

  const next = () => setStep((s) => Math.min(s + 1, TOTAL_STEPS))
  const back = () => setStep((s) => Math.max(s - 1, 0))

  const finish = () => {
    const valid = items.filter((i) => i.name.trim() && amt(i) > 0)
    finishOnboarding(
      { salary: sal, payday },
      valid
        .filter((i) => i.kind !== 'split')
        .map((i) => ({
          kind: i.kind as PlanKind,
          name: i.name.trim(),
          amount: amt(i),
          dueDay: i.dueDay,
          ...(i.kind === 'credit' && i.total > 0 ? { total: i.total, paid: Math.min(i.paid, i.total), asOf: today } : {}),
        })),
      valid.filter((i) => i.kind === 'split').map((i) => ({ friend: i.name.trim(), amount: amt(i), note: '', date: today, budget: true, payBy: payByDate(today, payday, 'this') })),
    )
  }

  const restore = async (f: File) => {
    try {
      const parsed: unknown = JSON.parse(await f.text())
      if (!isAppData(parsed)) throw new Error('bad')
      replaceAll(parsed)
    } catch {
      toast("That file isn't a GetSpare backup")
    }
  }

  if (step === 0) {
    return (
      <div className="onb onb-welcome">
        <div className="welcome-art">
          <div className="welcome-glow" />
          <BrandMark size={128} animate />
        </div>
        <h1 className="welcome-title">
          <Wordmark size={44} />
        </h1>
        <p className="welcome-sub">See what you can spare today.</p>
        <ul className="welcome-points">
          <li>
            <Tile icon="wallet" color="var(--mint)" /> Salary in, bills and savings set aside
          </li>
          <li>
            <Tile icon="today" color="var(--green)" /> One number for today, updated as you spend
          </li>
          <li>
            <Tile icon="repeat" color="var(--blue)" /> Spend less today, get more tomorrow
          </li>
        </ul>
        <div className="onb-actions">
          <button type="button" className="btn-primary" onClick={next}>
            Get Started
          </button>
          <button type="button" className="btn-plain" onClick={() => file.current?.click()}>
            Restore from Backup
          </button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
        </div>
      </div>
    )
  }

  const listStep = step >= 2 && step < 2 + LIST_STEPS.length ? LIST_STEPS[step - 2] : null
  const isReveal = step === TOTAL_STEPS

  return (
    <div className="onb">
      <div className="onb-top">
        <button type="button" className="icon-btn" onClick={back} aria-label="Back">
          <Icon name="chevronLeft" size={20} strokeWidth={2.2} />
        </button>
        <div className="dots" aria-label={`Step ${step} of ${TOTAL_STEPS}`}>
          {Array.from({ length: TOTAL_STEPS }, (_, i) => (
            <span key={i} className={i + 1 === step ? 'is-on' : ''} />
          ))}
        </div>
        <span className="icon-btn-spacer" />
      </div>

      {step === 1 && (
        <div className="onb-body" key="salary">
          <Tile icon="wallet" color="var(--mint)" size={56} />
          <h1>Monthly salary</h1>
          <p className="onb-lead">What lands in your account each month, after tax.</p>
          <AmountField value={salary} onChange={setSalary} currency={cur} autoFocus label="Monthly salary" />
          <div className="payday">
            <span>Paid on the</span>
            <select value={payday} onChange={(e) => setPayday(Number(e.target.value))} aria-label="Payday">
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {ordinal(d)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {listStep && <ListStep key={listStep.kind} meta={listStep} items={items} setItems={setItems} currency={cur} />}

      {isReveal && <Reveal perDay={perDay} spendable={spendable} salary={sal} committed={committed} days={daysLeft} payday={addDays(cycle.end, 1)} partial={daysLeft < cycle.days} currency={cur} />}

      <div className="onb-footer">
        {step > 1 && !isReveal && (
          <div className="live glass">
            <span>Left to spend</span>
            <strong className={spendable < 0 ? 'tone-bad' : ''}>
              <Money value={spendable} currency={cur} animate /> · <Money value={perDay} currency={cur} animate />
              /day
            </strong>
          </div>
        )}
        {isReveal ? (
          <button type="button" className="btn-primary" onClick={finish} disabled={spendable <= 0}>
            Start Using GetSpare
          </button>
        ) : (
          <button type="button" className="btn-primary" onClick={next} disabled={step === 1 && sal <= 0}>
            {listStep && !items.some((i) => (i.kind === listStep.kind || (listStep.kind === 'credit' && i.kind === 'split')) && amt(i) > 0) ? 'Skip' : 'Continue'}
          </button>
        )}
      </div>
    </div>
  )
}

function ListStep({ meta, items, setItems, currency }: { meta: StepMeta; items: Draft[]; setItems: (f: (d: Draft[]) => Draft[]) => void; currency: string }) {
  const mine = items.filter((i) => i.kind === meta.kind || (meta.kind === 'credit' && i.kind === 'split'))
  const used = new Set(mine.map((i) => i.name))
  // A suggested row already has a name, so it starts on the amount; a blank one starts on the name.
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const refs = useRef(new Map<string, HTMLInputElement>())

  useEffect(() => {
    if (focusKey) refs.current.get(focusKey)?.focus()
  }, [focusKey])

  const add = (name: string, kind: Draft['kind'] = meta.kind) => {
    const key = uid()
    setItems((d) => [...d, { key, kind, name, amount: '', total: 0, paid: 0 }])
    setFocusKey(name ? key : `${key}:name`)
  }
  const update = (key: string, patch: Partial<Draft>) => setItems((d) => d.map((i) => (i.key === key ? { ...i, ...patch } : i)))
  const remove = (key: string) => setItems((d) => d.filter((i) => i.key !== key))

  return (
    <div className="onb-body" key={meta.kind}>
      <Tile icon={meta.icon} color={meta.color} size={56} />
      <h1>{meta.title}</h1>
      <p className="onb-lead">{meta.body}</p>

      {mine.length > 0 && (
        <div className="group draft-list">
          {mine.map((i) => (
            <div key={i.key} className="draft">
              <div className="draft-main">
                {i.kind === 'split' && (
                  <span className="draft-badge">
                    <Icon name="person" size={13} strokeWidth={2.2} />
                  </span>
                )}
                <input ref={(el) => {
                    if (el) refs.current.set(`${i.key}:name`, el)
                    else refs.current.delete(`${i.key}:name`)
                  }} className="draft-name" value={i.name} placeholder={i.kind === 'split' ? "Friend's name" : 'Name'} onChange={(e) => update(i.key, { name: e.target.value })} aria-label="Name" maxLength={40} />
                <label className="draft-amount">
                  <AmountInline value={i.amount} onChange={(v) => update(i.key, { amount: v })} currency={currency} inputRef={(el) => {
                    if (el) refs.current.set(i.key, el)
                    else refs.current.delete(i.key)
                  }} />
                </label>
                <button type="button" className="draft-remove" onClick={() => remove(i.key)} aria-label={`Remove ${i.name || 'item'}`}>
                  <Icon name="xmark" size={14} />
                </button>
              </div>
              {i.kind === 'split' ? (
                <div className="draft-meta">
                  <span className="draft-note">Split · you owe them</span>
                </div>
              ) : (
                (i.kind === 'fixed' || i.kind === 'credit') && (
                  <div className="draft-meta">
                    <select className="mini-pick" value={i.dueDay ?? ''} onChange={(e) => update(i.key, { dueDay: e.target.value ? Number(e.target.value) : undefined })} aria-label="Due day">
                      <option value="">No due day</option>
                      {Array.from({ length: 31 }, (_, d) => d + 1).map((d) => (
                        <option key={d} value={d}>
                          Due {ordinal(d)}
                        </option>
                      ))}
                    </select>
                    {i.kind === 'credit' && (
                      <select className="mini-pick" value={i.total} onChange={(e) => { const total = Number(e.target.value); update(i.key, { total, paid: Math.min(i.paid, total) }) }} aria-label="Instalments in all">
                        <option value={0}>Ongoing</option>
                        {Array.from({ length: 59 }, (_, n) => n + 2).map((n) => (
                          <option key={n} value={n}>
                            {n} instalments
                          </option>
                        ))}
                      </select>
                    )}
                    {i.kind === 'credit' && i.total > 0 && (
                      <select className="mini-pick" value={Math.min(i.paid, i.total)} onChange={(e) => update(i.key, { paid: Number(e.target.value) })} aria-label="Instalments paid so far">
                        {Array.from({ length: i.total + 1 }, (_, n) => n).map((n) => (
                          <option key={n} value={n}>
                            {n} paid · {i.total - n} left
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )
              )}
            </div>
          ))}
        </div>
      )}

      <div className="suggest-chips">
        {meta.suggestions
          .filter((s) => !used.has(s))
          .map((s) => (
            <button key={s} type="button" onClick={() => add(s)}>
              <Icon name="plus" size={14} strokeWidth={2.4} />
              {s}
            </button>
          ))}
        <button type="button" onClick={() => add('')}>
          <Icon name="plus" size={14} strokeWidth={2.4} />
          Other
        </button>
        {meta.kind === 'credit' && (
          <button type="button" className="chip-split" onClick={() => add('', 'split')}>
            <Icon name="person" size={14} strokeWidth={2.2} />
            Owe a friend
          </button>
        )}
      </div>
      {meta.kind === 'credit' && <p className="onb-hint">Owe someone for a Google Pay split? Add it with “Owe a friend”. It's set aside until you pay them back.</p>}
    </div>
  )
}

function AmountInline({ value, onChange, currency, inputRef }: { value: string; onChange: (v: string) => void; currency: string; inputRef: (el: HTMLInputElement | null) => void }) {
  const sym = new Intl.NumberFormat(undefined, { style: 'currency', currency }).formatToParts(0).find((p) => p.type === 'currency')?.value
  return (
    <>
      <span className="muted">{sym}</span>
      <input
        ref={inputRef}
        inputMode="decimal"
        placeholder="0"
        value={value}
        aria-label="Amount per month"
        onChange={(e) => {
          const v = e.target.value.replace(/[^0-9.]/g, '')
          if (/^\d{0,8}(\.\d{0,2})?$/.test(v)) onChange(v)
        }}
      />
    </>
  )
}

function Reveal({ perDay, spendable, salary, committed, days, payday, partial, currency }: { perDay: number; spendable: number; salary: number; committed: number; days: number; payday: string; partial: boolean; currency: string }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const t = window.setTimeout(() => setShown(1), 250)
    return () => window.clearTimeout(t)
  }, [])
  if (spendable <= 0) {
    return (
      <div className="onb-body reveal">
        <Tile icon="info" color="var(--orange)" size={56} />
        <h1>Not quite there</h1>
        <p className="onb-lead">Your costs and savings add up to more than your salary. Go back and lower a savings goal or a cost.</p>
      </div>
    )
  }
  return (
    <div className="onb-body reveal">
      <Ring fraction={shown} mood="good" size={230} stroke={24}>
        <span className="ring-label">Every day</span>
        <Money value={shown ? perDay : 0} currency={currency} animate className="ring-amount" />
        <span className="ring-of">for {days} days</span>
      </Ring>
      <h1>You're set</h1>
      <div className="group reveal-sum">
        <div className="sum-row">
          <span>Salary</span>
          <Money value={salary} currency={currency} />
        </div>
        <div className="sum-row">
          <span>Set aside</span>
          <span>
            −<Money value={committed} currency={currency} />
          </span>
        </div>
        <div className="sum-row is-total">
          <span>Free to spend</span>
          <Money value={spendable} currency={currency} />
        </div>
      </div>
      <p className="onb-lead">
        {partial ? `You're starting mid-month, so GetSpare counts from today: ${days} days until payday on ${fmtDayMonth(payday)}. ` : ''}
        Spend less one day and the days after get more. Go over and they get a little less.
      </p>
    </div>
  )
}
