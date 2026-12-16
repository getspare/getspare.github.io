import type { ReactNode } from 'react'
import type { Mood } from '../lib/budget'
import { useTween } from './ui'

const GRADIENTS: Record<Mood, [string, string]> = {
  good: ['var(--green)', 'var(--mint)'],
  tight: ['var(--orange)', 'var(--yellow)'],
  over: ['var(--red)', 'var(--pink)'],
}

/**
 * Fitness-style ring. The coloured arc is what's left of today,
 * so it empties as you spend. Past the limit it turns red and shows how far over.
 */
export function Ring({ fraction, mood, size = 260, stroke = 26, children }: { fraction: number; mood: Mood; size?: number; stroke?: number; children?: ReactNode }) {
  const f = useTween(Math.max(0, Math.min(1, fraction)), 900)
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const [a, b] = GRADIENTS[mood]
  const id = `ring-${mood}`
  // The round cap would draw a dot at 0%, so hide the arc until there's something to show.
  const visible = f > 0.004
  // The Spare "today" dot rides the end of the arc, like the dot in the logo.
  const angle = -Math.PI / 2 + f * 2 * Math.PI
  const ex = size / 2 + r * Math.cos(angle)
  const dotX = mood === 'over' ? size - ex : ex
  const dotY = size / 2 + r * Math.sin(angle)
  const showDot = f > 0.03 && f < 0.995
  return (
    <div className={`ring ring-${mood}`} style={{ width: size, height: size }}>
      <div className="ring-glow" style={{ background: `radial-gradient(circle, color-mix(in srgb, ${a} 30%, transparent) 0%, transparent 65%)` }} />
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={a} />
            <stop offset="100%" stopColor={b} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={a} strokeOpacity={0.16} strokeWidth={stroke} />
        {visible && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={`url(#${id})`}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${c * f} ${c}`}
            // Over budget the arc runs anticlockwise from the top: turn it to start at 12, then mirror it.
            transform={`${mood === 'over' ? `translate(${size} 0) scale(-1 1) ` : ''}rotate(-90 ${size / 2} ${size / 2})`}
            className="ring-arc"
          />
        )}
        {showDot && <circle cx={dotX} cy={dotY} r={stroke * 0.22} className="ring-dot" />}
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  )
}
