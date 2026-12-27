import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import './App.css'

export type User = NonNullable<Awaited<ReturnType<NonNullable<typeof supabase>['auth']['getUser']>>['data']['user']>

const AuthenticatedApp = lazy(() => import('./AuthenticatedApp'))
const AUTH_INITIALIZATION_TIMEOUT_MS = 12_000

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [authNotice, setAuthNotice] = useState('')
  const [authInitializationError, setAuthInitializationError] = useState('')
  const [authRetryKey, setAuthRetryKey] = useState(0)

  useEffect(() => {
    if (!supabase) {
      return
    }
    let active = true
    let settled = false
    const timeout = window.setTimeout(() => {
      if (!active || settled) return
      settled = true
      setAuthInitializationError('Connecting to FINTRACK is taking too long. Check your connection and retry.')
      setLoading(false)
    }, AUTH_INITIALIZATION_TIMEOUT_MS)
    supabase.auth.getUser().then(({ data, error }) => {
      if (!active || settled) return
      settled = true
      window.clearTimeout(timeout)
      if (error && error.name !== 'AuthSessionMissingError') {
        setAuthInitializationError('FINTRACK could not verify your session. Check your connection and retry.')
      } else {
        setUser(data.user)
        setAuthInitializationError('')
      }
      setLoading(false)
    }).catch(() => {
      if (!active || settled) return
      settled = true
      window.clearTimeout(timeout)
      setAuthInitializationError('FINTRACK could not verify your session. Check your connection and retry.')
      setLoading(false)
    })
    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
    })
    return () => {
      active = false
      window.clearTimeout(timeout)
      subscription.subscription.unsubscribe()
    }
  }, [authRetryKey])

  if (!isSupabaseConfigured) {
    return <SetupScreen />
  }
  if (passwordRecovery) {
    return <PasswordRecoveryScreen onComplete={() => setPasswordRecovery(false)} />
  }
  if (authInitializationError) {
    return (
      <main className="setup">
        <div className="brand-mark">F</div>
        <h1>Connection problem</h1>
        <p className="form-error" role="alert">{authInitializationError}</p>
        <button className="primary" onClick={() => {
          setAuthInitializationError('')
          setLoading(true)
          setAuthRetryKey(key => key + 1)
        }}>Retry</button>
      </main>
    )
  }
  if (loading) return <div className="loading">Loading FINTRACK...</div>
  if (!user) return <AuthScreen notice={authNotice} />
  return <Suspense fallback={<div className="loading">Loading FINTRACK...</div>}><AuthenticatedApp user={user} onSignOutNotice={setAuthNotice} /></Suspense>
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

export function AuthScreen({ notice = '' }: { notice?: string }) {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)
  const [resetSent, setResetSent] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      const result = mode === 'sign-in'
        ? await supabase!.auth.signInWithPassword({ email, password })
        : await supabase!.auth.signUp({
            email,
            password,
            options: { data: { display_name: name } },
          })
      if (result.error) setError(result.error.message)
      else if (mode === 'sign-up' && !result.data.session) {
        setSuccess('Account request submitted. Check your email for confirmation or next steps.')
      }
    } catch {
      setError('Could not connect. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function resetPassword() {
    if (!email) { setError('Enter your email first.'); return }
    setBusy(true)
    setError('')
    try {
      const { error } = await supabase!.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
      })
      setResetSent(!error)
      if (error) setError(error.message)
    } catch {
      setError('Could not connect. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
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
          <label>Email<input type="email" value={email} onChange={e => { setEmail(e.target.value); setSuccess('') }} required /></label>
          <label>Password<input type="password" value={password} onChange={e => { setPassword(e.target.value); setSuccess('') }} minLength={8} required /></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          {success && <div className="form-success" role="status">{success}</div>}
          <button className="primary" disabled={busy}>{busy ? 'Please wait...' : mode === 'sign-in' ? 'Sign in' : 'Create account'}</button>
        </form>
        <button className="link-button" onClick={() => { setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in'); setError(''); setSuccess('') }}>
          {mode === 'sign-in' ? 'New here? Create account' : 'Already have an account? Sign in'}
        </button>
        {mode === 'sign-in' && <button className="link-button" onClick={resetPassword} disabled={busy}>Forgot password?</button>}
        {resetSent && <div className="form-success">Password reset instructions sent.</div>}
      </section>
    </main>
  )
}

export default App
