import type { EditorSticker } from '@/components/editor/types'
import type { Placement } from '@/lib/layout'

// Publish flow, identical against the local mock and (later) R2 + TiDB:
// ask /api/upload where to PUT each processed WebP, upload it there, then
// save the sheet metadata with baked placements.
export const publishSheet = async (options: {
  handle: string
  title?: string
  mode: 'auto' | 'manual'
  fillRatio: number
  gap: number
  seed: number
  bgColor: string
  stickers: EditorSticker[]
  placements: Placement[]
}): Promise<{ url: string }> => {
  const placementById = new Map(options.placements.map((p) => [p.id, p]))
  const items = []
  for (const sticker of options.stickers) {
    const place = placementById.get(sticker.id)
    if (!sticker.processed || !place) continue
    const metaRes = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentType: 'image/webp' }),
    })
    if (!metaRes.ok) throw new Error('無法取得上傳位置')
    const { key, uploadUrl, publicUrl } = await metaRes.json()
    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/webp' },
      body: sticker.processed.blob,
    })
    if (!putRes.ok) throw new Error(`${sticker.name}:上傳失敗`)
    items.push({
      key,
      publicUrl,
      title: sticker.title,
      description: sticker.description,
      url: sticker.url,
      weight: sticker.weight,
      outline: sticker.outline,
      radius: sticker.radius,
      width: sticker.processed.width,
      height: sticker.processed.height,
      cx: place.cx,
      cy: place.cy,
      renderW: place.width,
      renderH: place.height,
      rotation: place.rotation,
    })
  }

  const saveRes = await fetch('/api/sheet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      handle: options.handle,
      title: options.title ?? options.handle,
      mode: options.mode,
      fillRatio: options.fillRatio,
      gap: options.gap,
      seed: options.seed,
      bgColor: options.bgColor,
      stickers: items,
    }),
  })
  if (!saveRes.ok) {
    const err = await saveRes.json().catch(() => null)
    throw new Error(err?.error ?? '儲存失敗')
  }
  return saveRes.json()
}
