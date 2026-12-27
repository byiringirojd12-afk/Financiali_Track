export type AccountType = 'cash' | 'bank' | 'mobile_money' | 'credit' | 'investment'
export type TransactionType = 'income' | 'expense' | 'transfer' | 'savings' | 'savings_withdrawal'

export interface Account {
  id: string
  user_id: string
  name: string
  type: AccountType
  institution: string | null
  currency: string
  opening_balance: number
  balance: number
  is_archived: boolean
  created_at: string
}

export interface Category {
  id: string
  user_id: string
  name: string
  kind: 'income' | 'expense'
  color: string
  created_at: string
}

export interface Transaction {
  id: string
  user_id: string
  account_id: string | null
  from_account_id: string | null
  to_account_id: string | null
  category_id: string | null
  goal_id: string | null
  type: TransactionType
  amount: number
  description: string
  transaction_date: string
  notes: string | null
  created_at: string
  voided_at: string | null
  replaces_transaction_id: string | null
}

export interface Budget {
  id: string
  user_id: string
  category_id: string
  period: 'monthly' | 'weekly'
  amount_limit: number
  start_date: string
  end_date: string | null
  is_active: boolean
}

export interface SavingsGoal {
  id: string
  user_id: string
  name: string
  target_amount: number
  target_date: string | null
  balance: number
  account_id: string | null
  is_completed: boolean
}

export interface Bill {
  id: string
  user_id: string
  name: string
  amount: number
  due_day: number
  frequency: 'monthly' | 'weekly'
  account_id: string | null
  category_id: string | null
  next_due_date: string
  is_active: boolean
  last_paid_at: string | null
  status?: 'paid' | 'unpaid' | 'overdue'
}
