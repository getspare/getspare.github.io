import { useEffect, useRef, type ReactNode } from 'react'
import { currencySymbol } from '../lib/format'
import { ordinal } from '../lib/dates'

/** Large amount entry with the system number keyboard. */
export function AmountField({ value, onChange, currency, autoFocus, label, size = 'lg' }: { value: string; onChange: (v: string) => void; currency: string; autoFocus?: boolean; label: string; size?: 'lg' | 'md' }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (autoFocus) window.setTimeout(() => ref.current?.focus(), 350)
  }, [autoFocus])
  return (
    <label className={`amount-field amount-${size}`}>
      <span className="amount-sym">{currencySymbol(currency)}</span>
      <input
        ref={ref}
        inputMode="decimal"
        value={value}
        placeholder="0"
        aria-label={label}
        onChange={(e) => {
          const v = e.target.value.replace(/[^0-9.]/g, '')
          if (/^\d{0,8}(\.\d{0,2})?$/.test(v)) onChange(v)
        }}
        style={{ width: `${Math.max(1, value.length || 1) + 0.4}ch` }}
      />
    </label>
  )
}

export function TextField({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={40} />
    </div>
  )
}

export function DayField({ value, onChange, label, optional, hint }: { value: number | undefined; onChange: (v: number | undefined) => void; label: string; optional?: boolean; hint?: ReactNode }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)}>
        {optional && <option value="">None</option>}
        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
          <option key={d} value={d}>
            {ordinal(d)} of the month
          </option>
        ))}
      </select>
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  )
}

/** iOS stepper: − value + */
export function Stepper({ value, onChange, min = 0, max = 120, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Fewer ${label.toLowerCase()}`}>
        −
      </button>
      <span className="stepper-value" aria-live="polite">
        {value}
      </span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`}>
        +
      </button>
    </div>
  )
}

export function StepperField({ label, value, onChange, min, max }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <div className="field">
      <span className="field-label field-label-wide">{label}</span>
      <Stepper label={label} value={value} onChange={onChange} min={min} max={max} />
    </div>
  )
}
