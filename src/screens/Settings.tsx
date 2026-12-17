import { useRef } from 'react'
import { useStore, isAppData, sampleMode, enterSample, exitSample } from '../lib/store'
import { category } from '../lib/categories'
import { merchant } from '../lib/merchants'
import { todayISO } from '../lib/dates'
import { Group, Row, Section, Segmented, Tile, useOverlay } from '../components/ui'
import { BrandMark } from '../components/Brand'
import { NotifySettings } from '../components/NotifySettings'
import { ImportFlow } from '../components/ImportFlow'
import { Routines } from '../components/Routines'
import { useState } from 'react'
import type { Appearance, RolloverPref } from '../lib/types'

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY']

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const csvCell = (v: string | number) => {
  const s = String(v)
  // Leading = + - @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function Settings({ onClose }: { onClose: () => void }) {
  const { data, updateSettings, replaceAll, reset, removeImported: removeImported2 } = useStore()
  const { confirm, toast } = useOverlay()
  const file = useRef<HTMLInputElement>(null)
  const s = data.settings
  const [importing, setImporting] = useState(false)
  const [routines, setRoutinesOpen] = useState(false)
  const imported = data.expenses.filter((e) => e.source === 'import').length

  const exportCsv = () => {
    const rows = [['Date', 'Amount', 'Category', 'Brand', 'Note']]
    for (const e of [...data.expenses].sort((a, b) => (a.date < b.date ? -1 : 1))) rows.push([e.date, String(e.amount), category(e.category).label, merchant(e.merchant)?.name ?? '', e.note])
    download(`spare-spends-${todayISO()}.csv`, rows.map((r) => r.map(csvCell).join(',')).join('\n'), 'text/csv')
    toast('Spends exported')
  }

  const backup = () => {
    download(`spare-backup-${todayISO()}.json`, JSON.stringify(data, null, 2), 'application/json')
    toast('Backup saved')
  }

  const restore = async (f: File) => {
    try {
      const parsed: unknown = JSON.parse(await f.text())
      if (!isAppData(parsed)) throw new Error('bad file')
      if (!(await confirm({ title: 'Replace everything?', message: 'Your current data will be replaced with this backup.', confirmLabel: 'Restore Backup', destructive: true }))) return
      replaceAll(parsed)
      toast('Backup restored')
      onClose()
    } catch {
      toast("That file isn't a GetSpare backup")
    }
  }

  const erase = async () => {
    const ok = await confirm({ title: 'Erase all data?', message: 'Every spend, plan and setting on this device is deleted. This cannot be undone.', confirmLabel: 'Erase Everything', destructive: true })
    if (ok) {
      reset()
      onClose()
    }
  }

  if (importing) return <ImportFlow onBack={() => setImporting(false)} onDone={onClose} />
  if (routines) return <Routines onBack={() => setRoutinesOpen(false)} />

  const removeImported = async () => {
    if (!(await confirm({ title: `Remove ${imported} imported spends?`, message: 'Everything you added from statements is removed. Spends you logged yourself stay.', confirmLabel: 'Remove Imported', destructive: true }))) return
    const n = removeImported2()
    toast(`Removed ${n} imported spends`)
  }

  return (
    <div className="form settings">
      <div className="sheet-bar">
        <span className="icon-btn-spacer" />
        <strong>Settings</strong>
        <button type="button" className="btn-text is-bold" onClick={onClose}>
          Done
        </button>
      </div>

      <Section title="Appearance">
        <Segmented<Appearance>
          label="Appearance"
          value={s.appearance}
          onChange={(appearance) => updateSettings({ appearance })}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </Section>

      <NotifySettings />

      <Section title="Leftover Money" footer="What happens on payday to money you didn't spend, or to an overspend.">
        <Segmented<RolloverPref>
          label="Leftover money"
          value={s.rollover}
          onChange={(rollover) => updateSettings({ rollover })}
          options={[
            { value: 'ask', label: 'Ask Me' },
            { value: 'savings', label: 'Savings' },
            { value: 'carry', label: 'Carry Over' },
          ]}
        />
      </Section>

      <Section title="Currency">
        <Group>
          <div className="row">
            <span className="row-icon">
              <Tile icon="wallet" color="var(--mint)" />
            </span>
            <span className="row-body">
              <span className="row-title">Currency</span>
            </span>
            <select className="row-select" value={s.currency} onChange={(e) => updateSettings({ currency: e.target.value })} aria-label="Currency">
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
        </Group>
      </Section>

      <Section title="Your Data" footer="Everything stays on this device. Nothing is uploaded.">
        <Group>
          <Row icon={<Tile icon="download" color="var(--green)" />} title="Import Bank or UPI Statement" subtitle="Google Pay PDF, bank PDF, CSV or Excel" onClick={() => setImporting(true)} chevron />
          <Row icon={<Tile icon="repeat" color="var(--indigo)" />} title="Routines" subtitle="How imports label office rides, lunch and more" onClick={() => setRoutinesOpen(true)} chevron />
          {imported > 0 && <Row icon={<Tile icon="trash" color="var(--red)" />} title={`Remove Imported Spends (${imported})`} onClick={removeImported} chevron />}
          <Row icon={<Tile icon="download" color="var(--blue)" />} title="Export Spends as CSV" onClick={exportCsv} chevron />
          <Row icon={<Tile icon="upload" color="var(--indigo)" />} title="Back Up" subtitle="Save a file you can restore later" onClick={backup} chevron />
          <Row icon={<Tile icon="repeat" color="var(--gray)" />} title="Restore from Backup" onClick={() => file.current?.click()} chevron />
        </Group>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => {
            const f = e.target.files?.[0]
            // Cleared so the same file can be picked again after a failed try.
            e.target.value = ''
            if (f) restore(f)
          }}
        />
      </Section>

      <Section footer={sampleMode ? "You're looking at sample data. Your own data is untouched and comes back when you leave." : 'Fill the app with six weeks of made-up spending to see how everything looks. Your own data stays safe.'}>
        <Group>
          <Row icon={<Tile icon="sparkles" color="var(--purple)" />} title={sampleMode ? 'Leave Sample Data' : 'Try Sample Data'} onClick={sampleMode ? exitSample : enterSample} chevron />
        </Group>
      </Section>

      <Section>
        <Group>
          <Row title="Erase All Data" tone="danger" onClick={erase} />
        </Group>
      </Section>

      <div className="about">
        <BrandMark size={52} />
        <strong>GetSpare</strong>
        <span>Version 1.0 · See what you can spare today.</span>
      </div>
    </div>
  )
}
