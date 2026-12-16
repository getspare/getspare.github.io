import { useEffect } from 'react'
import { Icon } from './Icon'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const

export function tap() {
  if ('vibrate' in navigator) navigator.vibrate?.(6)
}

/** Applies one key press to an amount string: at most 2 decimals and 8 whole digits. */
export function pressKey(value: string, key: string): string {
  if (key === 'back') return value.slice(0, -1)
  if (key === '.') return value.includes('.') ? value : (value || '0') + '.'
  const [whole, dec] = value.split('.')
  if (dec !== undefined && dec.length >= 2) return value
  if (dec === undefined && whole.length >= 8) return value
  if (value === '0') return key
  return value + key
}

/** Apple Pay–style number pad. Also takes typing from a hardware keyboard. */
export function Keypad({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  useEffect(() => {
    if (disabled) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return
      if (/^[0-9]$/.test(e.key) || e.key === '.') onChange(pressKey(value, e.key))
      else if (e.key === 'Backspace') onChange(pressKey(value, 'back'))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [value, onChange, disabled])

  return (
    <div className="keypad">
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          className="key"
          aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
          onClick={() => {
            tap()
            onChange(pressKey(value, k))
          }}
        >
          {k === 'back' ? <Icon name="backspace" size={26} /> : k}
        </button>
      ))}
    </div>
  )
}
