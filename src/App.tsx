import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { HashRouter, NavLink, Route, Routes, Navigate } from 'react-router-dom'
import {
  Bell, LayoutDashboard, WalletCards, ArrowLeftRight, PieChart,
  Target, ReceiptText, Settings, LogOut, Plus, Menu, X, Trash2, Pencil, Search
} from 'lucide-react'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import { formatMoney, parseMoney } from './lib/money'
import { calculateBudgetRemaining, calculateBudgetSpent, calculateNetWorth } from './lib/finance'
import { signOutWithLocalFallback } from './lib/auth'
import { loadNotifications, markAllNotificationsRead, type InAppNotification } from './lib/notifications'
import type { Account, Bill, Budget, Category, SavingsGoal, Transaction } from './lib/types'
import './App.css'

type User = NonNullable<Awaited<ReturnType<NonNullable<typeof supabase>['auth']['getUser']>>['data']['user']>

const nav = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/accounts', label: 'Accounts', icon: WalletCards },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/budgets', label: 'Budgets', icon: PieChart },
  { to: '/goals', label: 'Savings goals', icon: Target },
  { to: '/bills', label: 'Bills', icon: ReceiptText },
  { to: '/settings', label: 'Settings', icon: Settings },
]

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [authNotice, setAuthNotice] = useState('')

  useEffect(() => {
    if (!supabase) {
      return
    }
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user)
      setLoading(false)
    })
    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
    })
    return () => subscription.subscription.unsubscribe()
  }, [])

  if (!isSupabaseConfigured) {
    return <SetupScreen />
  }
  if (passwordRecovery) {
    return <PasswordRecoveryScreen onComplete={() => setPasswordRecovery(false)} />
  }
  if (loading) return <div className="loading">Loading FINTRACK...</div>
  if (!user) return <AuthScreen notice={authNotice} />
  return <HashRouter><AuthenticatedApp user={user} onSignOutNotice={setAuthNotice} /></HashRouter>
}

export function PasswordRecoveryScreen({ onComplete }: { onComplete: () => void }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)
  const [busy, setBusy] = useState(false)

  async function updatePassword(event: FormEvent) {
    event.preventDefault()
    if (password.length < 8) { setError('Use at least 8 characters.'); return }
    if (password !== confirmPassword) { setError('Passwords do not match.'); return }
    setBusy(true)
    setError('')
    try {
      const { error: updateError } = await supabase!.auth.updateUser({ password })
      if (updateError) setError(updateError.message)
      else setComplete(true)
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Password update failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <div className="auth-brand"><div className="brand-mark">F</div><span>FINTRACK</span></div>
        <h1>Reset your password</h1>
        {complete ? <>
          <p className="form-success">Your password has been updated.</p>
          <button className="primary" onClick={onComplete}>Continue to FINTRACK</button>
        </> : <>
          <p>Choose a new password for your account.</p>
          <form onSubmit={updatePassword}>
            <label>New password<input type="password" value={password} onChange={event => setPassword(event.target.value)} minLength={8} required /></label>
            <label>Confirm password<input type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} minLength={8} required /></label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="primary" disabled={busy}>{busy ? 'Please wait...' : 'Update password'}</button>
          </form>
        </>}
      </section>
    </main>
  )
}

function SetupScreen() {
  return (
    <main className="setup">
      <div className="brand-mark">F</div>
      <h1>FINTRACK needs configuration</h1>
      <p>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart the app.</p>
      <p className="muted">No sample financial data is shown until Supabase is connected.</p>
    </main>
  )
}

function AuthScreen({ notice = '' }: { notice?: string }) {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [resetSent, setResetSent] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const result = mode === 'sign-in'
      ? await supabase!.auth.signInWithPassword({ email, password })
      : await supabase!.auth.signUp({
          email,
          password,
          options: { data: { display_name: name } },
        })
    if (result.error) setError(result.error.message)
    setBusy(false)
  }

  async function resetPassword() {
    if (!email) { setError('Enter your email first.'); return }
    setBusy(true)
    setError('')
    const { error } = await supabase!.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
    })
    setResetSent(!error)
    if (error) setError(error.message)
    setBusy(false)
  }

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <div className="auth-brand"><div className="brand-mark">F</div><span>FINTRACK</span></div>
        <h1>{mode === 'sign-in' ? 'Welcome back' : 'Create your account'}</h1>
        <p>{mode === 'sign-in' ? 'Sign in to manage your finances.' : 'Start tracking your money securely.'}</p>
        {notice && <div className="form-error" role="alert">{notice}</div>}
        <form onSubmit={submit}>
          {mode === 'sign-up' && (
            <label>Display name<input value={name} onChange={e => setName(e.target.value)} required /></label>
          )}
          <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
          <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={8} required /></label>
          {error && <div className="form-error">{error}</div>}
          <button className="primary" disabled={busy}>{busy ? 'Please wait...' : mode === 'sign-in' ? 'Sign in' : 'Create account'}</button>
        </form>
        <button className="link-button" onClick={() => setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}>
          {mode === 'sign-in' ? 'New here? Create account' : 'Already have an account? Sign in'}
        </button>
        {mode === 'sign-in' && <button className="link-button" onClick={resetPassword} disabled={busy}>Forgot password?</button>}
        {resetSent && <div className="form-success">Password reset instructions sent.</div>}
      </section>
    </main>
  )
}

function AuthenticatedApp({ user, onSignOutNotice }: { user: User; onSignOutNotice: (notice: string) => void }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [budgets, setBudgets] = useState<Budget[]>([])
  const [goals, setGoals] = useState<SavingsGoal[]>([])
  const [bills, setBills] = useState<Bill[]>([])
  const [refreshKey, setRefreshKey] = useState(0)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState<InAppNotification[]>([])
  const [loadError, setLoadError] = useState('')
  const [notificationError, setNotificationError] = useState('')
  const [markingRead, setMarkingRead] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    async function load() {
      const [a, c, t, b, g, bi] = await Promise.all([
        supabase!.from('accounts').select('*').order('created_at'),
        supabase!.from('categories').select('*').order('name'),
        supabase!.from('transactions').select('*').order('transaction_date', { ascending: false }),
        supabase!.from('budgets').select('*').eq('is_active', true),
        supabase!.from('savings_goals').select('*').order('created_at'),
        supabase!.from('bills').select('*').eq('is_active', true).order('next_due_date'),
      ])
      setAccounts((a.data ?? []) as Account[])
      setCategories((c.data ?? []) as Category[])
      setTransactions((t.data ?? []) as Transaction[])
      setBudgets((b.data ?? []) as Budget[])
      setGoals((g.data ?? []) as SavingsGoal[])
      setBills((bi.data ?? []) as Bill[])
      const hasError = [a, c, t, b, g, bi].some(result => result.error)
      setLoadError(hasError ? 'Some data could not be loaded. Refresh or check your connection.' : '')
      try {
        const loadedNotifications = await loadNotifications()
        setNotificationError('')
        setNotifications(loadedNotifications)
      } catch (error) {
        setNotificationError(error instanceof Error ? `Notifications could not be loaded: ${error.message}` : 'Notifications could not be loaded.')
      }
    }
    void load()
  }, [refreshKey])

  const refresh = () => setRefreshKey(v => v + 1)
  async function signOut() {
    setSigningOut(true)
    setSignOutError('')
    onSignOutNotice('')
    const result = await signOutWithLocalFallback(options => supabase!.auth.signOut(options))
    if (result.error) {
      setSignOutError('Could not sign out on this device. Please retry.')
    } else if (result.remoteRevocationFailed) {
      onSignOutNotice('You are signed out on this device, but server-side session revocation could not be confirmed.')
    }
    setSigningOut(false)
  }
  async function markNotificationsRead() {
    setMarkingRead(true)
    setNotificationError('')
    try {
      await markAllNotificationsRead()
      setNotifications(items => items.map(item => ({ ...item, is_read: true })))
    } catch (error) {
      setNotificationError(error instanceof Error ? `Notifications could not be marked as read: ${error.message}` : 'Notifications could not be marked as read.')
    } finally {
      setMarkingRead(false)
    }
  }

  async function toggleNotifications() {
    const opening = !notificationsOpen
    setNotificationsOpen(opening)
    if (!opening) return
    setNotificationError('')
    try {
      setNotifications(await loadNotifications())
    } catch (error) {
      setNotificationError(error instanceof Error ? `Notifications could not be loaded: ${error.message}` : 'Notifications could not be loaded.')
    }
  }

  return (
    <div className="app-shell">
      <aside className={menuOpen ? 'sidebar open' : 'sidebar'}>
        <div className="side-brand"><div className="brand-mark">F</div><span>FINTRACK</span></div>
        <nav>
          {nav.map(item => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} onClick={() => setMenuOpen(false)}>
              <item.icon size={19} /><span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        {signOutError && <div className="form-error" role="alert">{signOutError}</div>}
        <button className="sign-out" onClick={() => void signOut()} disabled={signingOut}><LogOut size={19} />{signingOut ? 'Signing out...' : 'Sign out'}</button>
      </aside>
      {menuOpen && <button className="overlay" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      <main className="main">
        <header className="topbar">
          <button className="icon-button menu-button" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu /></button>
          <div className="top-actions">
            <div className="notification-wrap">
              <button className="icon-button" aria-label="Notifications" onClick={() => void toggleNotifications()}><Bell size={20} />{notifications.some(item => !item.is_read) && <span className="notification-dot" />}</button>
              {notificationsOpen && <div className="notification-panel"><div className="notification-head"><strong>Notifications</strong><button className="link-button" onClick={markNotificationsRead} disabled={markingRead}>{markingRead ? 'Marking...' : 'Mark all read'}</button></div>{notifications.length === 0 ? <p>No notifications yet.</p> : notifications.map(item => <div className={item.is_read ? 'notification-item read' : 'notification-item'} key={item.id}><strong>{item.title}</strong><span>{item.body}</span></div>)}</div>}
            </div>
            <div className="avatar">{(user.email?.[0] ?? 'U').toUpperCase()}</div>
          </div>
        </header>
        <div className="content">
          {(loadError || notificationError) && <div className="form-error" role="alert">{loadError || notificationError}</div>}
          <Routes>
            <Route path="/" element={<Overview accounts={accounts} transactions={transactions} budgets={budgets} categories={categories} goals={goals} bills={bills} />} />
            <Route path="/accounts" element={<Accounts accounts={accounts} refresh={refresh} />} />
            <Route path="/transactions" element={<TransactionsPage accounts={accounts.filter(account => !account.is_archived)} categories={categories} transactions={transactions} goals={goals} refresh={refresh} />} />
            <Route path="/budgets" element={<Budgets budgets={budgets} categories={categories} transactions={transactions} refresh={refresh} />} />
            <Route path="/goals" element={<Goals goals={goals} accounts={accounts.filter(account => !account.is_archived)} refresh={refresh} />} />
            <Route path="/bills" element={<Bills bills={bills} accounts={accounts.filter(account => !account.is_archived)} categories={categories} refresh={refresh} />} />
            <Route path="/settings" element={<SettingsPage user={user} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </main>
    </div>
  )
}

function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <div className="page-header"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action}</div>
}

function useKigaliDate() {
  const [today, setToday] = useState('')
  useEffect(() => {
    const updateDate = () => setToday(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Kigali',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()))
    updateDate()
    const timer = window.setInterval(updateDate, 60_000)
    return () => window.clearInterval(timer)
  }, [])
  return today
}

function Overview({ accounts, transactions, budgets, categories, goals, bills }: {
  accounts: Account[]
  transactions: Transaction[]
  budgets: Budget[]
  categories: Category[]
  goals: SavingsGoal[]
  bills: Bill[]
}) {
  const today = useKigaliDate()
  const month = today.slice(0, 7)
  const totals = useMemo(() => {
    const accountBalance = accounts.reduce((sum, account) => sum + account.balance, 0)
    const savingsBalance = goals.reduce((sum, goal) => sum + goal.balance, 0)
    const netWorth = calculateNetWorth(
      accounts.map(account => account.balance),
      goals.map(goal => goal.balance),
    )
    const income = transactions.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0)
    const expenses = transactions.filter(t => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0)
    return { netWorth, accountBalance, savingsBalance, income, expenses }
  }, [accounts, goals, transactions])
  const budgetProgress = budgets.map(budget => ({
    budget,
    category: categories.find(category => category.id === budget.category_id),
    spent: today ? calculateBudgetSpent(transactions, budget.category_id, month) : 0,
  }))
  const upcomingBills = bills
    .filter(bill => today && bill.is_active && bill.next_due_date >= today)
    .sort((left, right) => left.next_due_date.localeCompare(right.next_due_date))
    .slice(0, 5)

  return (
    <>
      <PageHeader title="Overview" subtitle="Your complete financial picture" />
      <section className="stats-grid">
        <article className="stat-card"><span>Net worth</span><strong>{formatMoney(totals.netWorth)}</strong></article>
        <article className="stat-card"><span>Account balances</span><strong>{formatMoney(totals.accountBalance)}</strong></article>
        <article className="stat-card"><span>Income</span><strong className="positive">{formatMoney(totals.income)}</strong></article>
        <article className="stat-card"><span>Expenses</span><strong className="negative">{formatMoney(totals.expenses)}</strong></article>
      </section>
      <section className="grid-two">
        <article className="panel">
          <h2>Recent activity</h2>
          {transactions.length === 0 ? <EmptyState text="Your transactions will appear here." /> :
            <div className="list">
              {transactions.slice(0, 8).map(t => (
                <div className="list-row" key={t.id}>
                  <div className={`activity-icon ${t.type}`}><ArrowLeftRight size={17} /></div>
                  <div className="grow"><strong>{t.description}</strong><span>{t.transaction_date} · {t.type}</span></div>
                  <strong className={t.type === 'income' ? 'positive' : t.type === 'expense' ? 'negative' : ''}>
                    {t.type === 'income' ? '+' : t.type === 'expense' ? '-' : ''}{formatMoney(t.amount)}
                  </strong>
                </div>
              ))}
            </div>}
        </article>
        <article className="panel">
          <h2>Savings goals · {formatMoney(totals.savingsBalance)} saved</h2>
          {goals.length === 0 ? <EmptyState text="Create a savings goal to track progress." /> :
            <div className="goal-list">
              {goals.map(goal => {
                const progress = goal.target_amount ? Math.min(100, Math.round(goal.balance / goal.target_amount * 100)) : 0
                return <div key={goal.id} className="goal-row"><div><strong>{goal.name}</strong><span>{formatMoney(goal.balance)} of {formatMoney(goal.target_amount)}</span></div><div className="progress"><span style={{ width: `${progress}%` }} /></div></div>
              })}
            </div>}
        </article>
      </section>
      <section className="grid-two">
        <article className="panel">
          <h2>Budget progress · {month}</h2>
          {budgetProgress.length === 0 ? <EmptyState text="Create a budget to track monthly spending." /> :
            <div className="goal-list">
              {budgetProgress.map(({ budget, category, spent }) => {
                const percent = Math.min(100, budget.amount_limit ? Math.round(spent / budget.amount_limit * 100) : 0)
                return <div key={budget.id} className="goal-row">
                  <div><strong>{category?.name ?? 'Category'}</strong><span>{formatMoney(spent)} of {formatMoney(budget.amount_limit)} · {formatMoney(calculateBudgetRemaining(budget.amount_limit, spent))} remaining</span></div>
                  <div className="progress"><span className={percent >= 100 ? 'danger-progress' : percent >= 80 ? 'warning-progress' : ''} style={{ width: `${percent}%` }} /></div>
                </div>
              })}
            </div>}
        </article>
        <article className="panel">
          <h2>Upcoming bills</h2>
          {upcomingBills.length === 0 ? <EmptyState text="No upcoming bills scheduled." /> :
            <div className="list">
              {upcomingBills.map(bill => <div className="list-row" key={bill.id}>
                <div className="grow"><strong>{bill.name}</strong><span>Due {bill.next_due_date}</span></div>
                <strong>{formatMoney(bill.amount)}</strong>
              </div>)}
            </div>}
        </article>
      </section>
    </>
  )
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state"><p>{text}</p></div>
}

function Accounts({ accounts, refresh }: { accounts: Account[]; refresh: () => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [type, setType] = useState<Account['type']>('cash')
  const [opening, setOpening] = useState('0')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Account | null>(null)

  async function create(event: FormEvent) {
    event.preventDefault()
    const amount = parseMoney(opening)
    if (amount === null) { setError('Enter a valid opening balance.'); return }
    const { data: { user } } = await supabase!.auth.getUser()
    if (!user) return
    const { error } = await supabase!.from('accounts').insert({
      user_id: user.id, name, type, opening_balance: amount, currency: 'RWF',
    })
    if (error) setError(error.message)
    else { setOpen(false); setName(''); setOpening('0'); refresh() }
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault()
    if (!editing) return
    const { error } = await supabase!.from('accounts').update({ name, type }).eq('id', editing.id)
    if (error) setError(error.message)
    else { setEditing(null); setName(''); setError(''); refresh() }
  }

  async function archiveAccount(account: Account) {
    if (!window.confirm(`Archive "${account.name}"? This hides it without deleting its history.`)) return
    const { error } = await supabase!.from('accounts').update({ is_archived: true }).eq('id', account.id)
    if (error) setError(error.message)
    else refresh()
  }

  async function restoreAccount(account: Account) {
    const { error } = await supabase!.from('accounts').update({ is_archived: false }).eq('id', account.id)
    if (error) setError(error.message)
    else { setError(''); refresh() }
  }

  function beginEdit(account: Account) {
    setEditing(account)
    setName(account.name)
    setType(account.type)
    setError('')
  }

  return (
    <>
      <PageHeader title="Accounts" subtitle="Cash, banks, mobile money, and investments" action={<button className="primary" onClick={() => setOpen(true)}><Plus size={18} />Add account</button>} />
      {error && <div className="form-error" role="alert">{error}</div>}
      {open && <Modal title="Add account" close={() => setOpen(false)}><form onSubmit={create}>
        <label>Account name<input value={name} onChange={e => setName(e.target.value)} required /></label>
        <label>Type<select value={type} onChange={e => setType(e.target.value as Account['type'])}><option value="cash">Cash</option><option value="bank">Bank</option><option value="mobile_money">Mobile money</option><option value="credit">Credit</option><option value="investment">Investment</option></select></label>
        <label>Opening balance (RWF)<input inputMode="numeric" value={opening} onChange={e => setOpening(e.target.value)} required /></label>
        {error && <div className="form-error">{error}</div>}
        <button className="primary" type="submit">Create account</button>
      </form></Modal>}
      {editing && <Modal title="Edit account" close={() => setEditing(null)}><form onSubmit={saveEdit}>
        <label>Account name<input value={name} onChange={e => setName(e.target.value)} required /></label>
        <label>Type<select value={type} onChange={e => setType(e.target.value as Account['type'])}><option value="cash">Cash</option><option value="bank">Bank</option><option value="mobile_money">Mobile money</option><option value="credit">Credit</option><option value="investment">Investment</option></select></label>
        {error && <div className="form-error">{error}</div>}
        <button className="primary" type="submit">Save changes</button>
      </form></Modal>}
      <section className="account-grid">
        {accounts.filter(account => !account.is_archived).map(account => (
          <article className="account-card" key={account.id}>
            <div className="account-top"><div className="account-icon"><WalletCards size={20} /></div><span className="badge">{account.type.replace('_', ' ')}</span></div>
            <h2>{account.name}</h2><strong>{formatMoney(account.balance)}</strong>
            <div className="card-actions"><button className="icon-button" aria-label={`Edit ${account.name}`} onClick={() => beginEdit(account)}><Pencil size={16} /></button><button className="icon-button danger-button" aria-label={`Archive ${account.name}`} onClick={() => archiveAccount(account)}><Trash2 size={16} /></button></div>
          </article>
        ))}
        {accounts.every(account => account.is_archived) && <div className="panel empty-wide"><EmptyState text={accounts.some(account => account.is_archived) ? 'No active accounts. Restore an archived account or add a new one.' : 'Add your first account to begin.'} /></div>}
      </section>
      {accounts.some(account => account.is_archived) && <section className="panel">
        <h2>Archived accounts</h2>
        <div className="list">
          {accounts.filter(account => account.is_archived).map(account => (
            <div className="list-row" key={account.id}>
              <div className="grow"><strong>{account.name}</strong><span>{account.type.replace('_', ' ')} · {formatMoney(account.balance)}</span></div>
              <button className="secondary" onClick={() => restoreAccount(account)}>Restore</button>
            </div>
          ))}
        </div>
      </section>}
    </>
  )
}

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <section className="modal" role="dialog" aria-modal="true"><div className="modal-head"><h2>{title}</h2><button className="icon-button" onClick={close} aria-label="Close"><X size={20} /></button></div>{children}</section>
  </div>
}

function TransactionsPage({ accounts, categories, transactions, goals, refresh }: {
  accounts: Account[]
  categories: Category[]
  transactions: Transaction[]
  goals: SavingsGoal[]
  refresh: () => void
}) {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<Transaction['type']>('expense')
  const [accountId, setAccountId] = useState('')
  const [fromId, setFromId] = useState('')
  const [toId, setToId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [goalId, setGoalId] = useState('')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState<'all' | Transaction['type']>('all')

  function beginEdit(transaction: Transaction) {
    setEditing(transaction)
    setType(transaction.type)
    setAccountId(transaction.account_id ?? '')
    setFromId(transaction.from_account_id ?? '')
    setToId(transaction.to_account_id ?? '')
    setCategoryId(transaction.category_id ?? '')
    setGoalId(transaction.goal_id ?? '')
    setAmount(String(transaction.amount))
    setDescription(transaction.description)
    setDate(transaction.transaction_date)
    setOpen(true)
  }

  async function deleteTransaction(transaction: Transaction) {
    if (!window.confirm(`Delete "${transaction.description}"? Account balances will be reversed.`)) return
    const { error } = await supabase!.from('transactions').delete().eq('id', transaction.id)
    if (error) setError(error.message)
    else refresh()
  }

  async function create(event: FormEvent) {
    event.preventDefault()
    const parsed = parseMoney(amount)
    if (parsed === null) { setError('Enter a valid amount.'); return }
    if ((type === 'income' || type === 'expense') && !accountId) { setError('Select an account.'); return }
    if (type === 'transfer' && (!fromId || !toId || fromId === toId)) { setError('Select two different accounts.'); return }
    if ((type === 'savings' || type === 'savings_withdrawal') && (!accountId || !goalId)) { setError('Select an account and savings goal.'); return }
    const { data: { user } } = await supabase!.auth.getUser()
    if (!user) return
    const payload = {
      user_id: user.id,
      type,
      amount: parsed,
      description,
      transaction_date: date,
      account_id: type === 'income' || type === 'expense' || type === 'savings' || type === 'savings_withdrawal' ? accountId : null,
      from_account_id: type === 'transfer' ? fromId : null,
      to_account_id: type === 'transfer' ? toId : null,
      category_id: type === 'income' || type === 'expense' ? categoryId || null : null,
      goal_id: type === 'savings' || type === 'savings_withdrawal' ? goalId : null,
    }
    const operation = editing
      ? supabase!.from('transactions').update(payload).eq('id', editing.id)
      : supabase!.from('transactions').insert(payload)
    const { error } = await operation
    if (error) setError(error.message)
    else { setOpen(false); setEditing(null); setAmount(''); setDescription(''); setError(''); refresh() }
  }

  return (
    <>
      <PageHeader title="Transactions" subtitle="Record and review every money movement" action={<button className="primary" onClick={() => { setEditing(null); setOpen(true) }}><Plus size={18} />Add transaction</button>} />
      {open && <Modal title={editing ? 'Edit transaction' : 'Add transaction'} close={() => { setOpen(false); setEditing(null) }}><form onSubmit={create}>
        <label>Type<select value={type} onChange={e => setType(e.target.value as Transaction['type'])}><option value="expense">Expense</option><option value="income">Income</option><option value="transfer">Internal transfer</option><option value="savings">Savings contribution</option><option value="savings_withdrawal">Savings withdrawal</option></select></label>
        <label>Description<input value={description} onChange={e => setDescription(e.target.value)} required /></label>
        <label>Amount (RWF)<input inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} required /></label>
        <label>Date<input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label>
        {(type === 'income' || type === 'expense' || type === 'savings' || type === 'savings_withdrawal') && <label>Account<select value={accountId} onChange={e => setAccountId(e.target.value)} required><option value="">Select account</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
        {(type === 'income' || type === 'expense') && <label>Category<select value={categoryId} onChange={e => setCategoryId(e.target.value)}><option value="">Uncategorized</option>{categories.filter(c => c.kind === type).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        {type === 'transfer' && <><label>From account<select value={fromId} onChange={e => setFromId(e.target.value)} required><option value="">Select account</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label><label>To account<select value={toId} onChange={e => setToId(e.target.value)} required><option value="">Select account</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label></>}
        {(type === 'savings' || type === 'savings_withdrawal') && <label>Savings goal<select value={goalId} onChange={e => setGoalId(e.target.value)} required><option value="">Select goal</option>{goals.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
        {error && <div className="form-error">{error}</div>}
        <button className="primary" type="submit">Save transaction</button>
      </form></Modal>}
      <section className="panel">
        <div className="filter-bar"><label><Search size={16} />Search<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Description" /></label><label>Type<select value={filterType} onChange={e => setFilterType(e.target.value as 'all' | Transaction['type'])}><option value="all">All types</option><option value="income">Income</option><option value="expense">Expense</option><option value="transfer">Transfers</option><option value="savings">Savings</option><option value="savings_withdrawal">Withdrawals</option></select></label></div>
        {transactions.length === 0 ? <EmptyState text="No transactions recorded yet." /> : <div className="table-wrap"><table><thead><tr><th>Date</th><th>Description</th><th>Type</th><th className="right">Amount</th><th aria-label="Actions" /></tr></thead><tbody>{transactions.filter(t => (filterType === 'all' || t.type === filterType) && t.description.toLowerCase().includes(search.toLowerCase())).map(t => <tr key={t.id}><td>{t.transaction_date}</td><td><strong>{t.description}</strong></td><td><span className={`badge ${t.type}`}>{t.type.replace('_', ' ')}</span></td><td className={`right ${t.type === 'income' ? 'positive' : t.type === 'expense' ? 'negative' : ''}`}>{t.type === 'income' ? '+' : t.type === 'expense' ? '-' : ''}{formatMoney(t.amount)}</td><td className="row-actions"><button className="icon-button" aria-label={`Edit ${t.description}`} onClick={() => beginEdit(t)}><Pencil size={15} /></button><button className="icon-button danger-button" aria-label={`Delete ${t.description}`} onClick={() => deleteTransaction(t)}><Trash2 size={15} /></button></td></tr>)}</tbody></table></div>}
      </section>
    </>
  )
}

function Budgets({ budgets, categories, transactions, refresh }: {
  budgets: Budget[]
  categories: Category[]
  transactions: Transaction[]
  refresh: () => void
}) {
  const [open, setOpen] = useState(false)
  const [categoryId, setCategoryId] = useState('')
  const [categoryName, setCategoryName] = useState('')
  const [limit, setLimit] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Budget | null>(null)
  const today = useKigaliDate()
  const month = today.slice(0, 7)

  function beginEdit(budget: Budget) {
    setEditing(budget)
    setCategoryId(budget.category_id)
    setLimit(String(budget.amount_limit))
    setError('')
    setOpen(true)
  }

  async function deleteBudget(budget: Budget) {
    const categoryName = categories.find(category => category.id === budget.category_id)?.name ?? 'this'
    if (!window.confirm(`Delete the ${categoryName} budget?`)) return
    const { error } = await supabase!.from('budgets').delete().eq('id', budget.id)
    if (error) setError(error.message)
    else { setError(''); refresh() }
  }

  async function createCategory() {
    if (!categoryName.trim()) return
    const { data: { user } } = await supabase!.auth.getUser()
    if (!user) return
    const { data, error } = await supabase!.from('categories').insert({ user_id: user.id, name: categoryName.trim(), kind: 'expense' }).select().single()
    if (error) setError(error.message)
    else { setCategoryId(data.id); setCategoryName('') ; refresh() }
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!today) { setError('Unable to determine the current date.'); return }
    const parsed = parseMoney(limit)
    if (parsed === null) { setError('Enter a valid limit.'); return }
    if (!categoryId) { setError('Choose or create a category.'); return }
    const { data: { user } } = await supabase!.auth.getUser()
    if (!user) return
    const operation = editing
      ? supabase!.from('budgets').update({ category_id: categoryId, amount_limit: parsed }).eq('id', editing.id)
      : supabase!.from('budgets').insert({ user_id: user.id, category_id: categoryId, period: 'monthly', amount_limit: parsed, start_date: today })
    const { error } = await operation
    if (error) setError(error.message)
    else { setOpen(false); setEditing(null); setLimit(''); setError(''); refresh() }
  }

  return (
    <>
      <PageHeader title="Budgets" subtitle="Monthly spending limits" action={<button className="primary" onClick={() => { setEditing(null); setCategoryId(''); setLimit(''); setError(''); setOpen(true) }}><Plus size={18} />Add budget</button>} />
      {error && <div className="form-error" role="alert">{error}</div>}
      {open && <Modal title={editing ? 'Edit monthly budget' : 'Add monthly budget'} close={() => { setOpen(false); setEditing(null) }}><form onSubmit={save}>
        <label>Category<select value={categoryId} onChange={e => setCategoryId(e.target.value)}><option value="">Select category</option>{categories.filter(c => c.kind === 'expense').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <div className="inline-form"><input aria-label="New category" value={categoryName} onChange={e => setCategoryName(e.target.value)} placeholder="New category" /><button type="button" className="secondary" onClick={createCategory}>Create</button></div>
        <label>Monthly limit (RWF)<input inputMode="numeric" value={limit} onChange={e => setLimit(e.target.value)} required /></label>
        {error && <div className="form-error">{error}</div>}
        <button className="primary" type="submit">{editing ? 'Save changes' : 'Create budget'}</button>
      </form></Modal>}
      <section className="budget-grid">
        {budgets.map(budget => {
          const category = categories.find(c => c.id === budget.category_id)
          const spent = month ? calculateBudgetSpent(transactions, budget.category_id, month) : 0
          const percent = Math.min(100, budget.amount_limit ? Math.round(spent / budget.amount_limit * 100) : 0)
          const remaining = Math.max(0, budget.amount_limit - spent)
          return <article className="panel budget-card" key={budget.id}><div className="budget-name"><strong>{category?.name ?? 'Category'}</strong><span>{formatMoney(spent)} / {formatMoney(budget.amount_limit)}</span><button className="icon-button" aria-label={`Edit ${category?.name ?? 'budget'} budget`} onClick={() => beginEdit(budget)}><Pencil size={15} /></button><button className="icon-button danger-button" aria-label={`Delete ${category?.name ?? 'budget'} budget`} onClick={() => deleteBudget(budget)}><Trash2 size={15} /></button></div><div className="progress"><span className={percent >= 100 ? 'danger-progress' : percent >= 80 ? 'warning-progress' : ''} style={{ width: `${percent}%` }} /></div><span className="muted">{formatMoney(remaining)} remaining · {percent}% used</span>{spent >= budget.amount_limit && <div className="form-error">Budget limit reached.</div>}</article>
        })}
        {budgets.length === 0 && <div className="panel empty-wide"><EmptyState text="Create a budget to control spending." /></div>}
      </section>
    </>
  )
}

function Goals({ goals, accounts, refresh }: { goals: SavingsGoal[]; accounts: Account[]; refresh: () => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [accountId, setAccountId] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<SavingsGoal | null>(null)

  function beginEdit(goal: SavingsGoal) {
    setEditing(goal)
    setName(goal.name)
    setTarget(String(goal.target_amount))
    setAccountId(goal.account_id ?? '')
    setTargetDate(goal.target_date ?? '')
    setError('')
    setOpen(true)
  }

  async function deleteGoal(goal: SavingsGoal) {
    if (goal.balance > 0) { setError('A goal with a balance cannot be deleted. Withdraw or spend the balance first.'); return }
    if (!window.confirm(`Delete "${goal.name}"?`)) return
    const { error } = await supabase!.from('savings_goals').delete().eq('id', goal.id)
    if (error) setError(error.message)
    else refresh()
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const parsed = parseMoney(target)
    if (parsed === null) { setError('Enter a valid target.'); return }
    const { data: { user } } = await supabase!.auth.getUser()
    if (!user) return
    const values = {
      name,
      target_amount: parsed,
      account_id: accountId || null,
      target_date: targetDate || null,
      ...(editing ? { is_completed: editing.balance >= parsed } : {}),
    }
    const operation = editing
      ? supabase!.from('savings_goals').update(values).eq('id', editing.id)
      : supabase!.from('savings_goals').insert({ user_id: user.id, ...values })
    const { error } = await operation
    if (error) setError(error.message)
    else { setOpen(false); setEditing(null); setName(''); setTarget(''); setError(''); refresh() }
  }

  return (
    <>
      <PageHeader title="Savings goals" subtitle="Build toward what matters" action={<button className="primary" onClick={() => { setEditing(null); setName(''); setTarget(''); setAccountId(''); setTargetDate(''); setError(''); setOpen(true) }}><Plus size={18} />New goal</button>} />
      {error && <div className="form-error" role="alert">{error}</div>}
      {open && <Modal title={editing ? 'Edit savings goal' : 'Create savings goal'} close={() => { setOpen(false); setEditing(null) }}><form onSubmit={save}>
        <label>Goal name<input value={name} onChange={e => setName(e.target.value)} required /></label>
        <label>Target amount (RWF)<input inputMode="numeric" value={target} onChange={e => setTarget(e.target.value)} required /></label>
        <label>Linked account<select value={accountId} onChange={e => setAccountId(e.target.value)}><option value="">No linked account</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label>Target date<input type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)} /></label>
        {error && <div className="form-error">{error}</div>}
        <button className="primary" type="submit">{editing ? 'Save changes' : 'Create goal'}</button>
      </form></Modal>}
      <section className="goal-grid">
        {goals.map(goal => {
          const progress = goal.target_amount ? Math.min(100, Math.round(goal.balance / goal.target_amount * 100)) : 0
          return <article className="panel goal-card" key={goal.id}><div className="goal-icon"><Target size={20} /></div><h2>{goal.name}</h2><strong>{formatMoney(goal.balance)} <span>of {formatMoney(goal.target_amount)}</span></strong><div className="progress"><span style={{ width: `${progress}%` }} /></div><div className="goal-foot"><span>{progress}% complete</span>{goal.target_date && <span>Due {goal.target_date}</span>}</div><div className="card-actions"><button className="icon-button" aria-label={`Edit ${goal.name}`} onClick={() => beginEdit(goal)}><Pencil size={15} /></button><button className="icon-button danger-button" aria-label={`Delete ${goal.name}`} onClick={() => deleteGoal(goal)}><Trash2 size={15} /></button></div></article>
        })}
        {goals.length === 0 && <div className="panel empty-wide"><EmptyState text="Create your first savings goal." /></div>}
      </section>
    </>
  )
}

function Bills({ bills, accounts, categories, refresh }: {
  bills: Bill[]
  accounts: Account[]
  categories: Category[]
  refresh: () => void
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [dueDay, setDueDay] = useState('1')
  const [frequency, setFrequency] = useState<Bill['frequency']>('monthly')
  const [nextDueDate, setNextDueDate] = useState('')
  const [accountId, setAccountId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Bill | null>(null)

  function beginEdit(bill: Bill) {
    setEditing(bill)
    setName(bill.name)
    setAmount(String(bill.amount))
    setDueDay(String(bill.due_day))
    setFrequency(bill.frequency)
    setNextDueDate(bill.next_due_date)
    setAccountId(bill.account_id ?? '')
    setCategoryId(bill.category_id ?? '')
    setError('')
    setOpen(true)
  }

  async function markPaid(bill: Bill) {
    if (!window.confirm(`Mark "${bill.name}" as paid and advance its due date?`)) return
    const { error } = await supabase!.rpc('mark_bill_paid', { p_bill_id: bill.id })
    if (error) setError(error.message)
    else refresh()
  }

  async function deleteBill(bill: Bill) {
    if (!window.confirm(`Delete "${bill.name}"?`)) return
    const { error } = await supabase!.from('bills').delete().eq('id', bill.id)
    if (error) setError(error.message)
    else refresh()
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const parsed = parseMoney(amount)
    if (parsed === null) { setError('Enter a valid amount.'); return }
    const day = Number(dueDay)
    if (!Number.isInteger(day) || day < 1 || day > 31) { setError('Enter a due day between 1 and 31.'); return }
    let dueDate = nextDueDate
    if (!editing) {
      const today = new Date()
      const makeDueDate = (year: number, month: number) => {
        const lastDay = new Date(year, month + 1, 0).getDate()
        return new Date(year, month, Math.min(day, lastDay))
      }
      let next = makeDueDate(today.getFullYear(), today.getMonth())
      if (next < new Date(today.getFullYear(), today.getMonth(), today.getDate())) {
        next = makeDueDate(today.getFullYear(), today.getMonth() + 1)
      }
      dueDate = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(Date.parse(`${dueDate}T00:00:00`))) {
      setError('Enter a valid next due date.')
      return
    }
    const { data: { user } } = await supabase!.auth.getUser()
    if (!user) return
    const values = {
      name, amount: parsed, due_day: day, frequency,
      account_id: accountId || null, category_id: categoryId || null,
      next_due_date: dueDate,
    }
    const operation = editing
      ? supabase!.from('bills').update(values).eq('id', editing.id)
      : supabase!.from('bills').insert({ user_id: user.id, ...values })
    const { error } = await operation
    if (error) setError(error.message)
    else { setOpen(false); setEditing(null); setName(''); setAmount(''); setError(''); refresh() }
  }

  return (
    <>
      <PageHeader title="Bills" subtitle="Track recurring payments and reminders" action={<button className="primary" onClick={() => { setEditing(null); setName(''); setAmount(''); setDueDay('1'); setFrequency('monthly'); setNextDueDate(''); setAccountId(''); setCategoryId(''); setError(''); setOpen(true) }}><Plus size={18} />Add bill</button>} />
      {error && <div className="form-error" role="alert">{error}</div>}
      {open && <Modal title={editing ? 'Edit bill' : 'Add bill'} close={() => { setOpen(false); setEditing(null) }}><form onSubmit={save}>
        <label>Bill name<input value={name} onChange={e => setName(e.target.value)} required /></label>
        <label>Amount (RWF)<input inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} required /></label>
        <label>Due day<select value={dueDay} onChange={e => setDueDay(e.target.value)}>{Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label>
        {editing && <>
          <label>Frequency<select value={frequency} onChange={e => setFrequency(e.target.value as Bill['frequency'])}><option value="monthly">Monthly</option><option value="weekly">Weekly</option></select></label>
          <label>Next due date<input type="date" value={nextDueDate} onChange={e => setNextDueDate(e.target.value)} required /></label>
        </>}
        <label>Account<select value={accountId} onChange={e => setAccountId(e.target.value)}><option value="">No account</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label>Category<select value={categoryId} onChange={e => setCategoryId(e.target.value)}><option value="">No category</option>{categories.filter(c => c.kind === 'expense').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {error && <div className="form-error">{error}</div>}
        <button className="primary" type="submit">{editing ? 'Save changes' : 'Create bill'}</button>
      </form></Modal>}
      <section className="panel">
        {bills.length === 0 ? <EmptyState text="No recurring bills scheduled." /> : <div className="table-wrap"><table><thead><tr><th>Bill</th><th>Next due</th><th>Status</th><th className="right">Amount</th><th /></tr></thead><tbody>{bills.map(bill => <tr key={bill.id}><td><strong>{bill.name}</strong></td><td>{bill.next_due_date}</td><td><span className={`badge ${bill.status ?? 'unpaid'}`}>{bill.status ?? 'unpaid'}</span></td><td className="right negative">{formatMoney(bill.amount)}</td><td className="row-actions"><button className="icon-button" aria-label={`Edit ${bill.name}`} onClick={() => beginEdit(bill)}><Pencil size={15} /></button><button className="secondary" onClick={() => markPaid(bill)}>Mark paid</button><button className="icon-button danger-button" aria-label={`Delete ${bill.name}`} onClick={() => deleteBill(bill)}><Trash2 size={15} /></button></td></tr>)}</tbody></table></div>}
      </section>
    </>
  )
}

function SettingsPage({ user }: { user: User }) {
  const [displayName, setDisplayName] = useState('')
  const [reminderDays, setReminderDays] = useState('3')
  const [billReminders, setBillReminders] = useState(true)
  const [budgetAlerts, setBudgetAlerts] = useState(true)
  const [goalUpdates, setGoalUpdates] = useState(true)
  const [message, setMessage] = useState('')

  useEffect(() => {
    supabase!.from('profiles').select('*').eq('id', user.id).maybeSingle().then(({ data }) => {
      if (data) setDisplayName(data.display_name ?? '')
    })
    supabase!.from('notification_preferences').select('*').eq('user_id', user.id).maybeSingle().then(({ data }) => {
      if (data) {
        setReminderDays(String(data.reminder_days))
        setBillReminders(data.bill_reminders)
        setBudgetAlerts(data.budget_alerts)
        setGoalUpdates(data.goal_updates)
      }
    })
  }, [user.id])

  async function save(event: FormEvent) {
    event.preventDefault()
    const days = Number(reminderDays)
    if (!Number.isInteger(days) || days < 0 || days > 30) { setMessage('Reminder days must be between 0 and 30.'); return }
    const profile = await supabase!.from('profiles').update({ display_name: displayName, currency: 'RWF', timezone: 'Africa/Kigali' }).eq('id', user.id)
    const prefs = await supabase!.from('notification_preferences').upsert({ user_id: user.id, bill_reminders: billReminders, budget_alerts: budgetAlerts, goal_updates: goalUpdates, reminder_days: days })
    setMessage(profile.error?.message ?? prefs.error?.message ?? 'Settings saved.')
  }

  return (
    <>
      <PageHeader title="Settings" subtitle="Account and notification preferences" />
      <section className="settings-grid">
        <form className="panel settings-form" onSubmit={save}>
          <h2>Personal settings</h2>
          <label>Display name<input value={displayName} onChange={e => setDisplayName(e.target.value)} /></label>
          <div className="readonly-row"><span>Currency</span><strong>RWF</strong></div>
          <div className="readonly-row"><span>Timezone</span><strong>Africa/Kigali</strong></div>
          <h2>Notifications</h2>
          <Toggle label="Bill reminders" checked={billReminders} onChange={setBillReminders} />
          <Toggle label="Budget alerts" checked={budgetAlerts} onChange={setBudgetAlerts} />
          <Toggle label="Savings goal updates" checked={goalUpdates} onChange={setGoalUpdates} />
          <label>Reminder lead time (days)<input type="number" min="0" max="30" value={reminderDays} onChange={e => setReminderDays(e.target.value)} /></label>
          {message && <div className="form-success">{message}</div>}
          <button className="primary" type="submit">Save settings</button>
        </form>
      </section>
    </>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="toggle-row"><span>{label}</span><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} /><span className="toggle" /></label>
}

export default App
