import { useState } from 'react'
import { useStore } from '../lib/store'
import { instalments, paidIn } from '../lib/budget'
import { bankCheck, latestBalances } from '../lib/bank'
import { isSettled, openSplits, payByDate, payWhen, settledOn, splitLeft, splitPaid } from '../lib/splits'
import { fmtDayMonth, ordinal } from '../lib/dates'
import { Icon, type IconName } from '../components/Icon'
import { Group, Money, NavHeader, Row, Section, Segmented, Tile, Toggle, useOverlay } from '../components/ui'
import { Sheet } from '../components/Sheet'
import { AmountField, DayField, StepperField, TextField } from '../components/Fields'
import { Settings } from './Settings'
import type { BankBalance, OneOff, PlanItem, PlanKind, Split } from '../lib/types'

interface KindMeta {
  title: string
  add: string
  icon: IconName
  color: string
  footer: string
  placeholder: string
}

const KINDS: Record<PlanKind, KindMeta> = {
  income: { title: 'Other Income', add: 'Add Income', icon: 'arrowDown', color: 'var(--mint)', footer: 'Regular money besides your salary, like rent from a tenant or freelance work.', placeholder: 'Freelance' },
  fixed: { title: 'Fixed Costs', add: 'Add Fixed Cost', icon: 'house', color: 'var(--blue)', footer: 'Paid every month. Set aside on payday, so they never touch your daily limit.', placeholder: 'Rent' },
  credit: { title: 'Credits & EMIs', add: 'Add Credit', icon: 'card', color: 'var(--orange)', footer: 'Card bills, loans and EMIs you pay each month.', placeholder: 'Credit card' },
  saving: { title: 'Savings', add: 'Add Savings Goal', icon: 'piggy', color: 'var(--green)', footer: 'Paid to yourself first. GetSpare never lets your spending touch this.', placeholder: 'Emergency fund' },
}

type Editing = { type: 'item'; kind: PlanKind; item?: PlanItem } | { type: 'bank'; item?: BankBalance } | { type: 'salary' } | { type: 'oneoff'; item?: OneOff } | { type: 'split'; item?: Split } | { type: 'settings' } | null

/** "Due on the 5th", or for instalments "2 of 3 left · next 5 Jan" */
export function itemSubtitle(p: PlanItem, today: string): string | undefined {
  const inst = instalments(p, today)
  if (inst) {
    if (inst.left === 0) return 'All paid off'
    return `${inst.left} of ${inst.total} left${inst.next ? ` · next ${fmtDayMonth(inst.next)}` : ''}`
  }
  return p.dueDay ? `${p.kind === 'income' ? 'On' : 'Due on'} the ${ordinal(p.dueDay)}` : undefined
}

export function Plan() {
  const { data, today, snap, fmt } = useStore()
  const [editing, setEditing] = useState<Editing>(null)
  const b = snap.breakdown
  const cur = data.settings.currency
  const close = () => setEditing(null)

  const segments = [
    { label: 'Fixed', value: b.fixed, color: 'var(--blue)' },
    { label: b.oneOffOut + b.owed > 0 ? 'Credits & set aside' : 'Credits', value: b.credit + b.oneOffOut + b.owed, color: 'var(--orange)' },
    { label: 'Savings', value: b.saving, color: 'var(--green)' },
    // A full month's split of income, so the bar always adds up to what comes in (even in a part-month).
    { label: 'To spend', value: Math.max(0, b.salary + b.extraIncome + b.oneOffIn - b.fixed - b.credit - b.saving - b.oneOffOut - b.owed), color: 'var(--mint)' },
  ].filter((s) => s.value > 0)

  const inCycle = data.oneOffs.filter((o) => o.date >= snap.cycle.start && o.date <= snap.cycle.end)
  // Money in from statements is grouped into one line, so a month of small credits doesn't fill the list.
  const fromStatements = inCycle.filter((o) => o.source === 'import')
  const oneOffs = inCycle.filter((o) => o.source !== 'import').sort((a, z) => (a.date < z.date ? 1 : -1))
  const paidNote = (p: PlanItem) => {
    const paid = paidIn(data, p, snap.cycle)
    if (!paid) return itemSubtitle(p, today)
    const last = (data.paid ?? []).filter((x) => x.plan === p.id && x.date >= snap.cycle.start && x.date <= snap.cycle.end).reduce((a, x) => (x.date > a ? x.date : a), '')
    const state = paid >= p.amount - 1 ? `Paid ${fmtDayMonth(last)}` : `${fmt(paid)} of ${fmt(p.amount)} paid`
    return paid > p.amount + 1 ? `${state} · ${fmt(paid - p.amount)} more than planned, counted` : state
  }

  return (
    <div className="screen">
      <NavHeader
        title="Plan"
        trailing={
          <button type="button" className="icon-btn glass-btn" onClick={() => setEditing({ type: 'settings' })} aria-label="Settings">
            <Icon name="gear" size={20} />
          </button>
        }
      />

      <div className="card flow wash" style={{ ['--wash' as string]: 'var(--mint)' }}>
        <span className="eyebrow">Free to spend this month</span>
        <Money value={b.spendable} currency={cur} animate className={`flow-value ${b.spendable < 0 ? 'tone-bad' : ''}`} />
        <span className="muted">
          {fmt(snap.baseline)} a day · {snap.cycle.days} days from {fmtDayMonth(snap.cycle.start)}
        </span>
        {b.income > 0 && (
          <>
            <div className="split" role="img" aria-label="Where your income goes">
              {segments.map((s) => (
                <span key={s.label} style={{ flexGrow: s.value, background: s.color }} />
              ))}
            </div>
            <div className="split-legend">
              {segments.map((s) => (
                <span key={s.label}>
                  <i style={{ background: s.color }} />
                  {s.label} <b>{fmt(s.value)}</b>
                </span>
              ))}
            </div>
          </>
        )}
        {b.prorate < 1 && <p className="flow-note">Your first month counts from the day you started, so it gets {Math.round(b.prorate * 100)}% of the usual amount.</p>}
        {b.spendable < 0 && <p className="flow-warn">Your commitments are more than your income. Lower a savings goal or a cost to get a daily limit.</p>}
      </div>

      <BankSection onEdit={(item) => setEditing({ type: 'bank', item })} />

      <Section title="Income">
        <Group>
          <Row icon={<Tile icon="wallet" color="var(--mint)" />} title="Salary" subtitle={`Paid on the ${ordinal(data.settings.payday)}`} value={fmt(data.settings.salary)} chevron onClick={() => setEditing({ type: 'salary' })} />
          {b.carryIn !== 0 && <Row icon={<Tile icon="repeat" color="var(--teal)" />} title="Carried from last month" value={fmt(b.carryIn)} />}
          {data.plan
            .filter((p) => p.kind === 'income')
            .map((p) => (
              <Row key={p.id} icon={<Tile icon="arrowDown" color="var(--mint)" />} title={p.name} subtitle={itemSubtitle(p, today)} value={fmt(p.amount)} chevron onClick={() => setEditing({ type: 'item', kind: 'income', item: p })} />
            ))}
          <Row icon={<Icon name="plus" size={18} />} title="Add Income" tone="tint" onClick={() => setEditing({ type: 'item', kind: 'income' })} />
        </Group>
      </Section>

      {(['fixed', 'credit', 'saving'] as const).map((kind) => {
        const meta = KINDS[kind]
        const items = data.plan.filter((p) => p.kind === kind)
        const total = kind === 'credit' ? b.credit : items.reduce((s, p) => s + p.amount, 0)
        return (
          <div key={kind}>
            <Section title={meta.title} action={total > 0 ? <span className="section-meta">{fmt(total)}</span> : undefined} footer={meta.footer}>
              <Group>
                {items.map((p) => {
                  const done = instalments(p, today)?.left === 0
                  return <Row key={p.id} done={done} icon={<Tile icon={done ? 'check' : meta.icon} color={done ? 'var(--gray)' : meta.color} />} title={p.name} subtitle={paidNote(p)} value={fmt(p.amount)} chevron onClick={() => setEditing({ type: 'item', kind, item: p })} />
                })}
                <Row icon={<Icon name="plus" size={18} />} title={meta.add} tone="tint" onClick={() => setEditing({ type: 'item', kind })} />
              </Group>
            </Section>
            {kind === 'credit' && <OwedSection onEdit={(item) => setEditing({ type: 'split', item })} />}
          </div>
        )
      })}

      <Section title="This Month Only" footer="A bonus, a wedding gift, a surprise repair. Changes this month's daily limit, then goes away.">
        <Group>
          {fromStatements.length > 0 && (
            <Row
              icon={<Tile icon="download" color="var(--mint)" />}
              title="Money in from statements"
              subtitle={`${fromStatements.length} ${fromStatements.length === 1 ? 'payment' : 'payments'} received this month`}
              value={<span className="tone-good">+{fmt(fromStatements.reduce((a, o) => a + (o.type === 'income' ? o.amount : -o.amount), 0))}</span>}
            />
          )}
          {oneOffs.map((o) => (
            <Row
              key={o.id}
              icon={<Tile icon={o.type === 'income' ? 'arrowDown' : 'arrowUp'} color={o.type === 'income' ? 'var(--mint)' : 'var(--red)'} />}
              title={o.name}
              subtitle={fmtDayMonth(o.date)}
              value={<span className={o.type === 'income' ? 'tone-good' : ''}>{o.type === 'income' ? '+' : '−'}{fmt(o.amount)}</span>}
              chevron
              onClick={() => setEditing({ type: 'oneoff', item: o })}
            />
          ))}
          <Row icon={<Icon name="plus" size={18} />} title="Add One-Off" tone="tint" onClick={() => setEditing({ type: 'oneoff' })} />
        </Group>
      </Section>

      <Sheet open={editing?.type === 'item'} onClose={close} label="Edit plan item">
        {editing?.type === 'item' && <ItemForm key={editing.item?.id ?? editing.kind} kind={editing.kind} item={editing.item} onClose={close} />}
      </Sheet>
      <Sheet open={editing?.type === 'bank'} onClose={close} label="Bank balance">
        {editing?.type === 'bank' && <BankForm key={editing.item?.account ?? 'new'} item={editing.item} onClose={close} />}
      </Sheet>
      <Sheet open={editing?.type === 'salary'} onClose={close} label="Salary">
        {editing?.type === 'salary' && <SalaryForm onClose={close} />}
      </Sheet>
      <Sheet open={editing?.type === 'oneoff'} onClose={close} label="One-off">
        {editing?.type === 'oneoff' && <OneOffForm key={editing.item?.id ?? 'new'} item={editing.item} onClose={close} />}
      </Sheet>
      <Sheet open={editing?.type === 'split'} onClose={close} label="Split">
        {editing?.type === 'split' && <SplitForm key={editing.item?.id ?? 'new'} item={editing.item} onClose={close} />}
      </Sheet>
      <Sheet open={editing?.type === 'settings'} onClose={close} label="Settings" tall>
        {editing?.type === 'settings' && <Settings onClose={close} />}
      </Sheet>
    </div>
  )
}

function FormBar({ title, onClose, onSave, canSave }: { title: string; onClose: () => void; onSave: () => void; canSave: boolean }) {
  return (
    <div className="sheet-bar">
      <button type="button" className="btn-text" onClick={onClose}>
        Cancel
      </button>
      <strong>{title}</strong>
      <button type="button" className="btn-text is-bold" onClick={onSave} disabled={!canSave}>
        Done
      </button>
    </div>
  )
}

function ItemForm({ kind, item, onClose }: { kind: PlanKind; item?: PlanItem; onClose: () => void }) {
  const { data, today, savePlanItem, deletePlanItem, fmt } = useStore()
  const { confirm, toast } = useOverlay()
  const meta = KINDS[kind]
  const [name, setName] = useState(item?.name ?? '')
  const [amount, setAmount] = useState(item ? String(item.amount) : '')
  const [dueDay, setDueDay] = useState<number | undefined>(item?.dueDay)
  const [payee, setPayee] = useState(item?.payee ?? '')
  const current = item ? instalments(item, today) : null
  const [total, setTotal] = useState(item?.total ?? 0)
  const [paid, setPaid] = useState(current?.paid ?? 0)
  const ok = name.trim().length > 0 && Number(amount) > 0
  const hasInst = kind === 'credit' && total > 0
  const preview = hasInst ? instalments({ id: '', kind, name, amount: Number(amount) || 0, dueDay, total, paid: Math.min(paid, total), asOf: today }, today) : null

  const save = () => {
    if (!ok) return
    // Counts left as they were keep their original date, so instalments paid earlier this period still count.
    const untouched = !!item?.total && item.total === total && current?.paid === paid && item.dueDay === dueDay
    const inst = untouched ? { total, paid: item.paid, asOf: item.asOf } : { total, paid: Math.min(paid, total), asOf: today }
    savePlanItem({ id: item?.id, kind, name: name.trim(), amount: Number(amount), dueDay, payee: payee.trim() || undefined, ...(hasInst ? inst : { total: undefined, paid: undefined, asOf: undefined }) })
    onClose()
  }
  const remove = async () => {
    if (!item) return
    const active = !(instalments(item, today)?.left === 0)
    const effect = !active ? 'It’s already paid off, so your daily limit stays the same.' : kind === 'income' ? `Your daily limit goes down by about ${fmt(item.amount / 30)}.` : `Your daily limit goes up by about ${fmt(item.amount / 30)}.`
    if (!(await confirm({ title: `Delete ${item.name}?`, message: effect, confirmLabel: 'Delete', destructive: true }))) return
    deletePlanItem(item.id)
    onClose()
    toast(`${item.name} deleted`, { label: 'Undo', run: () => savePlanItem(item) })
  }

  return (
    <div className="form">
      <FormBar title={item ? meta.title.replace(/s$/, '') : meta.add} onClose={onClose} onSave={save} canSave={ok} />
      <AmountField value={amount} onChange={setAmount} currency={data.settings.currency} autoFocus={!item} label="Amount" />
      <p className="form-caption">a month</p>
      <div className="group">
        <TextField label="Name" value={name} onChange={setName} placeholder={meta.placeholder} />
        <DayField label={kind === 'income' ? 'Arrives' : 'Due'} value={dueDay} onChange={setDueDay} optional />
        {kind !== 'income' && <TextField label="Paid to" value={payee} onChange={setPayee} placeholder="Name on statement" />}
      </div>
      {kind !== 'income' && <p className="inst-summary">Optional. When you import a statement, payments to this person or company are recognised as {name.trim() || 'this'} and not counted twice.</p>}
      {kind === 'credit' && (
        <>
          <div className="group" style={{ marginTop: 22 }}>
            <StepperField label="Instalments in all" value={total} onChange={(v) => { setTotal(v); setPaid((p) => Math.min(p, v)) }} />
            {total > 0 && <StepperField label="Paid so far" value={Math.min(paid, total)} onChange={setPaid} max={total} />}
          </div>
          <p className="inst-summary">
            {!hasInst
              ? 'Leave at 0 for a bill that never ends, like a credit card.'
              : preview && preview.left === 0
                ? 'All paid off. It no longer counts against your money.'
                : preview && (
                    <>
                      {preview.left} left{preview.last ? `, last one on ${fmtDayMonth(preview.last)}` : ''}. After that your daily limit goes up by about <b>{fmt((Number(amount) || 0) / 30)}</b>.
                      {!dueDay && ' Add a due day and GetSpare ticks them off for you.'}
                    </>
                  )}
          </p>
        </>
      )}
      {item && (
        <button type="button" className="btn-danger-row" onClick={remove}>
          Delete
        </button>
      )}
    </div>
  )
}

function SalaryForm({ onClose }: { onClose: () => void }) {
  const { data, updateSettings } = useStore()
  const [amount, setAmount] = useState(String(data.settings.salary || ''))
  const [payday, setPayday] = useState(data.settings.payday)
  const ok = Number(amount) > 0
  return (
    <div className="form">
      <FormBar
        title="Salary"
        onClose={onClose}
        canSave={ok}
        onSave={() => {
          updateSettings({ salary: Number(amount), payday })
          onClose()
        }}
      />
      <AmountField value={amount} onChange={setAmount} currency={data.settings.currency} label="Monthly salary" />
      <p className="form-caption">after tax, each month</p>
      <div className="group">
        <DayField label="Payday" value={payday} onChange={(v) => setPayday(v ?? 1)} hint="Your month runs from one payday to the next." />
      </div>
    </div>
  )
}

function OneOffForm({ item, onClose }: { item?: OneOff; onClose: () => void }) {
  const { data, today, snap, fmt, saveOneOff, deleteOneOff } = useStore()
  const { confirm } = useOverlay()
  const [type, setType] = useState<OneOff['type']>(item?.type ?? 'expense')
  const [name, setName] = useState(item?.name ?? '')
  const [amount, setAmount] = useState(item ? String(item.amount) : '')
  const ok = name.trim().length > 0 && Number(amount) > 0
  return (
    <div className="form">
      <FormBar
        title={item ? 'One-Off' : 'New One-Off'}
        onClose={onClose}
        canSave={ok}
        onSave={() => {
          saveOneOff({ id: item?.id, type, name: name.trim(), amount: Number(amount), date: item?.date ?? today })
          onClose()
        }}
      />
      <div className="pad">
        <Segmented
          label="Type"
          value={type}
          onChange={setType}
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
          ]}
        />
      </div>
      <AmountField value={amount} onChange={setAmount} currency={data.settings.currency} autoFocus={!item} label="Amount" />
      <p className="form-caption">
        {type === 'income' ? 'adds' : 'takes'} about {fmt((Number(amount) || 0) / snap.status.daysLeft)} a day {type === 'income' ? 'to' : 'from'} the rest of this month
      </p>
      <div className="group">
        <TextField label="Name" value={name} onChange={setName} placeholder={type === 'income' ? 'Bonus' : 'Phone repair'} />
      </div>
      {item && (
        <button
          type="button"
          className="btn-danger-row"
          onClick={async () => {
            if (await confirm({ title: `Delete ${item.name}?`, confirmLabel: 'Delete', destructive: true })) {
              deleteOneOff(item.id)
              onClose()
            }
          }}
        >
          Delete
        </button>
      )}
    </div>
  )
}

function OwedSection({ onEdit }: { onEdit: (s?: Split) => void }) {
  const { data, today, snap, fmt } = useStore()
  const payday = data.settings.payday
  const open = openSplits(data)
  const settled = data.splits
    .filter((x) => isSettled(data, x) && (settledOn(data, x) ?? x.date) >= snap.cycle.start)
    .sort((a, z) => ((settledOn(data, a) ?? '') < (settledOn(data, z) ?? '') ? 1 : -1))
  const left = open.reduce((a, x) => a + splitLeft(data, x), 0)
  const when = (x: Split) => ({ this: 'pay this month', next: 'pay next month', later: x.payBy ? `pay by ${fmtDayMonth(x.payBy)}` : 'pay later' })[payWhen(x, today, payday)]
  return (
    <Section
      title="Owed to Friends"
      action={left > 0 ? <span className="section-meta">{fmt(left)}</span> : undefined}
      footer="Kept apart from your budget unless you set it aside. When you pay someone back, add it as a spend (tap + and pick them under “Paying back”). It counts that day and comes off here."
    >
      <Group>
        {open.map((x) => {
          const remaining = splitLeft(data, x)
          const partial = remaining < x.amount - 0.5
          return (
            <Row
              key={x.id}
              icon={<Tile icon="person" color="var(--cyan)" />}
              title={x.friend}
              subtitle={[x.note, when(x), x.budget ? 'set aside' : null, partial ? `${fmt(x.amount - remaining)} paid` : null].filter(Boolean).join(' · ')}
              value={fmt(remaining)}
              chevron
              onClick={() => onEdit(x)}
            />
          )
        })}
        {settled.map((x) => (
          <Row key={x.id} done icon={<Tile icon="check" color="var(--gray)" />} title={x.friend} subtitle={`Paid back ${fmtDayMonth(settledOn(data, x) ?? x.date)}`} value={fmt(x.amount)} chevron onClick={() => onEdit(x)} />
        ))}
        <Row icon={<Icon name="plus" size={18} />} title="Add What You Owe" tone="tint" onClick={() => onEdit()} />
      </Group>
    </Section>
  )
}

function SplitForm({ item, onClose }: { item?: Split; onClose: () => void }) {
  const { data, today, saveSplit, deleteSplit, addExpense, deleteExpense, restoreExpense, fmt } = useStore()
  const { confirm, toast } = useOverlay()
  const payday = data.settings.payday
  const [friend, setFriend] = useState(item?.friend ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const [amount, setAmount] = useState(item ? String(item.amount) : '')
  const initialWhen: 'this' | 'next' = item ? (payWhen(item, today, payday) === 'this' ? 'this' : 'next') : 'this'
  const [when, setWhen] = useState<'this' | 'next'>(initialWhen)
  const [aside, setAside] = useState(item?.budget ?? false)
  const ok = friend.trim().length > 0 && Number(amount) > 0
  const fields = () => ({ friend: friend.trim(), note: note.trim(), amount: Number(amount), date: item?.date ?? today, payBy: item && when === initialWhen ? item.payBy : payByDate(today, payday, when), budget: aside })
  const friends = [...new Set(data.splits.map((x) => x.friend))].filter((f) => f !== friend).slice(0, 6)
  const paid = item ? splitPaid(data, item.id) : 0
  const remaining = item ? splitLeft(data, item) : 0
  const done = item ? isSettled(data, item) : false

  const payNow = () => {
    if (!item) return
    saveSplit({ id: item.id, settledOn: item.settledOn, ...fields() })
    const e = addExpense({ amount: remaining, date: today, note: `Paid back ${friend.trim()}`, category: 'friends', split: item.id })
    onClose()
    toast(`Paid ${friend.trim()} ${fmt(remaining)}`, { label: 'Undo', run: () => deleteExpense(e.id) })
  }

  const unpay = async () => {
    if (!item) return
    const payments = data.expenses.filter((e) => e.split === item.id)
    if (payments.length && !(await confirm({ title: 'Mark as not paid?', message: `This removes the ${payments.length === 1 ? 'payment' : `${payments.length} payments`} you logged to ${item.friend}.`, confirmLabel: 'Remove Payments', destructive: true }))) return
    payments.forEach((e) => deleteExpense(e.id))
    saveSplit({ id: item.id, ...fields(), settledOn: undefined })
    onClose()
    toast('Marked as not paid', payments.length ? { label: 'Undo', run: () => payments.forEach(restoreExpense) } : undefined)
  }

  return (
    <div className="form">
      <FormBar
        title={item ? 'What You Owe' : 'New'}
        onClose={onClose}
        canSave={ok}
        onSave={() => {
          saveSplit({ id: item?.id, settledOn: item?.settledOn, ...fields() })
          onClose()
        }}
      />
      <AmountField value={amount} onChange={setAmount} currency={data.settings.currency} autoFocus={!item} label="Amount you owe" />
      <p className="form-caption">{item && paid > 0 && !done ? `you owe · ${fmt(paid)} paid, ${fmt(remaining)} left` : 'you owe'}</p>
      <div className="group">
        <TextField label="Friend" value={friend} onChange={setFriend} placeholder="Name" />
        <TextField label="For" value={note} onChange={setNote} placeholder="Dinner, cab, trip" />
      </div>
      {!item && friends.length > 0 && (
        <div className="suggest">
          {friends.map((f) => (
            <button key={f} type="button" onClick={() => setFriend(f)}>
              {f}
            </button>
          ))}
        </div>
      )}

      <Section title="Pay Back">
        <Segmented
          label="When you'll pay"
          value={when}
          onChange={setWhen}
          options={[
            { value: 'this', label: 'This Month' },
            { value: 'next', label: 'Next Month' },
          ]}
        />
      </Section>

      <Section footer={aside ? `Reserved from the ${when === 'this' ? 'current' : 'next'} month’s budget. When you pay, it won’t count as a spend again.` : 'Doesn’t touch your budget or daily limit. When you pay, it counts as a spend that day.'}>
        <Group>
          <div className="row">
            <span className="row-icon">
              <Tile icon="piggy" color="var(--green)" />
            </span>
            <span className="row-body">
              <span className="row-title">Set aside from my budget</span>
            </span>
            <Toggle label="Set aside from my budget" on={aside} onChange={setAside} />
          </div>
        </Group>
      </Section>

      {item && !done && (
        <button type="button" className="btn-primary btn-wide" disabled={!ok || remaining <= 0} onClick={payNow}>
          Paid {fmt(remaining)} Today
        </button>
      )}
      {item && done && (
        <button type="button" className="btn-tinted btn-wide" onClick={unpay}>
          Mark as Not Paid
        </button>
      )}
      {/* A set-aside split with payments was already taken from a budget; deleting it would count the payments twice. */}
      {item && !(item.budget && paid > 0) && (
        <button
          type="button"
          className="btn-danger-row"
          onClick={async () => {
            if (await confirm({ title: `Delete what you owe ${item.friend}?`, message: 'Only if it was added by mistake. Payments you logged stay as spends.', confirmLabel: 'Delete', destructive: true })) {
              deleteSplit(item.id)
              onClose()
            }
          }}
        >
          Delete
        </button>
      )}
    </div>
  )
}

/** Lines GetSpare up with what the bank actually holds. */
function BankSection({ onEdit }: { onEdit: (item?: BankBalance) => void }) {
  const { data, snap, fmt, matchToBank } = useStore()
  const { confirm, toast } = useOverlay()
  const check = bankCheck(data, snap)
  if (!check) {
    return (
      <Section title="Bank Check" footer="Type what your bank shows now. GetSpare works out what that leaves free after bills still to pay and savings, and compares it with its own number.">
        <Group>
          <Row icon={<Tile icon="wallet" color="var(--indigo, var(--blue))" />} title="Check Against Your Bank" tone="tint" onClick={() => onEdit()} />
        </Group>
      </Section>
    )
  }
  const minus = (n: number) => `−${fmt(n)}`
  const names = (list: { item: PlanItem }[]) => list.map((x) => x.item.name).slice(0, 3).join(', ') + (list.length > 3 ? '…' : '')
  const billTotal = check.bills.reduce((a, x) => a + x.amount, 0)
  const saveTotal = check.savings.reduce((a, x) => a + x.amount, 0)
  const off = Math.abs(check.gap) >= 50
  const match = async () => {
    const ok = await confirm({
      title: 'Match your bank?',
      message:
        check.gap > 0
          ? `Adds ${fmt(check.gap)} to this month as “Bank check”, so your daily limit counts the money your bank really has.`
          : `Takes ${fmt(-check.gap)} off this month as “Bank check”, for spending that never got logged.`,
      confirmLabel: 'Match',
    })
    if (!ok) return
    matchToBank()
    toast('Matched to your bank')
  }
  return (
    <Section
      title="Bank Check"
      footer={
        !off
          ? 'GetSpare and your bank agree.'
          : check.gap > 0
            ? `Your bank has ${fmt(check.gap)} more than GetSpare expects. Usually money left from before this month, savings you kept in the account, or money in that wasn’t logged.`
            : `Your bank has ${fmt(-check.gap)} less than GetSpare expects. Usually spends that weren’t logged (cash, card, other apps) or a payment from this account that isn’t in your plan.`
      }
    >
      <Group>
        {check.accounts.map((a) => (
          <Row key={a.account} icon={<Tile icon="wallet" color="var(--blue)" />} title={a.account} subtitle={`On ${fmtDayMonth(a.date)}`} value={fmt(a.amount)} chevron onClick={() => onEdit(a)} />
        ))}
        {billTotal > 0 && <Row title="Bills still to pay" subtitle={names(check.bills)} value={minus(billTotal)} />}
        {saveTotal > 0 && <Row title="Savings not moved out yet" subtitle={names(check.savings)} value={minus(saveTotal)} />}
        {check.owed > 0 && <Row title="Set aside for friends" value={minus(check.owed)} />}
        {check.later > 0 && <Row title={`Spent after ${fmtDayMonth(check.asOf)}`} subtitle="Logged here, not in that balance yet" value={minus(check.later)} />}
        <Row title="Free to spend, by your bank" value={<b className={check.free < 0 ? 'tone-bad' : ''}>{fmt(check.free)}</b>} />
        <Row title="Left this month, by GetSpare" value={<span className={check.app < 0 ? 'tone-bad' : ''}>{fmt(check.app)}</span>} />
        {off && <Row icon={<Icon name="repeat" size={18} />} title="Match My Bank" tone="tint" onClick={match} />}
        <Row icon={<Icon name="plus" size={18} />} title="Add Another Account" tone="tint" onClick={() => onEdit()} />
      </Group>
    </Section>
  )
}

function BankForm({ item, onClose }: { item?: BankBalance; onClose: () => void }) {
  const { data, today, setBank, removeBank } = useStore()
  const { confirm } = useOverlay()
  const taken = latestBalances(data).map((b) => b.account)
  const [account, setAccount] = useState(item?.account ?? (taken.length ? `Account ${taken.length + 1}` : 'Main account'))
  const [amount, setAmount] = useState(item ? String(item.amount) : '')
  const ok = account.trim().length > 0 && amount.trim() !== '' && !Number.isNaN(Number(amount))
  return (
    <div className="form">
      <FormBar
        title={item ? 'Bank Balance' : 'Add Bank Balance'}
        onClose={onClose}
        canSave={ok}
        onSave={() => {
          if (item && item.account !== account.trim()) removeBank(item.account)
          setBank({ account: account.trim(), amount: Number(amount), date: today })
          onClose()
        }}
      />
      <AmountField value={amount} onChange={setAmount} currency={data.settings.currency} autoFocus label="Balance" />
      <p className="form-caption">what the bank app shows right now</p>
      <div className="group">
        <TextField label="Account" value={account} onChange={setAccount} placeholder="Main account" />
      </div>
      {item && (
        <button
          type="button"
          className="btn-danger-row"
          onClick={async () => {
            if (await confirm({ title: `Remove ${item.account}?`, confirmLabel: 'Remove', destructive: true })) {
              removeBank(item.account)
              onClose()
            }
          }}
        >
          Remove Account
        </button>
      )}
    </div>
  )
}
