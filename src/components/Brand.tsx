import { useId } from 'react'

/**
 * The Spare mark: the day's ring, with today as the dot sitting in the gap you've spent.
 * Same geometry as brand/spare-symbol.svg (256 grid, r90, 36 stroke, gap 200°–270°).
 */
export function SpareMark({ size = 64, dot = 'var(--green)', animate = false, className = '' }: { size?: number; dot?: string; animate?: boolean; className?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg className={`spare-mark ${animate ? 'is-animated' : ''} ${className}`} width={size} height={size} viewBox="0 0 256 256" role="img" aria-label="Spare">
      <defs>
        <linearGradient id={`sg${id}`} x1="40" y1="216" x2="216" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--green)" />
          <stop offset="1" stopColor="var(--mint)" />
        </linearGradient>
      </defs>
      <path className="spare-mark-ring" d="M128 38 A90 90 0 1 1 43.4 97.2" fill="none" stroke={`url(#sg${id})`} strokeWidth="36" strokeLinecap="round" pathLength={1} />
      <circle className="spare-mark-dot" cx="76.4" cy="54.3" r="16" fill={dot} />
    </svg>
  )
}

/** Mark + name, for the welcome screen and Settings. */
export function SpareLockup({ size = 40 }: { size?: number }) {
  return (
    <span className="spare-lockup" style={{ fontSize: size }}>
      <SpareMark size={size * 1.05} />
      <span className="spare-word">Spare</span>
    </span>
  )
}
