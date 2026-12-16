import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Keeps a closing element mounted long enough to play its exit animation. */
export function usePresence(open: boolean, ms = 380) {
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (open) {
      setMounted(true)
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
      return () => cancelAnimationFrame(id)
    }
    setShown(false)
    const t = window.setTimeout(() => setMounted(false), ms)
    return () => window.clearTimeout(t)
  }, [open, ms])
  return { mounted, shown }
}

let openCount = 0

interface SheetProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  label: string
  /** Fill most of the screen, like an iOS large-detent sheet */
  tall?: boolean
}

/** iOS bottom sheet: grabber, swipe down to dismiss, tap outside or Escape to close. */
export function Sheet({ open, onClose, children, label, tall }: SheetProps) {
  const { mounted, shown } = usePresence(open)
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; dy: number } | null>(null)

  useEffect(() => {
    if (!open) return
    openCount++
    document.documentElement.classList.add('sheet-open')
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (--openCount === 0) document.documentElement.classList.remove('sheet-open')
    }
  }, [open, onClose])

  if (!mounted) return null

  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { y: e.clientY, dy: 0 }
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || !panel.current) return
    drag.current.dy = Math.max(0, e.clientY - drag.current.y)
    panel.current.style.transition = 'none'
    panel.current.style.transform = `translateY(${drag.current.dy}px)`
  }
  const onPointerUp = () => {
    if (!drag.current || !panel.current) return
    const { dy } = drag.current
    drag.current = null
    panel.current.style.transition = ''
    panel.current.style.transform = ''
    if (dy > 110) onClose()
  }

  return createPortal(
    <div className={`sheet-root ${shown ? 'is-open' : ''}`}>
      <div className="sheet-backdrop" onClick={onClose} />
      <div ref={panel} className={`sheet ${tall ? 'sheet-tall' : ''}`} role="dialog" aria-modal="true" aria-label={label}>
        <div className="sheet-grab" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <span />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
