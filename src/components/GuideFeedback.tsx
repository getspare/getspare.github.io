import { useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../lib/store'
import { feedbackFor } from '../lib/guide'
import { TONE } from '../screens/Guide'
import { Icon } from './Icon'
import { MerchantLogo } from './Merchant'
import { Tile } from './ui'
import { usePresence } from './Sheet'

/** The guide's reaction to a spend you just logged. It floats above the tab bar and leaves on its own. */
export function GuideFeedback({ expenseId, onClose }: { expenseId: string | null; onClose: () => void }) {
  const { data, snap, fmt } = useStore()
  const e = expenseId ? data.expenses.find((x) => x.id === expenseId) : undefined
  const fb = useMemo(() => (e ? feedbackFor(e, data, snap, fmt) : null), [e, data, snap, fmt])
  const { mounted, shown } = usePresence(!!fb, 400)

  useEffect(() => {
    if (!expenseId) return
    const t = window.setTimeout(onClose, 9000)
    return () => window.clearTimeout(t)
  }, [expenseId, onClose])

  if (!mounted || !fb) return null
  const t = TONE[fb.tone]
  return createPortal(
    <div className={`feedback glass ${shown ? 'is-open' : ''}`} role="status" style={{ ['--tone' as string]: t.color }}>
      <div className="feedback-icon">{fb.merchant ? <MerchantLogo m={fb.merchant} size={34} /> : <Tile icon={t.icon} color={t.color} size={34} />}</div>
      <div className="feedback-body">
        <span className="feedback-eyebrow">
          <Icon name="sparkles" size={12} strokeWidth={2.2} /> {fb.title}
        </span>
        {fb.lines.map((l) => (
          <p key={l}>{l}</p>
        ))}
      </div>
      <button type="button" className="feedback-close" onClick={onClose} aria-label="Dismiss">
        <Icon name="xmark" size={14} />
      </button>
    </div>,
    document.body,
  )
}
