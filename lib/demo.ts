// Canvas-generated sample images so the editor can be tried without hunting
// for files. Returns raw blobs; the editor runs them through the same
// processing pipeline as real uploads.

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void

const star =
  (points: number, color: string): Painter =>
  (ctx, w, h) => {
    const cx = w / 2
    const cy = h / 2
    const outer = Math.min(w, h) * 0.48
    const inner = outer * 0.5
    ctx.beginPath()
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outer : inner
      const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    }
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }

const heart =
  (color: string): Painter =>
  (ctx, w, h) => {
    const s = Math.min(w, h)
    ctx.save()
    ctx.translate(w / 2, h / 2 + s * 0.06)
    ctx.scale(s / 32, s / 32)
    ctx.beginPath()
    ctx.moveTo(0, 10)
    ctx.bezierCurveTo(-16, -2, -9, -16, 0, -8)
    ctx.bezierCurveTo(9, -16, 16, -2, 0, 10)
    ctx.fillStyle = color
    ctx.fill()
    ctx.restore()
  }

const blob =
  (color: string, lobes: number): Painter =>
  (ctx, w, h) => {
    const cx = w / 2
    const cy = h / 2
    const base = Math.min(w, h) * 0.4
    ctx.beginPath()
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2
      const r = base * (1 + 0.18 * Math.sin(a * lobes))
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    }
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }

const wordmark =
  (text: string, bg: string, fg: string): Painter =>
  (ctx, w, h) => {
    const r = h * 0.3
    ctx.beginPath()
    ctx.roundRect(4, h * 0.2, w - 8, h * 0.6, r)
    ctx.fillStyle = bg
    ctx.fill()
    ctx.fillStyle = fg
    ctx.font = `bold ${h * 0.32}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, w / 2, h / 2)
  }

const badge =
  (text: string, bg: string): Painter =>
  (ctx, w, h) => {
    const cx = w / 2
    const cy = h / 2
    const r = Math.min(w, h) * 0.46
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fillStyle = bg
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.font = `bold ${r * 0.8}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, cx, cy)
  }

// A flat photo-like rectangle to exercise the rounded-corner setting.
const photo =
  (colorA: string, colorB: string): Painter =>
  (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, w, h)
    gradient.addColorStop(0, colorA)
    gradient.addColorStop(1, colorB)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.beginPath()
    ctx.arc(w * 0.72, h * 0.3, Math.min(w, h) * 0.12, 0, Math.PI * 2)
    ctx.fill()
  }

const specs: Array<{ name: string; w: number; h: number; weight: number; paint: Painter }> = [
  { name: 'star', w: 240, h: 240, weight: 160, paint: star(5, '#f59e0b') },
  { name: 'heart', w: 240, h: 240, weight: 120, paint: heart('#f43f5e') },
  { name: 'blob-mint', w: 260, h: 240, weight: 180, paint: blob('#34d399', 5) },
  { name: 'blob-sky', w: 240, h: 260, weight: 100, paint: blob('#38bdf8', 7) },
  { name: 'pettan', w: 420, h: 150, weight: 200, paint: wordmark('ぺったん', '#111', '#fff') },
  { name: 'hello', w: 380, h: 140, weight: 130, paint: wordmark('HELLO', '#7c3aed', '#fff') },
  { name: 'badge-a', w: 200, h: 200, weight: 90, paint: badge('A', '#0ea5e9') },
  { name: 'badge-中', w: 200, h: 200, weight: 70, paint: badge('中', '#16a34a') },
  { name: 'photo', w: 320, h: 220, weight: 150, paint: photo('#f97316', '#7c3aed') },
  { name: 'blob-plum', w: 240, h: 220, weight: 140, paint: blob('#c084fc', 6) },
]

export type DemoImage = { name: string; blob: Blob; weight: number }

export const makeDemoImages = async (): Promise<DemoImage[]> => {
  const results: DemoImage[] = []
  for (const spec of specs) {
    const canvas = document.createElement('canvas')
    canvas.width = spec.w
    canvas.height = spec.h
    const ctx = canvas.getContext('2d')
    if (!ctx) continue
    spec.paint(ctx, spec.w, spec.h)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png')
    )
    if (!blob) continue
    results.push({ name: spec.name, blob, weight: spec.weight })
  }
  return results
}
