/**
 * The GetSpare mark: the S of Spare from two half-circles, white on graphite like an Apple app icon.
 * Same geometry as brand/v3/getspare-symbol.svg. With `animate`, the two halves slide together.
 */
export function BrandMark({ size = 64, animate = false, className = '' }: { size?: number; animate?: boolean; className?: string }) {
  return (
    <span className={`brand-mark ${animate ? 'is-animated' : ''} ${className}`} style={{ width: size, height: size, borderRadius: size * 0.225 }} role="img" aria-label="GetSpare">
      <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 256 256" aria-hidden="true">
        <path className="brand-top" d="M128 32a62 62 0 0 0 0 124z" fill="#fff" />
        <path className="brand-bottom" d="M128 100a62 62 0 0 1 0 124z" fill="#fff" />
      </svg>
    </span>
  )
}

/** Plain "GetSpare" wordmark. */
export function Wordmark({ size = 44 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      GetSpare
    </span>
  )
}
