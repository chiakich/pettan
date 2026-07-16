import { auth } from '@/auth'
import { ARTBOARD_W, ARTBOARD_H } from '@/lib/constants'
import { validateHandle } from '@/lib/handle'
import { isLocalMode } from '@/lib/server/env'
import { deleteR2Objects, r2PublicUrl } from '@/lib/server/r2'
import { saveSheetToDb, type SheetInput } from '@/lib/server/sheets'
import {
  deleteBlobs,
  getSheet,
  saveSheet,
  type StoredSticker,
} from '@/lib/server/store'
import { getUsername } from '@/lib/server/users'

const KEY_PATTERN = /^stickers\/[a-zA-Z0-9/_-]+\.webp$/
const MAX_STICKERS = 100

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

// Validates the payload and returns a storage-agnostic sheet input; the
// sticker publicUrl is derived server-side and never trusted from clients.
const parseBody = (
  body: unknown,
  publicUrlForKey: (key: string) => string
): { input: SheetInput } | { error: string } => {
  if (!body || typeof body !== 'object') return { error: 'invalid payload' }
  const { handle, title, mode, fillRatio, gap, seed, bgColor, stickers } =
    body as Record<string, unknown>

  const validHandle = validateHandle(handle)
  if (!validHandle) {
    return { error: '網址名稱只能用小寫英數與 -,2–31 字' }
  }
  if (!Array.isArray(stickers) || stickers.length === 0) {
    return { error: '至少要有一張貼紙' }
  }
  if (stickers.length > MAX_STICKERS) {
    return { error: '貼紙太多了' }
  }

  const parsed: Array<Omit<StoredSticker, 'id'>> = []
  for (const raw of stickers) {
    const s = raw as Record<string, unknown>
    if (
      typeof s.key !== 'string' ||
      !KEY_PATTERN.test(s.key) ||
      ![
        s.weight,
        s.radius,
        s.width,
        s.height,
        s.cx,
        s.cy,
        s.renderW,
        s.renderH,
        s.rotation,
      ].every(isFiniteNumber)
    ) {
      return { error: 'invalid sticker' }
    }
    const link = typeof s.url === 'string' ? s.url.trim().slice(0, 500) : ''
    if (link !== '' && !/^https?:\/\//.test(link)) {
      return { error: '貼紙連結必須是 http(s) 網址' }
    }
    parsed.push({
      key: s.key,
      publicUrl: publicUrlForKey(s.key),
      title: typeof s.title === 'string' ? s.title.slice(0, 120) : '',
      description:
        typeof s.description === 'string' ? s.description.slice(0, 1000) : '',
      url: link,
      weight: s.weight as number,
      outline: Boolean(s.outline),
      radius: s.radius as number,
      width: s.width as number,
      height: s.height as number,
      cx: Math.max(0, Math.min(ARTBOARD_W, s.cx as number)),
      cy: Math.max(0, Math.min(ARTBOARD_H, s.cy as number)),
      renderW: s.renderW as number,
      renderH: s.renderH as number,
      rotation: s.rotation as number,
    })
  }

  return {
    input: {
      handle: validHandle,
      title: typeof title === 'string' ? title.slice(0, 120) : validHandle,
      mode: mode === 'manual' ? 'manual' : 'auto',
      fillRatio: isFiniteNumber(fillRatio) ? fillRatio : 0.55,
      gap: isFiniteNumber(gap) ? gap : 4,
      seed: isFiniteNumber(seed) ? seed : 1,
      bgColor:
        typeof bgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(bgColor)
          ? bgColor
          : '#000000',
      stickers: parsed,
    },
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)

  if (isLocalMode()) {
    const result = parseBody(body, (key) => `/api/dev-blob/${key}`)
    if ('error' in result) {
      return Response.json({ error: result.error }, { status: 400 })
    }
    // Reconcile: drop blob files for stickers removed since the last publish.
    const previous = await getSheet(result.input.handle)
    const nextKeys = new Set(result.input.stickers.map((s) => s.key))
    const removedKeys = (previous?.stickers ?? [])
      .map((s) => s.key)
      .filter((k) => !nextKeys.has(k))
    await saveSheet({
      id: previous?.id ?? crypto.randomUUID(),
      userId: 'dev',
      updatedAt: new Date().toISOString(),
      ...result.input,
      stickers: result.input.stickers.map((s) => ({
        ...s,
        id: crypto.randomUUID(),
      })),
    })
    await deleteBlobs(removedKeys)
    return Response.json({ url: `/${result.input.handle}` })
  }

  const session = await auth()
  if (!session?.user?.id) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  if (!process.env.R2_PUBLIC_URL) {
    return Response.json({ error: 'storage not configured' }, { status: 503 })
  }
  // The URL slug is the user's username, not client input: one sheet per user.
  const username = await getUsername(session.user.id)
  if (!username) {
    return Response.json({ error: '請先設定你的網址名稱' }, { status: 400 })
  }
  const result = parseBody(
    { ...(body as object), handle: username },
    (key) => r2PublicUrl(key) ?? ''
  )
  if ('error' in result) {
    return Response.json({ error: result.error }, { status: 400 })
  }
  const saved = await saveSheetToDb(session.user.id, result.input)
  if ('error' in saved) {
    return Response.json(
      { error: '這個網址名稱已經被使用了' },
      { status: 409 }
    )
  }
  await deleteR2Objects(saved.removedKeys)
  return Response.json({ url: `/${result.input.handle}` })
}
