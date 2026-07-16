import { isEditable, type EditorSticker } from '@/components/editor/types'
import type { Placement } from '@/lib/layout'
import { imageSig } from '@/lib/stickerize'

export type PublishProgress =
  | { phase: 'upload'; done: number; total: number }
  | { phase: 'save' }
  | { phase: 'done' }

// What ended up in R2 for a sticker, so the editor can persist it and skip the
// re-upload next time.
export type UploadedRef = { key: string; publicUrl: string; sig: string }

// A sticker needs a fresh upload when its processed bytes differ from what R2
// currently holds. Online-only stickers (no local original) can never change,
// so they always reuse their existing key.
const needsUpload = (s: EditorSticker): boolean =>
  isEditable(s) &&
  (!s.remote || s.uploadedSig !== imageSig(s.outline, s.radius))

// Publish flow: upload only the dirty/new WebPs, reuse existing keys for the
// rest, then save the sheet. The server reconciles removed keys out of R2.
export const publishSheet = async (
  options: {
    handle: string
    title?: string
    mode: 'auto' | 'manual'
    fillRatio: number
    gap: number
    seed: number
    bgColor: string
    stickers: EditorSticker[]
    placements: Placement[]
  },
  onProgress?: (p: PublishProgress) => void
): Promise<{ url: string; uploaded: Map<string, UploadedRef> }> => {
  const placementById = new Map(options.placements.map((p) => [p.id, p]))
  const publishable = options.stickers.filter(
    (s) => placementById.has(s.id) && (s.processed || s.remote)
  )
  const total = publishable.filter(needsUpload).length
  let done = 0
  onProgress?.({ phase: 'upload', done, total })

  const uploaded = new Map<string, UploadedRef>()
  const items = []
  for (const sticker of publishable) {
    const place = placementById.get(sticker.id)!
    let ref: UploadedRef
    if (needsUpload(sticker)) {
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
        body: sticker.processed!.blob,
      })
      if (!putRes.ok) throw new Error(`${sticker.name}:上傳失敗`)
      ref = { key, publicUrl, sig: imageSig(sticker.outline, sticker.radius) }
      done += 1
      onProgress?.({ phase: 'upload', done, total })
    } else {
      // Reuse what's already in R2 (unchanged sticker, or online-only).
      ref = {
        key: sticker.remote!.key,
        publicUrl: sticker.remote!.publicUrl,
        sig: sticker.uploadedSig ?? imageSig(sticker.outline, sticker.radius),
      }
    }
    uploaded.set(sticker.id, ref)
    items.push({
      key: ref.key,
      title: sticker.title,
      description: sticker.description,
      url: sticker.url,
      weight: sticker.weight,
      outline: sticker.outline,
      radius: sticker.radius,
      width: sticker.width,
      height: sticker.height,
      cx: place.cx,
      cy: place.cy,
      renderW: place.width,
      renderH: place.height,
      rotation: place.rotation,
    })
  }

  onProgress?.({ phase: 'save' })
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
  onProgress?.({ phase: 'done' })
  const { url } = await saveRes.json()
  return { url, uploaded }
}
