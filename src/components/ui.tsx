import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './Icon'
import { usePresence } from './Sheet'
import { category } from '../lib/categories'
import type { CategoryId } from '../lib/types'
import { moneyParts } from '../lib/format'

/* ---------- Numbers ---------- */

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Counts smoothly to a new value, the way Apple's numbers settle. */
export function useTween(value: number, ms = 650): number {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    if (reduceMotion()) {
      from.current = value
      setShown(value)
      return
    }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / ms)
      const eased = 1 - Math.pow(1 - p, 4)
      const v = a + (value - a) * eased
      from.current = v
      setShown(v)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, ms])
  return shown
}

export function Money({ value, currency, animate, className = '' }: { value: number; currency: string; animate?: boolean; className?: string }) {
  const tweened = useTween(value)
  const p = moneyParts(animate ? tweened : value, currency)
  return (
    <span className={`money ${className}`}>
      {p.sign}
      <span className="money-sym">{p.symbol}</span>
      {p.value}
    </span>
  )
}

/* ---------- Layout ---------- */

/** Large title that hands over to a compact glass bar on scroll, like every iOS app. */
export function NavHeader({ title, subtitle, trailing }: { title: string; subtitle?: ReactNode; trailing?: ReactNode }) {
  const sentinel = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting), { rootMargin: '-44px 0px 0px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <>
      <div className={`navbar ${compact ? 'is-compact' : ''}`}>
        <span className="navbar-title">{title}</span>
        <div className="navbar-trailing">{trailing}</div>
      </div>
      <header className="large-title">
        <div>
          {subtitle && <p className="large-sub">{subtitle}</p>}
          <h1>{title}</h1>
        </div>
      </header>
      <div ref={sentinel} className="title-sentinel" />
    </>
  )
}

export function Section({ title, footer, action, children }: { title?: ReactNode; footer?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      {(title || action) && (
        <div className="section-head">
          {title && <h2>{title}</h2>}
          {action}
        </div>
      )}
      {children}
      {footer && <p className="section-foot">{footer}</p>}
    </section>
  )
}

export function Group({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`group ${className}`}>{children}</div>
}

interface RowProps {
  icon?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  value?: ReactNode
  onClick?: () => void
  chevron?: boolean
  tone?: 'default' | 'tint' | 'danger'
  /** Finished items, like a paid-off loan or a settled split */
  done?: boolean
}

export function Row({ icon, title, subtitle, value, onClick, chevron, tone = 'default', done }: RowProps) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className={`row row-${tone}${done ? ' row-done' : ''}`} onClick={onClick} type={onClick ? 'button' : undefined}>
      {icon && <span className="row-icon">{icon}</span>}
      <span className="row-body">
        <span className="row-title">{title}</span>
        {subtitle && <span className="row-sub">{subtitle}</span>}
      </span>
      {value !== undefined && <span className="row-value">{value}</span>}
      {chevron && <Icon name="chevronRight" size={16} className="row-chevron" strokeWidth={2.2} />}
    </Tag>
  )
}

/** Rounded-square symbol tile, like Settings and Wallet. */
export function Tile({ icon, color, size = 32 }: { icon: IconName; color: string; size?: number }) {
  return (
    <span className="tile" style={{ background: color, width: size, height: size, borderRadius: size * 0.28 }}>
      <Icon name={icon} size={size * 0.6} strokeWidth={2} />
    </span>
  )
}

export function CategoryTile({ id, size = 36 }: { id: CategoryId; size?: number }) {
  const c = category(id)
  return <Tile icon={c.icon} color={c.color} size={size} />
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value))
  return (
    <div className="segmented" role="radiogroup" aria-label={label} style={{ ['--n' as string]: options.length, ['--i' as string]: idx }}>
      <span className="segmented-thumb" />
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon name={icon} size={30} />
      </span>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  )
}

/* ---------- Overlays: toasts and confirm action sheets ---------- */

interface ToastMsg {
  id: number
  text: string
  action?: { label: string; run: () => void }
}

interface ConfirmOpts {
  title: string
  message?: string
  confirmLabel: string
  destructive?: boolean
}

interface Overlay {
  toast: (text: string, action?: ToastMsg['action']) => void
  confirm: (o: ConfirmOpts) => Promise<boolean>
}

const OverlayCtx = createContext<Overlay | null>(null)

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastMsg | null>(null)
  const [ask, setAsk] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const timer = useRef(0)

  const showToast = useCallback((text: string, action?: ToastMsg['action']) => {
    window.clearTimeout(timer.current)
    setToast({ id: Date.now(), text, action })
    timer.current = window.setTimeout(() => setToast(null), action ? 5000 : 2600)
  }, [])

  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setAsk({ ...o, resolve })), [])

  const close = (v: boolean) => {
    ask?.resolve(v)
    setAsk(null)
  }

  return (
    <OverlayCtx.Provider value={{ toast: showToast, confirm }}>
      {children}
      <ToastView toast={toast} onDone={() => setToast(null)} />
      <ActionSheet opts={ask} onClose={close} />
    </OverlayCtx.Provider>
  )
}

export function useOverlay(): Overlay {
  const o = useContext(OverlayCtx)
  if (!o) throw new Error('useOverlay outside OverlayProvider')
  return o
}

function ToastView({ toast, onDone }: { toast: ToastMsg | null; onDone: () => void }) {
  const [last, setLast] = useState<ToastMsg | null>(toast)
  if (toast && toast !== last) setLast(toast)
  const { mounted, shown } = usePresence(!!toast, 300)
  if (!mounted || !last) return null
  return createPortal(
    <div className={`toast glass ${shown ? 'is-open' : ''}`} role="status" key={last.id}>
      <span>{last.text}</span>
      {last.action && (
        <button
          type="button"
          onClick={() => {
            last.action?.run()
            onDone()
          }}
        >
          {last.action.label}
        </button>
      )}
    </div>,
    document.body,
  )
}

function ActionSheet({ opts, onClose }: { opts: (ConfirmOpts & { resolve: (v: boolean) => void }) | null; onClose: (v: boolean) => void }) {
  const [last, setLast] = useState(opts)
  if (opts && opts !== last) setLast(opts)
  const { mounted, shown } = usePresence(!!opts, 320)
  if (!mounted || !last) return null
  return createPortal(
    <div className={`action-root ${shown ? 'is-open' : ''}`}>
      <div className="sheet-backdrop" onClick={() => onClose(false)} />
      <div className="action-sheet" role="alertdialog" aria-label={last.title}>
        <div className="action-group">
          <div className="action-head">
            <strong>{last.title}</strong>
            {last.message && <span>{last.message}</span>}
          </div>
          <button type="button" className={last.destructive ? 'is-destructive' : ''} onClick={() => onClose(true)}>
            {last.confirmLabel}
          </button>
        </div>
        <div className="action-group">
          <button type="button" className="is-cancel" onClick={() => onClose(false)} autoFocus>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** iOS switch. */
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`toggle ${on ? 'is-on' : ''}`} onClick={() => onChange(!on)}>
      <span />
    </button>
  )
}
