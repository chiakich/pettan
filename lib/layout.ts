// Word-cloud style sticker packing (à la d3-cloud): rasterise each sticker
// into a coarse alpha mask (rotation baked in), then walk it along an
// Archimedean spiral from the centre until it finds a spot that doesn't
// collide with the board bitmap. Colliding with real pixel shapes lets
// concave stickers interlock tightly, which circle packing can't do.
//
// Browser-only (uses canvas). Ported from chiaki.ch's StickerSheet.

export type LayoutItem = {
  id: string
  image: CanvasImageSource
  // Intrinsic pixel size of `image` (ImageBitmap/HTMLImageElement dims).
  width: number
  height: number
  // Relative area weight (unitless). Bigger = larger on screen.
  weight: number
  // User-controlled rotation in degrees; baked into the collision mask.
  rotation: number
}

export type LayoutOptions = {
  width: number
  height: number
  // Fraction of the container area the stickers should collectively cover.
  fillRatio?: number
  // Minimum clear space between two stickers' visible edges, in pixels.
  gap?: number
  // Board cell size in css px. Smaller = tighter packing, slower layout.
  cell?: number
  seed?: number
}

export type Placement = {
  id: string
  cx: number
  cy: number
  // On-screen render size of the sticker image.
  width: number
  height: number
  rotation: number
}

// When some sticker can't be placed, scale everything down and repack.
const SHRINK_STEP = 0.93
const MAX_ATTEMPTS = 8
const ALPHA_THRESHOLD = 25
// A sparse sheet (e.g. a single sticker) would otherwise blow one sticker up
// to cover fillRatio of the whole board; cap the largest footprint instead.
const MAX_BOX_FRACTION = 0.42

// Small, fast, deterministic PRNG so a given seed always yields one layout.
const mulberry32 = (seed: number) => {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const dilate = (grid: Uint8Array, w: number, h: number, r: number) => {
  let src = grid
  for (let pass = 0; pass < r; pass++) {
    const out = new Uint8Array(src)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!src[y * w + x]) continue
        if (x > 0) out[y * w + x - 1] = 1
        if (x < w - 1) out[y * w + x + 1] = 1
        if (y > 0) out[(y - 1) * w + x] = 1
        if (y < h - 1) out[(y + 1) * w + x] = 1
      }
    }
    src = out
  }
  return src
}

// A sticker's rasterised footprint at board resolution, rotation baked in.
// xs/ys list only the set cells so collision tests skip transparent areas.
type Mask = { w: number; h: number; xs: Int16Array; ys: Int16Array }

const buildMask = (
  item: LayoutItem,
  drawW: number,
  drawH: number,
  rotationDeg: number,
  gap: number,
  cell: number
): Mask | null => {
  const rad = (rotationDeg * Math.PI) / 180
  const cos = Math.abs(Math.cos(rad))
  const sin = Math.abs(Math.sin(rad))
  // Pad by the gap so dilation has room to grow into.
  const w = Math.max(1, Math.ceil((drawW * cos + drawH * sin + gap * 2) / cell))
  const h = Math.max(1, Math.ceil((drawW * sin + drawH * cos + gap * 2) / cell))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.translate(w / 2, h / 2)
  ctx.rotate(rad)
  // Uniform scale commutes with the rotation above.
  ctx.scale(1 / cell, 1 / cell)
  ctx.drawImage(item.image, -drawW / 2, -drawH / 2, drawW, drawH)

  const data = ctx.getImageData(0, 0, w, h).data
  let grid: Uint8Array = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++)
    grid[i] = data[i * 4 + 3] > ALPHA_THRESHOLD ? 1 : 0
  grid = dilate(grid, w, h, Math.round(gap / cell))

  let count = 0
  for (let i = 0; i < w * h; i++) if (grid[i]) count++
  // An empty mask would let the sticker land anywhere; block its bounds.
  if (count === 0) {
    grid.fill(1)
    count = w * h
  }
  const xs = new Int16Array(count)
  const ys = new Int16Array(count)
  let n = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (grid[y * w + x]) {
        xs[n] = x
        ys[n] = y
        n++
      }
    }
  }
  return { w, h, xs, ys }
}

const fits = (
  mask: Mask,
  board: Uint8Array,
  bw: number,
  bx: number,
  by: number
) => {
  for (let i = 0; i < mask.xs.length; i++) {
    if (board[(by + mask.ys[i]) * bw + bx + mask.xs[i]]) return false
  }
  return true
}

const stamp = (
  mask: Mask,
  board: Uint8Array,
  bw: number,
  bx: number,
  by: number
) => {
  for (let i = 0; i < mask.xs.length; i++) {
    board[(by + mask.ys[i]) * bw + bx + mask.xs[i]] = 1
  }
}

// Walk an Archimedean spiral out from the board centre and return the first
// free position. The spiral is stretched horizontally so landscape
// containers fill sideways instead of leaving dead side margins.
const placeMask = (
  mask: Mask,
  board: Uint8Array,
  bw: number,
  bh: number,
  phase: number,
  aspect: number
) => {
  const maxR = Math.hypot(bw, bh) / 2
  let theta = 0
  while (true) {
    const r = 0.5 * theta
    if (r > maxR) return null
    const bx = Math.round(
      bw / 2 + Math.cos(theta + phase) * r * aspect - mask.w / 2
    )
    const by = Math.round(bh / 2 + Math.sin(theta + phase) * r - mask.h / 2)
    // Step roughly 1.5 cells along the arc per iteration.
    theta += Math.min(0.5, 1.5 / Math.max(r, 1))
    if (bx < 0 || by < 0 || bx + mask.w > bw || by + mask.h > bh) continue
    if (fits(mask, board, bw, bx, by)) return { bx, by }
  }
}

export const computeLayout = (
  items: LayoutItem[],
  options: LayoutOptions
): Placement[] => {
  const {
    width,
    height,
    fillRatio = 0.55,
    gap = 4,
    cell = 2,
    seed = 1,
  } = options
  if (items.length === 0) return []

  const rand = mulberry32(seed)
  const phases = items.map(() => rand() * Math.PI * 2)

  const margin = Math.min(width, height) * 0.04
  const usableW = Math.max(1, width - margin * 2)
  const usableH = Math.max(1, height - margin * 2)
  const ellipseAspect = Math.min(1.5, Math.max(1, (width / height) * 0.75))

  // One scale unit so total sticker area ≈ fillRatio of the usable area.
  // Each sticker gets a bounding square of edge unit·√weight, and its image
  // is fitted inside preserving aspect ratio.
  const sumWeight = items.reduce((acc, s) => acc + s.weight, 0)
  let unit = Math.sqrt((fillRatio * usableW * usableH) / sumWeight)
  // With very few stickers the area budget would blow a single sticker up to
  // fill the board; cap the largest sticker's edge instead.
  const maxWeight = items.reduce((acc, s) => Math.max(acc, s.weight), 1)
  const maxEdge = Math.min(usableW, usableH) * 0.42
  unit = Math.min(unit, maxEdge / Math.sqrt(maxWeight))

  // Large to small: big stickers claim space near the centre and small ones
  // fill the notches left between them.
  const order = items.map((_, i) => i)
  order.sort((a, b) => items[b].weight - items[a].weight || a - b)

  const bw = Math.ceil(usableW / cell)
  const bh = Math.ceil(usableH / cell)

  let attempt = 0
  while (true) {
    const board = new Uint8Array(bw * bh)
    const placements = new Array<Placement | null>(items.length).fill(null)
    let ok = true
    for (const index of order) {
      const item = items[index]
      const box = unit * Math.sqrt(item.weight)
      const scale = box / Math.max(item.width, item.height)
      const drawW = item.width * scale
      const drawH = item.height * scale
      const mask = buildMask(item, drawW, drawH, item.rotation, gap, cell)
      const spot =
        mask && placeMask(mask, board, bw, bh, phases[index], ellipseAspect)
      if (!mask || !spot) {
        ok = false
        continue
      }
      stamp(mask, board, bw, spot.bx, spot.by)
      placements[index] = {
        id: item.id,
        cx: margin + (spot.bx + mask.w / 2) * cell,
        cy: margin + (spot.by + mask.h / 2) * cell,
        width: drawW,
        height: drawH,
        rotation: item.rotation,
      }
    }
    if (ok || attempt >= MAX_ATTEMPTS - 1) {
      // Only a pathologically small container reaches this fallback: stack
      // anything unplaced at the centre so nothing disappears.
      return items.map((item, i) => {
        if (placements[i]) return placements[i]
        const box = unit * Math.sqrt(item.weight)
        const scale = box / Math.max(item.width, item.height)
        return {
          id: item.id,
          cx: width / 2,
          cy: height / 2,
          width: item.width * scale,
          height: item.height * scale,
          rotation: item.rotation,
        }
      })
    }
    unit *= SHRINK_STEP
    attempt++
  }
}
