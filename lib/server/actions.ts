'use server'

export const logout = async () => {
  const { signOut } = await import('@/auth')
  await signOut({ redirectTo: '/' })
}
