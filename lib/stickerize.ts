// Client-side sticker preparation: trim transparent borders, optionally
// round the corners, bake a white die-cut outline, and cap the resolution.
// Everything happens in the browser before upload, so the server never does
// image work. Output is always WebP.

export type StickerSettings = {
  outline: boolean
  // Corner radius as a fraction of the shorter edge (0–0.5; 0.5 = capsule).
  radius: number
}

export type ProcessedSticker = {
  blob: Blob
  url: string
  width: number
  height: number
}

// Signature of the bytes a set of settings produces. When it differs from
// what was last uploaded, the sticker is dirty and must be re-uploaded.
export const imageSig = (outline: boolean, radius: number) =>
  `${outline ? 1 : 0}:${radius}`

export const MAX_FILE_BYTES = 15 * 1024 * 1024
const MAX_DIMENSION = 1024
const ALPHA_THRESHOLD = 8

const makeCanvas = (w: number, h: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w))
  canvas.height = Math.max(1, Math.round(h))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 2d context unavailable')
  return { canvas, ctx }
}

const roundedRectPath = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  r: number
) => {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(radius, 0)
  ctx.arcTo(w, 0, w, h, radius)
  ctx.arcTo(w, h, 0, h, radius)
  ctx.arcTo(0, h, 0, 0, radius)
  ctx.arcTo(0, 0, w, 0, radius)
  ctx.closePath()
}

const findAlphaBounds = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
) => {
  const data = ctx.getImageData(0, 0, w, h).data
  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  let transparent = false
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > ALPHA_THRESHOLD) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      } else {
        transparent = true
      }
    }
  }
  if (maxX < 0) return null
  return { minX, minY, maxX, maxY, hasAlpha: transparent }
}

// Stamp the white silhouette around a ring of offsets. 32 directions at the
// full radius plus an inner ring gives a visually smooth die-cut edge.
const drawOutline = (
  target: CanvasRenderingContext2D,
  silhouette: HTMLCanvasElement,
  ox: number,
  oy: number,
  radius: number
) => {
  for (const r of [radius, radius * 0.6]) {
    for (let step = 0; step < 32; step++) {
      const angle = (step / 32) * Math.PI * 2
      target.drawImage(
        silhouette,
        ox + Math.cos(angle) * r,
        oy + Math.sin(angle) * r
      )
    }
  }
}

export const processSticker = async (
  source: Blob,
  settings: StickerSettings
): Promise<ProcessedSticker> => {
  if (source.size > MAX_FILE_BYTES) {
    throw new Error('file too large')
  }
  const bitmap = await createImageBitmap(source)
  const downscale = Math.min(
    1,
    MAX_DIMENSION / Math.max(bitmap.width, bitmap.height)
  )
  const w = Math.round(bitmap.width * downscale)
  const h = Math.round(bitmap.height * downscale)

  const { canvas: base, ctx: baseCtx } = makeCanvas(w, h)
  baseCtx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()

  const bounds = findAlphaBounds(baseCtx, w, h)
  if (!bounds) throw new Error('image is fully transparent')

  const cropW = bounds.maxX - bounds.minX + 1
  const cropH = bounds.maxY - bounds.minY + 1
  const { canvas: cropped, ctx: croppedCtx } = makeCanvas(cropW, cropH)
  if (settings.radius > 0) {
    roundedRectPath(
      croppedCtx,
      cropW,
      cropH,
      Math.min(cropW, cropH) * Math.min(0.5, settings.radius)
    )
    croppedCtx.clip()
  }
  croppedCtx.drawImage(
    base,
    bounds.minX,
    bounds.minY,
    cropW,
    cropH,
    0,
    0,
    cropW,
    cropH
  )

  // Opaque photos get a white frame too — that's what a printed photo
  // sticker looks like, and it keeps the outline switch honest for JPGs.
  let result = cropped
  if (settings.outline) {
    const outlineR = Math.max(3, Math.round(Math.max(cropW, cropH) * 0.03))
    const { canvas: silhouette, ctx: silhouetteCtx } = makeCanvas(cropW, cropH)
    silhouetteCtx.drawImage(cropped, 0, 0)
    silhouetteCtx.globalCompositeOperation = 'source-in'
    silhouetteCtx.fillStyle = '#fff'
    silhouetteCtx.fillRect(0, 0, cropW, cropH)

    const pad = outlineR + 1
    const { canvas: outlined, ctx: outlinedCtx } = makeCanvas(
      cropW + pad * 2,
      cropH + pad * 2
    )
    drawOutline(outlinedCtx, silhouette, pad, pad, outlineR)
    outlinedCtx.drawImage(cropped, pad, pad)
    result = outlined
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    result.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('toBlob failed'))),
      'image/webp',
      0.9
    )
  })
  return {
    blob,
    url: URL.createObjectURL(blob),
    width: result.width,
    height: result.height,
  }
}
