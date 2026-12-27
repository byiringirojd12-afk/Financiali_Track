import { describe, expect, it } from 'vitest'
import {
  applyFinanceOperation,
  calculateBudgetRemaining,
  calculateBudgetSpent,
  calculateNetWorth,
  reverseFinanceOperation,
} from './finance'

describe('FINTRACK financial scenario', () => {
  it('handles income, expense, and internal transfer without double counting', () => {
    let balances: { [accountId: string]: number } = { source: 0, destination: 0 }
    balances = applyFinanceOperation(balances, { type: 'income', accountId: 'source', amount: 100000 })
    balances = applyFinanceOperation(balances, { type: 'expense', accountId: 'source', amount: 20000 })
    expect(balances.source).toBe(80000)

    balances = applyFinanceOperation(balances, {
      type: 'transfer',
      fromAccountId: 'source',
      toAccountId: 'destination',
      amount: 10000,
    })
    expect(balances.source).toBe(70000)
    expect(balances.destination).toBe(10000)
    expect(balances.source + balances.destination).toBe(80000)
  })

  it('reverse editing and deleting updates balances exactly', () => {
    let balances = applyFinanceOperation({ source: 0 }, {
      type: 'income',
      accountId: 'source',
      amount: 100000,
    })
    balances = applyFinanceOperation(balances, {
      type: 'expense',
      accountId: 'source',
      amount: 20000,
    })

    const originalExpense = { type: 'expense' as const, accountId: 'source', amount: 20000 }
    balances = reverseFinanceOperation(balances, originalExpense)
    expect(balances.source).toBe(100000)

    balances = applyFinanceOperation(balances, {
      type: 'expense',
      accountId: 'source',
      amount: 25000,
    })
    expect(balances.source).toBe(75000)

    balances = reverseFinanceOperation(balances, {
      type: 'expense',
      accountId: 'source',
      amount: 25000,
    })
    expect(balances.source).toBe(100000)
  })

  it('rejects invalid and unsafe amounts', () => {
    expect(() => applyFinanceOperation({ source: 0 }, {
      type: 'income',
      accountId: 'source',
      amount: 12.5,
    })).toThrow()
  })

  it('includes savings goal balances in net worth without treating contributions as expenses', () => {
    const balances = applyFinanceOperation({ source: 0 }, {
      type: 'income',
      accountId: 'source',
      amount: 100000,
    })
    const afterContribution = applyFinanceOperation(balances, {
      type: 'savings',
      accountId: 'source',
      amount: 20000,
    })

    expect(afterContribution.source).toBe(80000)
    expect(calculateNetWorth([afterContribution.source], [20000])).toBe(100000)
  })

  it('reverses a savings withdrawal for an edit or delete', () => {
    let balances = applyFinanceOperation({ source: 0 }, {
      type: 'income',
      accountId: 'source',
      amount: 100000,
    })
    balances = applyFinanceOperation(balances, {
      type: 'savings',
      accountId: 'source',
      amount: 20000,
    })
    balances = applyFinanceOperation(balances, {
      type: 'savings_withdrawal',
      accountId: 'source',
      amount: 5000,
    })

    expect(balances.source).toBe(85000)
    expect(calculateNetWorth([balances.source], [15000])).toBe(100000)

    const reversed = reverseFinanceOperation(balances, {
      type: 'savings_withdrawal',
      accountId: 'source',
      amount: 5000,
    })
    expect(reversed.source).toBe(80000)
    expect(calculateNetWorth([reversed.source], [20000])).toBe(100000)
  })

  it('calculates monthly budget spending from matching expenses only', () => {
    const transactions = [
      { type: 'expense' as const, category_id: 'food', transaction_date: '2026-12-02', amount: 12000 },
      { type: 'expense' as const, category_id: 'food', transaction_date: '2026-11-30', amount: 5000 },
      { type: 'income' as const, category_id: 'food', transaction_date: '2026-12-03', amount: 40000 },
      { type: 'expense' as const, category_id: 'transport', transaction_date: '2026-12-04', amount: 3000 },
    ]

    const spent = calculateBudgetSpent(transactions, 'food', 'monthly', '2026-12-12')
    expect(spent).toBe(12000)
    expect(calculateBudgetRemaining(10000, spent)).toBe(0)
  })

  it('calculates weekly spending within Monday-to-Sunday date boundaries', () => {
    const transactions = [
      { type: 'expense' as const, category_id: 'food', transaction_date: '2026-12-07', amount: 1000 },
      { type: 'expense' as const, category_id: 'food', transaction_date: '2026-12-13', amount: 2000 },
      { type: 'expense' as const, category_id: 'food', transaction_date: '2026-12-14', amount: 4000 },
      { type: 'income' as const, category_id: 'food', transaction_date: '2026-12-09', amount: 8000 },
    ]

    expect(calculateBudgetSpent(transactions, 'food', 'weekly', '2026-12-13')).toBe(3000)
    expect(calculateBudgetSpent(transactions, 'food', 'weekly', '2026-12-14')).toBe(4000)
  })
})
