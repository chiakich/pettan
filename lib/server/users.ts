import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'

export const getUsername = async (userId: string): Promise<string | null> => {
  const row = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { username: true },
  })
  return row?.username ?? null
}

export const isUsernameTaken = async (username: string): Promise<boolean> => {
  const row = await db.query.users.findFirst({
    where: eq(users.username, username),
    columns: { id: true },
  })
  return Boolean(row)
}

// Claims a username for the user. Usernames are set once; the DB unique
// constraint is the final arbiter against a race between two sign-ups.
export const setUsername = async (
  userId: string,
  username: string
): Promise<{ ok: true } | { error: 'taken' | 'already-set' }> => {
  const current = await getUsername(userId)
  if (current) return { error: 'already-set' }
  if (await isUsernameTaken(username)) return { error: 'taken' }
  try {
    await db.update(users).set({ username }).where(eq(users.id, userId))
    return { ok: true }
  } catch {
    // Unique-constraint violation from a concurrent claim.
    return { error: 'taken' }
  }
}
