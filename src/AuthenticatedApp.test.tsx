// @vitest-environment jsdom

import { act } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AuthenticatedApp from './AuthenticatedApp'
import type { User } from './App'
import { getKigaliDate } from './lib/dates'

type QueryResponse = { data: unknown; error: { message: string } | null }

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
  rpc: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  data: Object.create(null) as Record<string, unknown[]>,
  errors: Object.create(null) as Record<string, { message: string } | null>,
  rejectedTables: Object.create(null) as Record<string, boolean>,
  pendingWrites: Object.create(null) as Record<string, Promise<QueryResponse>>,
}))

vi.mock('./lib/supabase', () => ({
  supabase: {
    auth: { getUser: mocks.getUser, signOut: mocks.signOut },
    from: mocks.from,
    rpc: mocks.rpc,
  },
}))

const user: User = {
  id: 'user-1',
  app_metadata: {},
  user_metadata: {},
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00.000Z',
  email: 'test@example.com',
}

function makeQuery(table: string) {
  const query: Record<string, unknown> = {}
  query.select = vi.fn(() => query)
  query.order = vi.fn(() => query)
  query.eq = vi.fn(() => query)
  query.limit = vi.fn(() => query)
  query.maybeSingle = vi.fn(() => Promise.resolve({
    data: mocks.data[table]?.[0] ?? null,
    error: mocks.errors[table] ?? null,
  }))
  query.single = vi.fn(() => Promise.resolve({
    data: mocks.data[table]?.[0] ?? null,
    error: mocks.errors[table] ?? null,
  }))
  query.insert = vi.fn((...args: unknown[]) => {
    mocks.insert(table, ...args)
    return query
  })
  query.update = vi.fn((...args: unknown[]) => {
    mocks.update(table, ...args)
    return query
  })
  query.upsert = vi.fn(() => query)
  query.delete = vi.fn(() => query)
  query.then = (
    onFulfilled?: (value: QueryResponse) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => {
    const pending = mocks.pendingWrites[table]
    if (pending) return pending.then(onFulfilled, onRejected)
    if (mocks.rejectedTables[table]) {
      return Promise.reject(new Error('simulated network failure')).then(onFulfilled, onRejected)
    }
    return Promise.resolve({
      data: mocks.data[table] ?? [],
      error: mocks.errors[table] ?? null,
    }).then(onFulfilled, onRejected)
  }
  return query
}

function renderApp() {
  return render(<AuthenticatedApp user={user} onSignOutNotice={vi.fn()} />)
}

describe('authenticated FINTRACK navigation and forms', () => {
  beforeEach(() => {
    cleanup()
    window.location.hash = ''
    for (const collection of [mocks.data, mocks.errors, mocks.rejectedTables, mocks.pendingWrites]) {
      for (const key of Object.keys(collection)) delete collection[key]
    }
    mocks.from.mockReset()
    mocks.getUser.mockReset()
    mocks.signOut.mockReset()
    mocks.rpc.mockReset()
    mocks.rpc.mockResolvedValue({ data: 'rpc-result', error: null })
    mocks.insert.mockReset()
    mocks.update.mockReset()
    mocks.from.mockImplementation((table: string) => makeQuery(table))
    mocks.getUser.mockResolvedValue({ data: { user }, error: null })
    mocks.data.accounts = [{
      id: 'account-1',
      user_id: user.id,
      name: 'Cash',
      type: 'cash',
      institution: null,
      currency: 'RWF',
      opening_balance: 0,
      balance: 0,
      is_archived: false,
      created_at: '2026-01-01T00:00:00.000Z',
    }]
    mocks.data.categories = []
    mocks.data.transactions = []
    mocks.data.budgets = []
    mocks.data.savings_goals = []
    mocks.data.bills = []
    mocks.data.notifications = []
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('navigates to Accounts and gives its dialog an accessible name and focus behavior', async () => {
    renderApp()
    await screen.findByRole('heading', { name: 'Overview' })
    fireEvent.click(screen.getByRole('link', { name: /Accounts/ }))
    await screen.findByRole('heading', { name: 'Accounts' })

    const addAccount = screen.getByRole('button', { name: 'Add account' })
    addAccount.focus()
    fireEvent.click(addAccount)
    const dialog = screen.getByRole('dialog', { name: 'Add account' })
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Account name')))
    fireEvent.keyDown(dialog, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(addAccount)
  })

  it('closes the mobile navigation after selecting a destination', async () => {
    renderApp()
    await screen.findByRole('heading', { name: 'Overview' })
    const menuButton = screen.getByRole('button', { name: 'Open menu' })
    fireEvent.click(menuButton)
    expect(menuButton.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('link', { name: /Accounts/ }))

    expect(await screen.findByRole('heading', { name: 'Accounts' })).toBeTruthy()
    expect(menuButton.getAttribute('aria-expanded')).toBe('false')
  })

  it('exposes transaction and bill tables as named keyboard-scrollable regions', async () => {
    mocks.data.transactions = [{
      id: 'transaction-table-test',
      user_id: user.id,
      account_id: 'account-1',
      from_account_id: null,
      to_account_id: null,
      category_id: null,
      goal_id: null,
      type: 'expense',
      amount: 100,
      description: 'Table accessibility test',
      transaction_date: '2026-12-20',
      notes: null,
      created_at: '2026-12-20T00:00:00.000Z',
      voided_at: null,
      replaces_transaction_id: null,
    }]
    mocks.data.bills = [{
      id: 'bill-table-test',
      user_id: user.id,
      name: 'Table accessibility test',
      amount: 100,
      due_day: 15,
      frequency: 'monthly',
      account_id: null,
      category_id: null,
      next_due_date: '2026-12-15',
      is_active: true,
      last_paid_at: null,
    }]
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Transactions/ }))

    const transactionTable = await screen.findByRole('region', { name: 'Transactions table' })
    expect(transactionTable.tabIndex).toBe(0)
    expect(within(transactionTable).getByRole('columnheader', { name: 'Type' })).toBeTruthy()

    fireEvent.click(screen.getByRole('link', { name: /Bills/ }))
    const billsTable = await screen.findByRole('region', { name: 'Bills table' })
    expect(billsTable.tabIndex).toBe(0)
    expect(within(billsTable).getByRole('columnheader', { name: 'Status' })).toBeTruthy()
  })

  it('shows a retryable load error when a data request rejects', async () => {
    mocks.rejectedTables.accounts = true
    renderApp()

    expect((await screen.findByRole('alert')).textContent?.toLowerCase()).toContain('could not load your financial data')
    mocks.rejectedTables.accounts = false
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeTruthy()
  })

  it('keeps previously loaded account data visible when a refresh returns an error', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Accounts/ }))
    expect(await screen.findByText('Cash')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Archive Cash' }))
    mocks.errors.accounts = { message: 'refresh denied' }

    expect((await screen.findByRole('alert')).textContent).toContain('accounts')
    expect(screen.getByText('Cash')).toBeTruthy()
  })

  it('surfaces rejected account writes without clearing the form', async () => {
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Accounts/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add account' }))
    fireEvent.change(screen.getByLabelText('Account name'), { target: { value: 'Wallet' } })
    mocks.rejectedTables.accounts = true
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    expect((await screen.findByRole('alert')).textContent).toContain('simulated network failure')
    expect(screen.getByLabelText('Account name')).toHaveProperty('value', 'Wallet')
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('does not report an account update as successful when no row matched', async () => {
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Accounts/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Cash' }))
    fireEvent.change(screen.getByLabelText('Account name'), { target: { value: 'Updated cash' } })
    mocks.data.accounts = []
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect((await screen.findByRole('alert')).textContent).toContain('Account was not found')
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('rejects zero-value transactions before attempting a database write', async () => {
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Transactions/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add transaction' }))
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Test expense' } })
    fireEvent.change(screen.getByLabelText('Amount (RWF)'), { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Account'), { target: { value: 'account-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save transaction' }))

    expect(await screen.findByText('Enter an amount greater than zero.')).toBeTruthy()
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('uses the Kigali calendar date for new transactions', async () => {
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Transactions/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add transaction' }))

    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe(getKigaliDate())
  })

  it('replaces an edited transaction through the atomic ledger RPC', async () => {
    mocks.data.transactions = [{
      id: 'transaction-1',
      user_id: user.id,
      account_id: 'account-1',
      from_account_id: null,
      to_account_id: null,
      category_id: null,
      goal_id: 'goal-1',
      type: 'savings',
      amount: 500,
      description: 'Goal contribution',
      transaction_date: '2026-12-20',
      notes: null,
      created_at: '2026-12-20T00:00:00.000Z',
      voided_at: null,
      replaces_transaction_id: null,
    }]
    mocks.data.savings_goals = [{
      id: 'goal-1',
      user_id: user.id,
      name: 'Emergency fund',
      target_amount: 1000,
      target_date: null,
      balance: 500,
      account_id: null,
      is_completed: false,
    }]
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Transactions/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Goal contribution' }))
    fireEvent.change(screen.getByLabelText('Amount (RWF)'), { target: { value: '700' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save transaction' }))

    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('replace_transaction', expect.objectContaining({
      p_transaction_id: 'transaction-1',
      p_type: 'savings',
      p_amount: 700,
      p_goal_id: 'goal-1',
      p_account_id: 'account-1',
    })))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('keeps reversed transactions visible and prevents editing or reversing them again', async () => {
    mocks.data.transactions = [{
      id: 'transaction-reversed',
      user_id: user.id,
      account_id: 'account-1',
      from_account_id: null,
      to_account_id: null,
      category_id: null,
      goal_id: null,
      type: 'expense',
      amount: 250,
      description: 'Reversed expense',
      transaction_date: '2026-12-20',
      notes: null,
      created_at: '2026-12-20T00:00:00.000Z',
      voided_at: '2026-12-21T00:00:00.000Z',
      replaces_transaction_id: null,
    }]
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Transactions/ }))

    expect(await screen.findByText('Reversed')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Edit Reversed expense' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Reverse Reversed expense' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('reverses an active transaction through the history-preserving RPC', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    mocks.data.transactions = [{
      id: 'transaction-to-reverse',
      user_id: user.id,
      account_id: 'account-1',
      from_account_id: null,
      to_account_id: null,
      category_id: null,
      goal_id: null,
      type: 'expense',
      amount: 250,
      description: 'Transport',
      transaction_date: '2026-12-20',
      notes: null,
      created_at: '2026-12-20T00:00:00.000Z',
      voided_at: null,
      replaces_transaction_id: null,
    }]
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Transactions/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reverse Transport' }))

    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('void_transaction', {
      p_transaction_id: 'transaction-to-reverse',
    }))
  })

  it('creates weekly budgets with the selected period', async () => {
    mocks.data.categories = [{
      id: 'category-1',
      user_id: user.id,
      name: 'Food',
      kind: 'expense',
      color: '#000000',
      created_at: '2026-01-01T00:00:00.000Z',
    }]
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Budgets/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add budget' }))
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'category-1' } })
    fireEvent.change(screen.getByLabelText('Period'), { target: { value: 'weekly' } })
    fireEvent.change(screen.getByLabelText('Weekly limit (RWF)'), { target: { value: '50000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create budget' }))

    await waitFor(() => expect(mocks.insert).toHaveBeenCalledWith('budgets', expect.objectContaining({
      user_id: user.id,
      category_id: 'category-1',
      period: 'weekly',
      amount_limit: 50000,
    })))
  })

  it('keeps the budget form open and reports a returned Supabase error', async () => {
    mocks.data.categories = [{
      id: 'category-1',
      user_id: user.id,
      name: 'Food',
      kind: 'expense',
      color: '#000000',
      created_at: '2026-01-01T00:00:00.000Z',
    }]
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Budgets/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add budget' }))
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'category-1' } })
    fireEvent.change(screen.getByLabelText('Monthly limit (RWF)'), { target: { value: '50000' } })
    mocks.errors.budgets = { message: 'budget insert denied' }
    fireEvent.click(screen.getByRole('button', { name: 'Create budget' }))

    expect((await screen.findByRole('alert')).textContent).toContain('budget insert denied')
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('prevents duplicate in-flight bill payment calls', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    mocks.data.bills = [{
      id: 'bill-1',
      user_id: user.id,
      name: 'Internet',
      amount: 25000,
      due_day: 15,
      frequency: 'weekly',
      account_id: null,
      category_id: null,
      next_due_date: getKigaliDate(),
      is_active: true,
      last_paid_at: null,
    }]
    let resolvePayment: (response: { error: null }) => void = () => {}
    const pendingPayment = new Promise<{ error: null }>(resolve => { resolvePayment = resolve })
    mocks.rpc.mockReturnValue(pendingPayment)
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Bills/ }))
    const payButton = await screen.findByRole('button', { name: 'Mark paid' })
    fireEvent.click(payButton)
    expect(mocks.rpc).toHaveBeenCalledWith('mark_bill_paid', {
      p_bill_id: 'bill-1',
      p_expected_due_date: getKigaliDate(),
    })

    expect(await screen.findByRole('button', { name: 'Saving...' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Saving...' }))
    expect(mocks.rpc).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolvePayment({ error: null })
      await pendingPayment
    })
  })

  it('reports a rejected bill payment without claiming success', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    mocks.data.bills = [{
      id: 'bill-1',
      user_id: user.id,
      name: 'Internet',
      amount: 25000,
      due_day: 15,
      frequency: 'monthly',
      account_id: null,
      category_id: null,
      next_due_date: '2026-12-15',
      is_active: true,
      last_paid_at: null,
    }]
    mocks.rpc.mockResolvedValue({ error: { message: 'permission denied' } })
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Bills/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Mark paid' }))

    expect((await screen.findByRole('alert')).textContent).toContain('permission denied')
    expect(screen.getByText('2026-12-15')).toBeTruthy()
  })

  it('archives a bill instead of deleting its payment history', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    mocks.data.bills = [{
      id: 'bill-archive',
      user_id: user.id,
      name: 'Water',
      amount: 8000,
      due_day: 5,
      frequency: 'monthly',
      account_id: null,
      category_id: null,
      next_due_date: '2026-12-05',
      is_active: true,
      last_paid_at: null,
    }]
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Bills/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Archive Water' }))

    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('bills', { is_active: false }))
  })

  it('creates weekly bills using the chosen first due date', async () => {
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Bills/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add bill' }))
    fireEvent.change(screen.getByLabelText('Bill name'), { target: { value: 'Internet' } })
    fireEvent.change(screen.getByLabelText('Amount (RWF)'), { target: { value: '25000' } })
    fireEvent.change(screen.getByLabelText('Frequency'), { target: { value: 'weekly' } })
    fireEvent.change(screen.getByLabelText('First due date'), { target: { value: getKigaliDate() } })
    fireEvent.click(screen.getByRole('button', { name: 'Create bill' }))

    await waitFor(() => expect(mocks.insert).toHaveBeenCalledWith('bills', expect.objectContaining({
      user_id: user.id,
      name: 'Internet',
      frequency: 'weekly',
      next_due_date: getKigaliDate(),
      due_day: Number(getKigaliDate().slice(8)),
    })))
  })

  it('prevents a second transaction write while the first is pending', async () => {
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Transactions/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add transaction' }))
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Test expense' } })
    fireEvent.change(screen.getByLabelText('Amount (RWF)'), { target: { value: '1000' } })
    fireEvent.change(screen.getByLabelText('Account'), { target: { value: 'account-1' } })

    let resolveWrite: (response: QueryResponse) => void = () => {}
    const pendingWrite = new Promise<QueryResponse>(resolve => { resolveWrite = resolve })
    mocks.pendingWrites.transactions = pendingWrite
    fireEvent.click(screen.getByRole('button', { name: 'Save transaction' }))

    const savingButton = await screen.findByRole('button', { name: 'Saving...' })
    expect(savingButton.hasAttribute('disabled')).toBe(true)
    fireEvent.click(savingButton)
    expect(mocks.insert).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveWrite({ data: null, error: null })
      await pendingWrite
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('does not report settings saved when the authenticated profile row is missing', async () => {
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Settings/ }))
    await screen.findByRole('button', { name: 'Save settings' })
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))

    expect((await screen.findByRole('alert')).textContent).toContain('Your profile was not found')
    expect(screen.queryByText('Settings saved.')).toBeNull()
  })

  it('confirms settings were saved after both profile and preference writes succeed', async () => {
    mocks.data.profiles = [{ id: user.id, display_name: 'Test user' }]
    mocks.data.notification_preferences = [{
      user_id: user.id,
      bill_reminders: true,
      budget_alerts: true,
      goal_updates: true,
      reminder_days: 3,
    }]
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Settings/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save settings' }))

    expect((await screen.findByRole('status')).textContent).toContain('Settings saved.')
  })

  it('surfaces settings load errors with a retry action', async () => {
    mocks.errors.profiles = { message: 'read denied' }
    renderApp()
    fireEvent.click(await screen.findByRole('link', { name: /Settings/ }))

    expect((await screen.findByRole('alert')).textContent).toContain('Settings could not be loaded')
    mocks.errors.profiles = null
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('button', { name: 'Save settings' })).toBeTruthy()
  })
})
