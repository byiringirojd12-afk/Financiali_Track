import { describe, expect, it, vi } from 'vitest'
import { signOutWithLocalFallback, type SignOut } from './auth'

describe('signOutWithLocalFallback', () => {
  it('uses the global sign-out when server revocation succeeds', async () => {
    const signOut = vi.fn<SignOut>().mockResolvedValue({ error: null })

    await expect(signOutWithLocalFallback(signOut)).resolves.toEqual({
      error: null,
      remoteRevocationFailed: false,
    })
    expect(signOut).toHaveBeenCalledOnce()
    expect(signOut).toHaveBeenCalledWith()
  })

  it('clears the local session and reports failed remote revocation', async () => {
    const signOut = vi.fn<SignOut>()
      .mockResolvedValueOnce({ error: new Error('network unavailable') })
      .mockResolvedValueOnce({ error: null })

    await expect(signOutWithLocalFallback(signOut)).resolves.toEqual({
      error: null,
      remoteRevocationFailed: true,
    })
    expect(signOut).toHaveBeenNthCalledWith(2, { scope: 'local' })
  })

  it('surfaces failure when local sign-out also fails', async () => {
    const localError = new Error('local sign-out failed')
    const signOut = vi.fn<SignOut>()
      .mockResolvedValueOnce({ error: new Error('network unavailable') })
      .mockResolvedValueOnce({ error: localError })

    await expect(signOutWithLocalFallback(signOut)).resolves.toEqual({
      error: localError,
      remoteRevocationFailed: true,
    })
  })
})
