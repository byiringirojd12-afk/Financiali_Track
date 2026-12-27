import { describe, expect, it } from 'vitest'
import { getCalendarPeriodRange, getKigaliDate, getNextMonthlyDueDate, isValidDateOnly } from './dates'

describe('Kigali calendar dates', () => {
  it('uses the Kigali date rather than the UTC date', () => {
    expect(getKigaliDate(new Date('2026-01-01T22:30:00.000Z'))).toBe('2026-01-02')
  })

  it('keeps a due date that falls today in the current month', () => {
    expect(getNextMonthlyDueDate(27, '2026-12-27')).toBe('2026-12-27')
  })

  it('moves past due days into the next month and year', () => {
    expect(getNextMonthlyDueDate(26, '2026-12-27')).toBe('2027-01-26')
  })

  it('clamps a due day to the last calendar day of a short month', () => {
    expect(getNextMonthlyDueDate(31, '2027-02-01')).toBe('2027-02-28')
  })

  it('rejects invalid due days and calendar dates', () => {
    expect(() => getNextMonthlyDueDate(0, '2026-12-01')).toThrow(RangeError)
    expect(() => getNextMonthlyDueDate(10, '2026-02-30')).toThrow(RangeError)
    expect(isValidDateOnly('2026-02-30')).toBe(false)
    expect(isValidDateOnly('2028-02-29')).toBe(true)
  })

  it('calculates calendar month and Monday-to-Sunday week ranges', () => {
    expect(getCalendarPeriodRange('monthly', '2026-02-18')).toEqual({
      start: '2026-02-01',
      end: '2026-02-28',
    })
    expect(getCalendarPeriodRange('weekly', '2026-12-13')).toEqual({
      start: '2026-12-07',
      end: '2026-12-13',
    })
    expect(getCalendarPeriodRange('weekly', '2026-12-14')).toEqual({
      start: '2026-12-14',
      end: '2026-12-20',
    })
  })
})
