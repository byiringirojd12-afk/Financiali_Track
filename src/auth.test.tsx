// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import App, { AuthScreen, PasswordRecoveryScreen } from './App'

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  getUser: vi.fn(),
  onAuthStateChange: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
}))

vi.mock('./lib/supabase', () => ({
  supabase: {
    auth: {
      updateUser: mocks.updateUser,
      getUser: mocks.getUser,
      onAuthStateChange: mocks.onAuthStateChange,
      signInWithPassword: mocks.signInWithPassword,
      signUp: mocks.signUp,
      resetPasswordForEmail: mocks.resetPasswordForEmail,
    },
  },
  isSupabaseConfigured: true,
}))

describe('password recovery completion', () => {
  beforeEach(() => {
    Object.values(mocks).forEach(mock => mock.mockReset())
    mocks.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('rejects mismatched passwords without sending an update', () => {
    render(<PasswordRecoveryScreen onComplete={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-password' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }))

    expect(screen.getByRole('alert').textContent).toBe('Passwords do not match.')
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })

  it('updates the password and offers to continue', async () => {
    mocks.updateUser.mockResolvedValue({ error: null })
    const onComplete = vi.fn()
    render(<PasswordRecoveryScreen onComplete={onComplete} />)
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-password' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'new-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }))

    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'new-password' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue to FINTRACK' }))
    expect(onComplete).toHaveBeenCalledOnce()
  })

  it('shows a retry state when session verification never completes', async () => {
    vi.useFakeTimers()
    mocks.getUser.mockReturnValue(new Promise(() => {}))
    render(<App />)

    expect(screen.getByText('Loading FINTRACK...')).toBeTruthy()
    await act(async () => {
      vi.advanceTimersByTime(12_000)
    })

    expect(screen.getByRole('alert').textContent).toContain('taking too long')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(mocks.getUser).toHaveBeenCalledTimes(2)
  })

  it('surfaces retryable session verification failures', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { name: 'AuthRetryableFetchError' } })
    render(<App />)

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
  })

  it('shows sign-in for an ordinary missing session', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { name: 'AuthSessionMissingError' } })
    render(<App />)

    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('confirms that a signup request was submitted when email confirmation is pending', async () => {
    mocks.signUp.mockResolvedValue({ data: { session: null, user: null }, error: null })
    render(<AuthScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'New here? Create account' }))
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Test' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('status')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Check your email')
  })

  it('uses the configured base URL for password recovery redirects', async () => {
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null })
    render(<AuthScreen />)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))

    await waitFor(() => expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith('test@example.com', {
      redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
    }))
  })

  it('clears the sign-in busy state when the network request rejects', async () => {
    mocks.signInWithPassword.mockRejectedValue(new Error('network failure'))
    render(<AuthScreen />)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('Check your connection')
    expect(screen.getByRole('button', { name: 'Sign in' }).hasAttribute('disabled')).toBe(false)
  })

  it('clears the registration busy state when the network request rejects', async () => {
    mocks.signUp.mockRejectedValue(new Error('network failure'))
    render(<AuthScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'New here? Create account' }))
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Test' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create account' }).hasAttribute('disabled')).toBe(false)
  })

  it('shows a retryable error when password reset cannot connect', async () => {
    mocks.resetPasswordForEmail.mockRejectedValue(new Error('network failure'))
    render(<AuthScreen />)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Forgot password?' }).hasAttribute('disabled')).toBe(false)
  })
})
