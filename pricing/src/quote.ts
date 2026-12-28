export function money(amount: number, currency = 'USD'): string {
  const digits = amount > 0 && amount < 0.01 ? 4 : currency === 'MMK' ? 0 : 2
  const symbol = currency === 'USD' ? '$' : currency === 'CNY' ? '¥' : currency === 'THB' ? '฿' : currency === 'SGD' ? 'S$' : currency === 'MMK' ? 'K' : ''
  return `${symbol}${Number(amount).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${currency}`
}

/** "1 THB ≈ 0.2165 CNY". `rate` is THB for 1 unit of `currency`. */
export function thbRateText(rate: number, currency: string): string {
  const value = (1 / rate).toLocaleString('en-US', { minimumFractionDigits: 2, maximumSignificantDigits: 4 })
  return `1 THB ≈ ${value} ${currency}`
}
