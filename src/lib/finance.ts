import { getCalendarPeriodRange } from './dates'

export interface AccountBalanceState {
  [accountId: string]: number
}

export interface BudgetTransaction {
  type: 'income' | 'expense' | 'transfer' | 'savings' | 'savings_withdrawal'
  category_id: string | null
  transaction_date: string
  amount: number
}

export function calculateBudgetSpent(
  transactions: readonly BudgetTransaction[],
  categoryId: string,
  period: 'monthly' | 'weekly',
  date: string,
): number {
  const range = getCalendarPeriodRange(period, date)
  return transactions.reduce((total, transaction) => {
    if (
      transaction.type === 'expense'
      && transaction.category_id === categoryId
      && transaction.transaction_date >= range.start
      && transaction.transaction_date <= range.end
    ) return total + transaction.amount
    return total
  }, 0)
}

export function calculateBudgetRemaining(limit: number, spent: number): number {
  return Math.max(0, limit - spent)
}

export function calculateNetWorth(
  accountBalances: readonly number[],
  savingsBalances: readonly number[],
): number {
  return accountBalances.reduce((total, balance) => total + balance, 0)
    + savingsBalances.reduce((total, balance) => total + balance, 0)
}

export type FinanceOperation =
  | { type: 'income'; accountId: string; amount: number }
  | { type: 'expense'; accountId: string; amount: number }
  | { type: 'transfer'; fromAccountId: string; toAccountId: string; amount: number }
  | { type: 'savings'; accountId: string; amount: number }
  | { type: 'savings_withdrawal'; accountId: string; amount: number }

export function applyFinanceOperation(
  balances: AccountBalanceState,
  operation: FinanceOperation,
): AccountBalanceState {
  const next = { ...balances }

  if (!Number.isSafeInteger(operation.amount) || operation.amount <= 0) {
    throw new Error('Amount must be a positive safe integer')
  }

  if (operation.type === 'income') {
    next[operation.accountId] = (next[operation.accountId] ?? 0) + operation.amount
  } else if (operation.type === 'expense') {
    next[operation.accountId] = (next[operation.accountId] ?? 0) - operation.amount
  } else if (operation.type === 'transfer') {
    if (operation.fromAccountId === operation.toAccountId) {
      throw new Error('Source and destination accounts must differ')
    }
    next[operation.fromAccountId] = (next[operation.fromAccountId] ?? 0) - operation.amount
    next[operation.toAccountId] = (next[operation.toAccountId] ?? 0) + operation.amount
  } else if (operation.type === 'savings') {
    next[operation.accountId] = (next[operation.accountId] ?? 0) - operation.amount
  } else {
    next[operation.accountId] = (next[operation.accountId] ?? 0) + operation.amount
  }

  return next
}

export function reverseFinanceOperation(
  balances: AccountBalanceState,
  operation: FinanceOperation,
): AccountBalanceState {
  if (operation.type === 'income') {
    return applyFinanceOperation(balances, { type: 'expense', accountId: operation.accountId, amount: operation.amount })
  }
  if (operation.type === 'expense') {
    return applyFinanceOperation(balances, { type: 'income', accountId: operation.accountId, amount: operation.amount })
  }
  if (operation.type === 'transfer') {
    return applyFinanceOperation(balances, {
      type: 'transfer',
      fromAccountId: operation.toAccountId,
      toAccountId: operation.fromAccountId,
      amount: operation.amount,
    })
  }
  if (operation.type === 'savings') {
    return applyFinanceOperation(balances, {
      type: 'savings_withdrawal',
      accountId: operation.accountId,
      amount: operation.amount,
    })
  }
  return applyFinanceOperation(balances, {
    type: 'savings',
    accountId: operation.accountId,
    amount: operation.amount,
  })
}
