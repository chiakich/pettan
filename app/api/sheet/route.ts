import { isLocalMode } from '@/lib/server/env'
import { saveSheet, type StoredSticker } from '@/lib/server/store'
import { ARTBOARD_W, ARTBOARD_H } from '@/lib/constants'

const HANDLE_PATTERN = /^[a-z0-9][a-z0-9-]{1,30}$/
const RESERVED_HANDLES = new Set(['me', 'api', 'admin', 'assets', 'static'])
const MAX_STICKERS = 100

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

export async function POST(request: Request) {
  // TiDB-backed implementation lands when we go live; the payload shape is
  // final so the client won't change.
  if (!isLocalMode()) {
    return Response.json({ error: 'not implemented yet' }, { status: 501 })
  }

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'invalid payload' }, { status: 400 })
  }
  const { handle, title, mode, fillRatio, gap, seed, bgColor, stickers } =
    body as {
      handle?: string
      title?: string
      mode?: string
      fillRatio?: number
      gap?: number
      seed?: number
      bgColor?: string
      stickers?: unknown[]
    }

  if (typeof handle !== 'string' || !HANDLE_PATTERN.test(handle)) {
    return Response.json(
      { error: '網址名稱只能用小寫英數與 -,2–31 字' },
      { status: 400 }
    )
  }
  if (RESERVED_HANDLES.has(handle)) {
    return Response.json({ error: '這個名稱被保留了' }, { status: 400 })
  }
  if (!Array.isArray(stickers) || stickers.length === 0) {
    return Response.json({ error: '至少要有一張貼紙' }, { status: 400 })
  }
  if (stickers.length > MAX_STICKERS) {
    return Response.json({ error: '貼紙太多了' }, { status: 400 })
  }

  const parsed: StoredSticker[] = []
  for (const raw of stickers) {
    const s = raw as Record<string, unknown>
    if (
      typeof s.key !== 'string' ||
      typeof s.publicUrl !== 'string' ||
      ![s.weight, s.radius, s.width, s.height, s.cx, s.cy, s.renderW, s.renderH, s.rotation].every(
        isFiniteNumber
      )
    ) {
      return Response.json({ error: 'invalid sticker' }, { status: 400 })
    }
    const link = typeof s.url === 'string' ? s.url.trim().slice(0, 500) : ''
    if (link !== '' && !/^https?:\/\//.test(link)) {
      return Response.json(
        { error: '貼紙連結必須是 http(s) 網址' },
        { status: 400 }
      )
    }
    parsed.push({
      id: crypto.randomUUID(),
      key: s.key,
      publicUrl: s.publicUrl,
      title: typeof s.title === 'string' ? s.title.slice(0, 120) : '',
      url: link,
      description:
        typeof s.description === 'string' ? s.description.slice(0, 1000) : '',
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

  await saveSheet({
    id: crypto.randomUUID(),
    userId: 'dev',
    handle,
    title: typeof title === 'string' ? title.slice(0, 120) : handle,
    mode: mode === 'manual' ? 'manual' : 'auto',
    fillRatio: isFiniteNumber(fillRatio) ? fillRatio : 0.55,
    gap: isFiniteNumber(gap) ? gap : 4,
    seed: isFiniteNumber(seed) ? seed : 1,
    bgColor:
      typeof bgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(bgColor)
        ? bgColor
        : '#000000',
    updatedAt: new Date().toISOString(),
    stickers: parsed,
  })

  return Response.json({ url: `/${handle}` })
}
