import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AppData, Challenge, Expense, OneOff, PlanItem, Routine, Settings, Split } from './types'
import { todayISO } from './dates'
import { absorbHistory, changePayday, closeAll, freezeCloses, pendingCloses, releaseHistory, snapshot, type Snapshot } from './budget'
import { money, uid } from './format'

import { sampleData } from './sample'

/** Your real data. The key is from the app's first name; keep it so nothing is lost. */
const REAL_KEY = 'daily.v1'
/** Sample data lives in its own slot, so trying it never touches your real data. */
const SAMPLE_KEY = 'spare.sample'
const SAMPLE_FLAG = 'spare.sample.on'

if (new URLSearchParams(location.search).has('sample')) sessionStorage.setItem(SAMPLE_FLAG, '1')
export const sampleMode = sessionStorage.getItem(SAMPLE_FLAG) === '1'
const KEY = sampleMode ? SAMPLE_KEY : REAL_KEY

export function enterSample() {
  localStorage.removeItem(SAMPLE_KEY)
  sessionStorage.setItem(SAMPLE_FLAG, '1')
  location.replace(location.pathname)
}

export function exitSample() {
  localStorage.removeItem(SAMPLE_KEY)
  sessionStorage.removeItem(SAMPLE_FLAG)
  location.replace(location.pathname)
}

export function emptyData(): AppData {
  return {
    version: 1,
    onboarded: false,
    startedOn: todayISO(),
    settings: { name: '', salary: 0, payday: 1, currency: 'INR', rollover: 'ask', appearance: 'system' },
    plan: [],
    expenses: [],
    oneOffs: [],
    splits: [],
    closes: [],
  }
}

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return sampleMode ? sampleData(todayISO()) : emptyData()
    const parsed = JSON.parse(raw) as AppData
    const base = emptyData()
    // Statements imported before this fix: let their history count everywhere.
    return freezeCloses(absorbHistory({ ...base, ...parsed, splits: parsed.splits ?? [], settings: { ...base.settings, ...parsed.settings } }, todayISO()))
  } catch {
    return emptyData()
  }
}

export function isAppData(x: unknown): x is AppData {
  const d = x as AppData
  return !!d && d.version === 1 && typeof d.settings === 'object' && Array.isArray(d.expenses) && Array.isArray(d.plan)
}

/** Keeps "today" correct when the app stays open past midnight or comes back from the background. */
function useToday(): string {
  const [today, setToday] = useState(todayISO)
  useEffect(() => {
    const tick = () => setToday((t) => (t === todayISO() ? t : todayISO()))
    const id = window.setInterval(tick, 30_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return today
}

interface Store {
  data: AppData
  today: string
  snap: Snapshot
  fmt: (n: number) => string
  needsRolloverChoice: boolean
  addExpense: (e: Omit<Expense, 'id' | 'createdAt'>) => Expense
  updateExpense: (e: Expense) => void
  deleteExpense: (id: string) => void
  restoreExpense: (e: Expense) => void
  importExpenses: (list: Omit<Expense, 'id'>[]) => number
  setRoutines: (list: Routine[]) => void
  removeImported: () => number
  savePlanItem: (p: Omit<PlanItem, 'id'> & { id?: string }) => void
  deletePlanItem: (id: string) => void
  saveOneOff: (o: Omit<OneOff, 'id'> & { id?: string }) => void
  deleteOneOff: (id: string) => void
  startChallenge: (c: Omit<Challenge, 'id'>) => void
  endChallenge: (id: string) => void
  saveSplit: (x: Omit<Split, 'id'> & { id?: string }) => void
  deleteSplit: (id: string) => void
  updateSettings: (s: Partial<Settings>) => void
  finishOnboarding: (settings: Partial<Settings>, plan: Omit<PlanItem, 'id'>[], splits: Omit<Split, 'id'>[]) => void
  resolveRollover: (choice: 'savings' | 'carry') => void
  replaceAll: (d: AppData) => void
  reset: () => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(load)
  const today = useToday()

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data))
  }, [data])

  // Close finished months on their own when the user chose a standing rule.
  useEffect(() => {
    if (!data.onboarded || data.settings.rollover === 'ask') return
    if (pendingCloses(data, today).length) setData((d) => closeAll(d, today))
  }, [data, today])

  const needsRolloverChoice = data.onboarded && data.settings.rollover === 'ask' && pendingCloses(data, today).length > 0
  const snap = useMemo(() => snapshot(data, today), [data, today])
  const currency = data.settings.currency
  const fmt = useCallback((n: number) => money(n, currency), [currency])

  const addExpense = useCallback((e: Omit<Expense, 'id' | 'createdAt'>) => {
    const full: Expense = { ...e, id: uid(), createdAt: Date.now() }
    setData((d) => ({ ...d, expenses: [...d.expenses, full] }))
    return full
  }, [])

  const value: Store = {
    data,
    today,
    snap,
    fmt,
    needsRolloverChoice,
    addExpense,
    updateExpense: (e) => setData((d) => ({ ...d, expenses: d.expenses.map((x) => (x.id === e.id ? e : x)) })),
    deleteExpense: (id) => setData((d) => ({ ...d, expenses: d.expenses.filter((x) => x.id !== id) })),
    restoreExpense: (e) => setData((d) => ({ ...d, expenses: [...d.expenses, e] })),
    importExpenses: (list) => {
      setData((d) => absorbHistory({ ...d, expenses: [...d.expenses, ...list.map((e) => ({ ...e, id: uid(), source: 'import' as const }))] }, today))
      return list.length
    },
    setRoutines: (list) => setData((d) => ({ ...d, routines: list })),
    removeImported: () => {
      const n = data.expenses.filter((e) => e.source === 'import').length
      setData((d) => releaseHistory({ ...d, expenses: d.expenses.filter((e) => e.source !== 'import') }, today))
      return n
    },
    savePlanItem: (p) =>
      setData((d) => {
        if (p.id) return { ...d, plan: d.plan.map((x) => (x.id === p.id ? ({ ...x, ...p } as PlanItem) : x)) }
        return { ...d, plan: [...d.plan, { ...p, id: uid() }] }
      }),
    deletePlanItem: (id) => setData((d) => ({ ...d, plan: d.plan.filter((x) => x.id !== id) })),
    saveOneOff: (o) =>
      setData((d) => {
        if (o.id) return { ...d, oneOffs: d.oneOffs.map((x) => (x.id === o.id ? ({ ...x, ...o } as OneOff) : x)) }
        return { ...d, oneOffs: [...d.oneOffs, { ...o, id: uid() }] }
      }),
    deleteOneOff: (id) => setData((d) => ({ ...d, oneOffs: d.oneOffs.filter((x) => x.id !== id) })),
    saveSplit: (x) =>
      setData((d) => {
        if (x.id) return { ...d, splits: d.splits.map((y) => (y.id === x.id ? ({ ...y, ...x } as Split) : y)) }
        return { ...d, splits: [...d.splits, { ...x, id: uid() }] }
      }),
    startChallenge: (c) => setData((d) => ({ ...d, challenges: [...(d.challenges ?? []), { ...c, id: uid() }] })),
    endChallenge: (id) => setData((d) => ({ ...d, challenges: (d.challenges ?? []).filter((x) => x.id !== id) })),
    deleteSplit: (id) => setData((d) => ({ ...d, splits: d.splits.filter((x) => x.id !== id) })),
    updateSettings: (s) =>
      setData((d) => {
        const moved = s.payday != null && s.payday !== d.settings.payday ? changePayday(d, s.payday, today) : d
        return { ...moved, settings: { ...moved.settings, ...s } }
      }),
    finishOnboarding: (settings, plan, splits) =>
      setData((d) => ({
        ...d,
        onboarded: true,
        startedOn: today,
        settings: { ...d.settings, ...settings },
        plan: plan.map((p) => ({ ...p, id: uid() })),
        splits: splits.map((x) => ({ ...x, id: uid() })),
      })),
    resolveRollover: (choice) => setData((d) => closeAll(d, today, choice)),
    replaceAll: (d) => setData({ ...d, splits: d.splits ?? [] }),
    reset: () => setData(emptyData()),
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside StoreProvider')
  return s
}
