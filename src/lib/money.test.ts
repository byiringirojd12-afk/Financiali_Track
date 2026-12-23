import { describe, expect, it } from 'vitest'
import { formatMoney, parseMoney } from './money'

describe('financial integer money helpers', () => {
  it('parses integer RWF values without floating point arithmetic', () => {
    expect(parseMoney('125000')).toBe(125000)
    expect(parseMoney('1,250,000')).toBe(1250000)
  })

  it('rejects fractional and unsafe values', () => {
    expect(parseMoney('12.50')).toBeNull()
    expect(parseMoney('-100')).toBeNull()
    expect(parseMoney('9007199254740992')).toBeNull()
  })

  it('formats RWF without decimal places', () => {
    expect(formatMoney(125000, 'RWF')).toContain('125,000')
  })
})
