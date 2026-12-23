export type SignOut = (options?: { scope?: 'global' | 'local' | 'others' }) => Promise<{ error: unknown | null }>

export async function signOutWithLocalFallback(signOut: SignOut) {
  let remoteRevocationFailed = false

  try {
    const { error } = await signOut()
    if (!error) return { error: null, remoteRevocationFailed }
    remoteRevocationFailed = true
  } catch {
    remoteRevocationFailed = true
  }

  try {
    const { error } = await signOut({ scope: 'local' })
    return { error, remoteRevocationFailed }
  } catch (error) {
    return { error, remoteRevocationFailed }
  }
}
