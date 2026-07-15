import type { ProcessedSticker } from '@/lib/stickerize'

export type EditorSticker = {
  id: string
  name: string
  // Shown in the hover tooltip on the public page.
  title: string
  description: string
  // Optional external link; the public page wraps the sticker in an <a>.
  url: string
  // User-controlled rotation in degrees (initialised with a small random tilt).
  rotation: number
  // The untouched upload, kept so settings changes can re-process from source.
  original: Blob
  weight: number
  outline: boolean
  // Corner radius in percent of the shorter edge (0–50).
  radius: number
  processed: ProcessedSticker | null
}

// Manual-mode placement in artboard coordinates. baseW/baseH come from the
// auto layout (or a default when added mid-manual); scale multiplies them.
export type ManualPlacement = {
  cx: number
  cy: number
  baseW: number
  baseH: number
  scale: number
  rotation: number
}

export type EditorMode = 'auto' | 'manual'
