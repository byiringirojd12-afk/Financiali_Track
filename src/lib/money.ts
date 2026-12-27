export type Money = number

export function formatMoney(amount: Money, currency = 'RWF'): string {
  return new Intl.NumberFormat('en-RW', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

export function parseMoney(value: string): Money | null {
  const normalized = value.trim()
  if (!/^(?:\d+|\d{1,3}([,_ ])\d{3}(?:\1\d{3})*)$/.test(normalized)) return null
  const digits = normalized.replace(/[,_ ]/g, '')
  const parsed = Number(digits)
  return Number.isSafeInteger(parsed) ? parsed : null
}
