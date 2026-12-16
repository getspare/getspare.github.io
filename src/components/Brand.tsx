import { useId } from 'react'

const POCKET =
  'M58 90 Q128 112 198 90 a10 10 0 0 1 12 10 v52 a20 20 0 0 1 -8.6 16.4 l-62 43.4 a20 20 0 0 1 -22.8 0 l-62 -43.4 A20 20 0 0 1 46 152 v-52 a10 10 0 0 1 12 -10 z'
const STITCH = 'M66 112 Q128 130 190 112 v38 a10 10 0 0 1 -4.3 8.2 l-52 36.4 a10 10 0 0 1 -11.4 0 l-52 -36.4 A10 10 0 0 1 66 150 z'

/**
 * The GetSpare mark: a gold coin tucked into a pocket, money you have to spare.
 * Same geometry as brand/v2/getspare-symbol.svg. With `animate`, the coin drops into the pocket.
 */
export function BrandMark({ size = 64, animate = false, className = '' }: { size?: number; animate?: boolean; className?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg className={`brand-mark ${animate ? 'is-animated' : ''} ${className}`} width={size} height={size} viewBox="0 0 256 256" role="img" aria-label="GetSpare">
      <defs>
        <linearGradient id={`c${id}`} x1="110" y1="20" x2="190" y2="110" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFD966" />
          <stop offset="1" stopColor="#FF9F0A" />
        </linearGradient>
        <linearGradient id={`p${id}`} x1="46" y1="90" x2="210" y2="215" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8F82FF" />
          <stop offset="1" stopColor="#5A4BEA" />
        </linearGradient>
      </defs>
      <g className="brand-coin">
        <circle cx="150" cy="74" r="46" fill={`url(#c${id})`} />
        <circle cx="150" cy="74" r="32" fill="none" stroke="#FFF3C4" strokeOpacity=".7" strokeWidth="5" />
      </g>
      <path d={POCKET} fill={`url(#p${id})`} />
      <path d={STITCH} fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="4" strokeDasharray="9 8" strokeLinecap="round" />
    </svg>
  )
}

/** "getspare" wordmark: a light "get", a bold "spare". */
export function Wordmark({ size = 44 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      <span className="wordmark-get">get</span>
      <span className="wordmark-spare">spare</span>
    </span>
  )
}
