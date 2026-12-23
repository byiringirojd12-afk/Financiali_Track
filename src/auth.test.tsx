// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PasswordRecoveryScreen } from './App'

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
}))

vi.mock('./lib/supabase', () => ({
  supabase: { auth: { updateUser: mocks.updateUser } },
  isSupabaseConfigured: true,
}))

describe('password recovery completion', () => {
  beforeEach(() => {
    mocks.updateUser.mockReset()
  })

  afterEach(cleanup)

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
})
