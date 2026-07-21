import { isLocalMode } from './env'
import { getUsername } from './users'

// Auth is only wired when its env vars exist at runtime (fly), never in local
// mode. Pages use this to decide between the login flow and the dev editor.
export const authConfigured = (): boolean =>
  !isLocalMode() &&
  Boolean(process.env.AUTH_SECRET && process.env.AUTH_GOOGLE_ID)

export type Viewer =
  | { mode: 'local' }
  | { mode: 'guest' }
  | {
      mode: 'user'
      userId: string
      username: string | null
      name: string | null
      image: string | null
    }

export const getViewer = async (): Promise<Viewer> => {
  if (!authConfigured()) return { mode: 'local' }
  const { auth } = await import('@/auth')
  const session = await auth()
  if (!session?.user?.id) return { mode: 'guest' }
  const username = await getUsername(session.user.id).catch(() => null)
  return {
    mode: 'user',
    userId: session.user.id,
    username,
    name: session.user.name ?? null,
    image: session.user.image ?? null,
  }
}
