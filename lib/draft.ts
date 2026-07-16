// IndexedDB-backed editor draft. Originals never leave the browser; keeping
// them here means a /me refresh restores the working sheet without re-uploading
// anything. Only processed WebPs go to R2, and only at publish time.
import type { ManualPlacement } from '@/components/editor/types'

const DB_NAME = 'pettan'
const STORE = 'draft'
const KEY = 'current'
const VERSION = 1

export type DraftSticker = {
  id: string
  name: string
  title: string
  description: string
  url: string
  rotation: number
  weight: number
  outline: boolean
  radius: number
  // null once the sticker is online-only (loaded back from R2 on a new device).
  original: Blob | null
  remoteKey: string | null
  remotePublicUrl: string | null
  uploadedSig: string | null
  // Kept for online-only stickers whose intrinsic size can't be re-derived.
  width: number
  height: number
}

export type Draft = {
  mode: 'auto' | 'manual'
  fillRatio: number
  gap: number
  seed: number
  bgColor: string
  handle: string
  manual: Record<string, ManualPlacement>
  stickers: DraftSticker[]
  updatedAt: number
}

const open = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

const withStore = async <T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> => {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  } finally {
    db.close()
  }
}

export const saveDraft = (draft: Draft): Promise<void> =>
  withStore('readwrite', (s) => s.put(draft, KEY)).then(() => undefined)

export const loadDraft = async (): Promise<Draft | null> => {
  try {
    return (await withStore<Draft | undefined>('readonly', (s) => s.get(KEY))) ??
      null
  } catch {
    return null
  }
}

export const clearDraft = (): Promise<void> =>
  withStore('readwrite', (s) => s.clear()).then(() => undefined)
