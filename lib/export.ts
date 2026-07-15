import type { Placement } from '@/lib/layout'
import { ARTBOARD_W, ARTBOARD_H } from '@/lib/constants'

// Composite the placed stickers onto one canvas and return it as a blob.
// Rendered at 2× the artboard for crisp sharing/OG use.
export const renderSheetImage = async (
  placements: Placement[],
  imageById: Map<string, HTMLImageElement>,
  options: { background?: string | null; scale?: number; type?: string } = {}
): Promise<Blob> => {
  const { background = '#1A1B1D', scale = 2, type = 'image/png' } = options
  const canvas = document.createElement('canvas')
  canvas.width = ARTBOARD_W * scale
  canvas.height = ARTBOARD_H * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 2d context unavailable')

  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  for (const place of placements) {
    const img = imageById.get(place.id)
    if (!img) continue
    ctx.save()
    ctx.translate(place.cx * scale, place.cy * scale)
    ctx.rotate((place.rotation * Math.PI) / 180)
    ctx.drawImage(
      img,
      (-place.width / 2) * scale,
      (-place.height / 2) * scale,
      place.width * scale,
      place.height * scale
    )
    ctx.restore()
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('toBlob failed'))),
      type,
      0.92
    )
  })
}

export const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
