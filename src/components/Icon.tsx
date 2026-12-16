/**
 * SF Symbols–style line icons drawn for GetSpare (Apple's symbols are licensed for Apple platforms only).
 * 24×24 grid, 1.75 stroke, round caps and joins.
 */
const paths = {
  today: <><circle cx="12" cy="12" r="8.25" /><path d="M12 3.75a8.25 8.25 0 0 1 7.6 11.45" strokeWidth="3" /></>,
  list: <><path d="M9 6.5h11M9 12h11M9 17.5h11" /><circle cx="4.75" cy="6.5" r="1.1" fill="currentColor" stroke="none" /><circle cx="4.75" cy="12" r="1.1" fill="currentColor" stroke="none" /><circle cx="4.75" cy="17.5" r="1.1" fill="currentColor" stroke="none" /></>,
  chart: <><path d="M5 20V12M10 20V5M15 20v-9M20 20v-5" strokeWidth="2.6" /></>,
  plan: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2.25" /><circle cx="9" cy="17" r="2.25" /></>,
  plus: <path d="M12 5v14M5 12h14" strokeWidth="2.4" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2.75v2.5M12 18.75v2.5M21.25 12h-2.5M5.25 12h-2.5M18.54 5.46l-1.77 1.77M7.23 16.77l-1.77 1.77M18.54 18.54l-1.77-1.77M7.23 7.23 5.46 5.46" /><circle cx="12" cy="12" r="6.25" /></>,
  fork: <><path d="M7 3v7a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V3M9 12v9M9 3v5" /><path d="M17 21V3c-2 1-3 3.5-3 7v3h3" /></>,
  cart: <><path d="M3 4h2.2l2.3 11h10.2l2-8H6.4" /><circle cx="9" cy="19.5" r="1.4" /><circle cx="16.5" cy="19.5" r="1.4" /></>,
  car: <><path d="M5 16.5V12l1.8-4.6A2 2 0 0 1 8.7 6h6.6a2 2 0 0 1 1.9 1.4L19 12v4.5" /><path d="M3.5 12h17v4.5h-17zM6.5 16.5V19M17.5 16.5V19" /><circle cx="7.5" cy="14.25" r=".6" fill="currentColor" /><circle cx="16.5" cy="14.25" r=".6" fill="currentColor" /></>,
  bag: <><path d="M5 8h14l-1 12.25H6z" /><path d="M9 10V6.5a3 3 0 0 1 6 0V10" /></>,
  sparkles: <><path d="M10 3.5 11.6 8a2 2 0 0 0 1.2 1.2L17.5 11l-4.7 1.7a2 2 0 0 0-1.2 1.2L10 18.5l-1.6-4.6a2 2 0 0 0-1.2-1.2L2.5 11l4.7-1.8A2 2 0 0 0 8.4 8z" /><path d="M18 3v4M16 5h4M18.5 16.5v3M17 18h3" /></>,
  bolt: <path d="M13 2.75 5 13.25h6l-1 8 8-10.5h-6z" />,
  heart: <path d="M12 20s-7.75-4.5-7.75-10.25A4.25 4.25 0 0 1 12 7.2a4.25 4.25 0 0 1 7.75 2.55C19.75 15.5 12 20 12 20z" />,
  gift: <><path d="M4 9.5h16v3H4zM5.5 12.5V20h13v-7.5M12 9.5V20" /><path d="M12 9.5C10.5 5 6.5 5.5 7.5 8c.5 1.2 2.5 1.5 4.5 1.5zM12 9.5c1.5-4.5 5.5-4 4.5-1.5-.5 1.2-2.5 1.5-4.5 1.5z" /></>,
  plane: <path d="M21 4.5 3.5 11l6.25 2.25L12 20l2.5-5.5M21 4.5 9.75 13.25M21 4.5l-6.5 10" />,
  dots: <><circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none" /></>,
  chevronRight: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />,
  chevronLeft: <path d="M14.5 5.5 8 12l6.5 6.5" />,
  chevronDown: <path d="m5.5 9.5 6.5 6.5 6.5-6.5" />,
  xmark: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" strokeWidth="2.2" />,
  backspace: <><path d="M8.5 5.5H20v13H8.5L3 12z" /><path d="m11.5 9.5 5 5M16.5 9.5l-5 5" /></>,
  trash: <><path d="M4.5 6.5h15M9.5 6.5V4.25h5V6.5M6.5 6.5l.9 13.25h9.2l.9-13.25" /><path d="M10 10v6.5M14 10v6.5" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6.25" /><path d="m15.25 15.25 5 5" /></>,
  calendar: <><rect x="3.75" y="5" width="16.5" height="15" rx="3" /><path d="M3.75 9.75h16.5M8 3v4M16 3v4" /></>,
  trend: <><path d="m3.5 17 6-6 4 4L20.5 8" /><path d="M15 8h5.5v5.5" /></>,
  flame: <path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.8 3.2-5.9 3.9-9.8 2.6 1.4 4.1 3.6 4.3 6.2.9-.6 1.5-1.6 1.7-2.8 1.9 1.6 3.1 3.9 3.1 6.4C18.5 18.4 15.9 21 12 21z" />,
  tag: <><path d="M3.75 12.5V4.75a1 1 0 0 1 1-1h7.75l8 8a1.5 1.5 0 0 1 0 2.1l-5.65 5.65a1.5 1.5 0 0 1-2.1 0z" /><circle cx="8.25" cy="8.25" r="1.3" /></>,
  arrow: <><path d="m6 6 12 12M18 9v9H9" /></>,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  arrowDown: <path d="M12 5v14M6 13l6 6 6-6" />,
  star: <path d="m12 3.5 2.6 5.3 5.9.9-4.25 4.1 1 5.85L12 16.9l-5.25 2.75 1-5.85L3.5 9.7l5.9-.9z" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" strokeWidth="2.2" />,
  wallet: <><rect x="3.5" y="6" width="17" height="13" rx="3" /><path d="M3.5 10h17M16 14.5h1.5" /><path d="M6 6l9.5-2.5 1 2.5" /></>,
  house: <><path d="M4 10.5 12 4l8 6.5V20H4z" /><path d="M10 20v-5.5h4V20" /></>,
  piggy: <><path d="M19.5 11.5c0-3.6-3.4-6-7.5-6-4.6 0-8 2.9-8 6.6 0 1.9.9 3.6 2.4 4.8V20h3v-1.8a10 10 0 0 0 4.2 0V20h3v-2.6a6 6 0 0 0 1.8-2.4h1.6v-3.5z" /><circle cx="15.75" cy="10.5" r=".7" fill="currentColor" /><path d="M10 7.5h3.5" /></>,
  card: <><rect x="3" y="5.5" width="18" height="13" rx="2.75" /><path d="M3 10h18M6.5 14.75h4" /></>,
  download: <><path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14" /></>,
  upload: <><path d="M12 15.5v-11M7 9.5l5-5 5 5M5 19.5h14" /></>,
  moon: <path d="M19.5 14.5A7.75 7.75 0 0 1 9.5 4.5a7.75 7.75 0 1 0 10 10z" />,
  person: <><circle cx="12" cy="8.25" r="3.75" /><path d="M4.75 20a7.25 7.25 0 0 1 14.5 0" /></>,
  repeat: <><path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19M16 3l3 3-3 3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5M8 21l-3-3 3-3" /></>,
  send: <><path d="M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  info: <><circle cx="12" cy="12" r="8.25" /><path d="M12 11v5.5M12 7.75v.01" strokeWidth="2.2" /></>,
} as const

export type IconName = keyof typeof paths

export function Icon({ name, size = 22, className, strokeWidth = 1.75 }: { name: IconName; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}
