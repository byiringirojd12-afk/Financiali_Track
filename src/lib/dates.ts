export function getKigaliDate(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Kigali',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function isValidDateOnly(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12) return false
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return day >= 1 && day <= lastDay
}

export function getCalendarPeriodRange(
  period: 'monthly' | 'weekly',
  date: string,
): { start: string; end: string } {
  if (!isValidDateOnly(date)) {
    throw new RangeError('Date must be a valid YYYY-MM-DD date.')
  }

  const [year, month, day] = date.split('-').map(Number)
  const current = new Date(Date.UTC(year, month - 1, day))
  if (period === 'monthly') {
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
    return {
      start: `${year}-${String(month).padStart(2, '0')}-01`,
      end: `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    }
  }

  const daysSinceMonday = (current.getUTCDay() + 6) % 7
  const start = new Date(current)
  start.setUTCDate(current.getUTCDate() - daysSinceMonday)
  const end = new Date(start)
  end.setUTCDate(start.getUTCDate() + 6)
  const format = (value: Date) =>
    `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`
  return { start: format(start), end: format(end) }
}

export function getNextMonthlyDueDate(dueDay: number, today = getKigaliDate()): string {
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    throw new RangeError('Due day must be an integer between 1 and 31.')
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today)
  if (!match || !isValidDateOnly(today)) {
    throw new RangeError('Today must be a valid YYYY-MM-DD date.')
  }

  let year = Number(match[1])
  let month = Number(match[2])
  const day = Number(match[3])

  if (dueDay < day) {
    month += 1
    if (month > 12) {
      year += 1
      month = 1
    }
  }

  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const dueDate = Math.min(dueDay, lastDay)
  return `${year}-${String(month).padStart(2, '0')}-${String(dueDate).padStart(2, '0')}`
}
