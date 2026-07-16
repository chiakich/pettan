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
  // null means the original only ever lived on another device: the sticker was
  // loaded back from R2, so its image is locked (no outline/radius re-editing).
  original: Blob | null
  weight: number
  outline: boolean
  // Corner radius in percent of the shorter edge (0–50).
  radius: number
  // Locally processed WebP (object URL). null for online-only stickers, which
  // render straight from remote.publicUrl instead.
  processed: ProcessedSticker | null
  // Intrinsic pixel size of the display image (processed or remote).
  width: number
  height: number
  // Where this sticker's bytes currently live in R2 (null = never uploaded).
  remote: { key: string; publicUrl: string } | null
  // imageSig of the bytes in `remote`; compare with current settings to know
  // whether a re-upload is needed. null when nothing has been uploaded.
  uploadedSig: string | null
}

// A sticker is editable (can toggle outline / radius, re-upload) only when its
// original bytes are present on this device.
export const isEditable = (s: EditorSticker): boolean => s.original !== null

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

// A published sheet handed to the editor for re-editing on a device that has
// no local draft. Its stickers become online-only (image locked).
export type InitialSheet = {
  handle: string
  mode: EditorMode
  fillRatio: number
  gap: number
  seed: number
  bgColor: string
  stickers: Array<{
    key: string
    publicUrl: string
    title: string
    description: string
    url: string
    weight: number
    outline: boolean
    radius: number
    width: number
    height: number
    cx: number
    cy: number
    renderW: number
    renderH: number
    rotation: number
  }>
}
