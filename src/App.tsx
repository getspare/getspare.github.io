import { useCallback, useEffect, useState } from 'react'
import { StoreProvider, useStore, sampleMode, exitSample } from './lib/store'
import { OverlayProvider } from './components/ui'
import { TabBar, type Tab } from './components/TabBar'
import { SpendSheet } from './components/SpendSheet'
import { Today } from './screens/Today'
import { Activity } from './screens/Activity'
import { Insights } from './screens/Insights'
import { Plan } from './screens/Plan'
import { Guide } from './screens/Guide'
import { GuideFeedback } from './components/GuideFeedback'
import { buildState, notifyPrefs, reminderDays, saveState, syncServer } from './lib/notify'
import { Onboarding } from './screens/Onboarding'
import type { Expense } from './lib/types'

function useAppearance() {
  const { data } = useStore()
  const mode = data.settings.appearance
  useEffect(() => {
    const root = document.documentElement
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = mode === 'dark' || (mode === 'system' && mq.matches)
      root.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#f2f2f7')
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [mode])
}

/** Rewrites the reminder text on this phone whenever the numbers change, so a notification is never stale. */
function useReminderText() {
  const { data, snap, fmt } = useStore()
  const on = notifyPrefs(data).enabled
  useEffect(() => {
    if (!on) return
    const t = window.setTimeout(() => saveState(buildState(data, snap, fmt)).catch(() => undefined), 800)
    return () => window.clearTimeout(t)
  }, [on, data, snap, fmt])
}

/** When bills move or an EMI ends, tell the push server the new reminder days (days only, never amounts). */
function useBillDays() {
  const { data } = useStore()
  const prefs = notifyPrefs(data)
  const on = prefs.enabled && prefs.bills
  const key = reminderDays(data).join(',')
  const [synced, setSynced] = useState<string | null>(null)
  useEffect(() => {
    if (!on) return
    // The first run only records what the server already has.
    if (synced === null) {
      setSynced(key)
      return
    }
    if (synced === key) return
    const t = window.setTimeout(() => {
      setSynced(key)
      syncServer(prefs, data).catch(() => undefined)
    }, 1500)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, key])
}

function Shell() {
  const { data } = useStore()
  useAppearance()
  useReminderText()
  useBillDays()
  const [tab, setTab] = useState<Tab>('today')
  const [sheet, setSheet] = useState<{ open: boolean; editing: Expense | null; brand?: string }>({ open: false, editing: null })

  const openAdd = useCallback(() => setSheet({ open: true, editing: null }), [])
  const openBrand = useCallback((brand: string) => setSheet({ open: true, editing: null, brand }), [])
  const openEdit = useCallback((e: Expense) => setSheet({ open: true, editing: e }), [])
  const close = useCallback(() => setSheet((s) => ({ ...s, open: false })), [])
  const [justAdded, setJustAdded] = useState<string | null>(null)
  const onAdded = useCallback((e: Expense) => setJustAdded(e.id), [])
  const clearFeedback = useCallback(() => setJustAdded(null), [])

  const changeTab = (t: Tab) => {
    if (t === tab) window.scrollTo({ top: 0, behavior: 'smooth' })
    else {
      setTab(t)
      window.scrollTo({ top: 0 })
    }
  }

  if (!data.onboarded) return <Onboarding />

  return (
    <>
      <main className="app" key={tab}>
        {tab === 'today' && <Today onEdit={openEdit} onQuickAdd={openBrand} onOpenGuide={() => changeTab('guide')} />}
        {tab === 'guide' && <Guide />}
        {tab === 'activity' && <Activity onEdit={openEdit} />}
        {tab === 'insights' && <Insights />}
        {tab === 'plan' && <Plan />}
      </main>
      {sampleMode && (
        <button type="button" className="sample-pill glass" onClick={exitSample}>
          Sample data <span>Exit</span>
        </button>
      )}
      <TabBar tab={tab} onTab={changeTab} onAdd={openAdd} />
      <SpendSheet open={sheet.open} onClose={close} editing={sheet.editing} brand={sheet.brand} onAdded={onAdded} />
      {!sheet.open && <GuideFeedback expenseId={justAdded} onClose={clearFeedback} />}
    </>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <OverlayProvider>
        <Shell />
      </OverlayProvider>
    </StoreProvider>
  )
}
