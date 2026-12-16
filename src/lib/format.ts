const cache = new Map<string, Intl.NumberFormat>()

function nf(currency: string, decimals: number): Intl.NumberFormat {
  const key = `${currency}:${decimals}`
  let f = cache.get(key)
  if (!f) {
    f = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: decimals,
      minimumFractionDigits: 0,
    })
    cache.set(key, f)
  }
  return f
}

/** ₹1,234 — whole units, sign kept. */
export function money(n: number, currency: string): string {
  const v = Math.round(n)
  return nf(currency, 0).format(Object.is(v, -0) ? 0 : v)
}

/** ₹1,234.50 when there are paise, ₹1,234 otherwise. */
export function moneyExact(n: number, currency: string): string {
  return nf(currency, Number.isInteger(n) ? 0 : 2).format(n)
}

export function currencySymbol(currency: string): string {
  const part = nf(currency, 0).formatToParts(0).find((p) => p.type === 'currency')
  return part?.value ?? currency
}

/** Splits ₹1,234 into symbol and number so the symbol can be styled smaller. */
export function moneyParts(n: number, currency: string): { sign: string; symbol: string; value: string } {
  const v = Math.round(Math.abs(n))
  const value = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, { maximumFractionDigits: 0 }).format(v)
  return { sign: n < -0.5 ? '−' : '', symbol: currencySymbol(currency), value }
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export function plural(n: number, one: string, many = one + 's'): string {
  return `${n} ${n === 1 ? one : many}`
}
