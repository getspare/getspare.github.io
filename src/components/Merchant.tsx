import { useState } from 'react'
import { logoUrl, merchant as findMerchant, type Merchant } from '../lib/merchants'
import { category } from '../lib/categories'
import { fmtTime } from '../lib/dates'
import type { Expense } from '../lib/types'
import { CategoryTile, Row } from './ui'

/**
 * A brand's logo on a white rounded tile, like merchant icons in Apple Wallet.
 * Until it loads, or when offline, a letter tile in the brand's colour stands in.
 */
export function MerchantLogo({ m, size = 36 }: { m: Merchant; size?: number }) {
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading')
  const radius = size * 0.28
  return (
    <span className="mlogo" style={{ width: size, height: size, borderRadius: radius, background: state === 'ok' ? '#fff' : m.color, color: m.ink ?? '#fff' }}>
      {state !== 'ok' && <span className="mlogo-letter" style={{ fontSize: size * 0.46 }}>{m.name.replace(/[^A-Za-z0-9]/g, '').charAt(0).toUpperCase()}</span>}
      {state !== 'failed' && (
        <img
          src={logoUrl(m)}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          style={{ opacity: state === 'ok' ? 1 : 0 }}
          onLoad={(e) => setState(e.currentTarget.naturalWidth > 16 ? 'ok' : 'failed')}
          onError={() => setState('failed')}
        />
      )}
    </span>
  )
}

export function expenseTitle(e: Expense): string {
  return findMerchant(e.merchant)?.name ?? (e.note || category(e.category).label)
}

/** One spend in a list: brand logo when there is one, category tile otherwise. */
export function ExpenseRow({ e, onClick, fmt }: { e: Expense; onClick: () => void; fmt: (n: number) => string }) {
  const mm = findMerchant(e.merchant)
  const c = category(e.category).label
  const sub = mm && e.note ? `${e.note} · ${fmtTime(e.createdAt)}` : `${c} · ${fmtTime(e.createdAt)}`
  return <Row icon={mm ? <MerchantLogo m={mm} /> : <CategoryTile id={e.category} />} title={expenseTitle(e)} subtitle={sub} value={fmt(e.amount)} onClick={onClick} />
}
