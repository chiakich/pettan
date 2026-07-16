import { auth } from '@/auth'
import { validateHandle } from '@/lib/handle'
import { isLocalMode } from '@/lib/server/env'
import { getUsername, isUsernameTaken, setUsername } from '@/lib/server/users'

// GET /api/username?u=foo — availability check for the onboarding form.
export async function GET(request: Request) {
  if (isLocalMode()) return Response.json({ available: true, valid: true })
  const raw = new URL(request.url).searchParams.get('u') ?? ''
  const handle = validateHandle(raw)
  if (!handle) return Response.json({ valid: false, available: false })
  return Response.json({ valid: true, available: !(await isUsernameTaken(handle)) })
}

// POST /api/username { username } — claim it once, at first login.
export async function POST(request: Request) {
  if (isLocalMode()) return Response.json({ ok: true })
  const session = await auth()
  if (!session?.user?.id) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const body = await request.json().catch(() => null)
  const handle = validateHandle((body as { username?: unknown })?.username)
  if (!handle) {
    return Response.json({ error: '網址名稱格式不符' }, { status: 400 })
  }
  const existing = await getUsername(session.user.id)
  if (existing) {
    return Response.json({ ok: true, username: existing })
  }
  const result = await setUsername(session.user.id, handle)
  if ('error' in result) {
    return Response.json({ error: '這個名稱已經被使用了' }, { status: 409 })
  }
  return Response.json({ ok: true, username: handle })
}
