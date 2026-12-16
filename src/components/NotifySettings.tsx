import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { buildState, disable, enable, notifyPrefs, permission, preview, saveState, serverTest, support, syncServer, type ServerResult } from '../lib/notify'
import type { NotifyPrefs } from '../lib/types'
import { Group, Section, Tile, Toggle, useOverlay } from './ui'
import type { IconName } from './Icon'

/** Settings → Notifications */
export function NotifySettings() {
  const { data, snap, fmt, updateSettings } = useStore()
  const { toast } = useOverlay()
  const prefs = notifyPrefs(data)
  const [server, setServer] = useState<ServerResult | 'unknown'>('unknown')
  const [busy, setBusy] = useState(false)
  const sup = support()
  const first = useRef(true)

  const set = (patch: Partial<NotifyPrefs>) => updateSettings({ notify: { ...prefs, ...patch } })

  // Tell the server about new times (only times, never amounts).
  useEffect(() => {
    if (first.current) {
      first.current = false
      if (prefs.enabled) syncServer(prefs, data).then(setServer)
      return
    }
    if (!prefs.enabled) return
    const t = window.setTimeout(() => syncServer(prefs, data).then(setServer), 600)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.morning, prefs.morningTime, prefs.evening, prefs.eveningTime, prefs.bills, prefs.weekly, prefs.enabled])

  const turnOn = async () => {
    setBusy(true)
    try {
      const r = await enable({ ...prefs, enabled: true }, data)
      if (r.permission !== 'granted') {
        toast(r.permission === 'denied' ? 'Notifications are blocked. Allow them in your phone or browser settings.' : 'Notifications not allowed')
        return
      }
      set({ enabled: true })
      setServer(r.server)
      await saveState(buildState(data, snap, fmt))
      toast(r.server === 'ok' ? 'Reminders are on' : 'On. Scheduled reminders start once the reminder server is online.')
    } finally {
      setBusy(false)
    }
  }

  const turnOff = async () => {
    set({ enabled: false })
    await disable()
    toast('Reminders off')
  }

  const test = async () => {
    const state = buildState(data, snap, fmt)
    await saveState(state)
    const viaServer = server === 'ok' && (await serverTest('morning'))
    if (!viaServer) await preview('morning', state)
    toast(viaServer ? 'Sent through the reminder server' : 'Sent from this phone')
  }

  if (sup === 'unsupported') {
    return (
      <Section title="Notifications" footer="This browser can’t show notifications. Open GetSpare in Safari or Chrome.">
        <span />
      </Section>
    )
  }

  if (sup === 'install-first') {
    return (
      <Section title="Notifications">
        <div className="card notify-install">
          <Tile icon="upload" color="var(--blue)" size={40} />
          <div>
            <strong>Add GetSpare to your Home Screen</strong>
            <p>iPhone only sends reminders to apps on the Home Screen. In Safari tap Share, then “Add to Home Screen”, and open GetSpare from there.</p>
          </div>
        </div>
      </Section>
    )
  }

  const blocked = permission() === 'denied'
  const rows: { key: keyof NotifyPrefs; icon: IconName; color: string; title: string; sub: string; time?: keyof NotifyPrefs }[] = [
    { key: 'morning', icon: 'sun', color: 'var(--orange)', title: 'Morning number', sub: 'What you can spend today, plus one tip', time: 'morningTime' },
    { key: 'evening', icon: 'moon', color: 'var(--indigo)', title: 'Evening check-in', sub: 'Log the day, see what tomorrow gets', time: 'eveningTime' },
    { key: 'bills', icon: 'card', color: 'var(--red)', title: 'Bills and EMIs', sub: 'The day before each one is due, 10 am' },
    { key: 'weekly', icon: 'chart', color: 'var(--green)', title: 'Weekly recap', sub: 'Sundays at 7 pm' },
  ]

  return (
    <Section
      title="Notifications"
      footer={
        blocked
          ? 'Notifications are blocked for GetSpare. Allow them in your phone or browser settings, then come back.'
          : 'Messages are written on this phone. The reminder server only knows when to nudge you, never your amounts or spending.'
      }
    >
      <Group>
        <div className="row">
          <span className="row-icon">
            <Tile icon="info" color="var(--pink)" />
          </span>
          <span className="row-body">
            <span className="row-title">Reminders</span>
            {prefs.enabled && server === 'offline' && <span className="row-sub">Server offline: test and in-app nudges only</span>}
          </span>
          <Toggle label="Reminders" on={prefs.enabled} onChange={(v) => (v ? turnOn() : turnOff())} />
        </div>
        {prefs.enabled &&
          rows.map((r) => (
            <div key={r.key} className="row">
              <span className="row-icon">
                <Tile icon={r.icon} color={r.color} />
              </span>
              <span className="row-body">
                <span className="row-title">{r.title}</span>
                <span className="row-sub">{r.sub}</span>
              </span>
              {r.time && prefs[r.key] && (
                <input className="time-pick" type="time" value={prefs[r.time] as string} onChange={(e) => e.target.value && set({ [r.time!]: e.target.value } as Partial<NotifyPrefs>)} aria-label={`${r.title} time`} />
              )}
              <Toggle label={r.title} on={!!prefs[r.key]} onChange={(v) => set({ [r.key]: v } as Partial<NotifyPrefs>)} />
            </div>
          ))}
        {prefs.enabled && (
          <button type="button" className="row row-tint" onClick={test} disabled={busy}>
            <span className="row-body">
              <span className="row-title">Send a Test Notification</span>
            </span>
          </button>
        )}
      </Group>
    </Section>
  )
}
