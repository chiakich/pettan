// Local-mode persistence: sheets in a JSON file, blobs on disk under
// .pettan-dev/. Mirrors the DB schema so the TiDB implementation can slot in
// behind the same functions.
import { promises as fs } from 'fs'
import path from 'path'

export type StoredSticker = {
  id: string
  key: string
  publicUrl: string
  title: string
  description: string
  // Optional external link; the public page wraps the sticker in an <a>.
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
}

export type StoredSheet = {
  id: string
  userId: string
  handle: string
  title: string
  mode: 'auto' | 'manual'
  fillRatio: number
  gap: number
  seed: number
  bgColor: string
  updatedAt: string
  stickers: StoredSticker[]
}

const ROOT = path.join(process.cwd(), '.pettan-dev')
const DB_FILE = path.join(ROOT, 'db.json')

export const blobRoot = () => path.join(ROOT, 'blobs')

const readAll = async (): Promise<Record<string, StoredSheet>> => {
  try {
    return JSON.parse(await fs.readFile(DB_FILE, 'utf8'))
  } catch {
    return {}
  }
}

export const getSheet = async (handle: string): Promise<StoredSheet | null> => {
  const all = await readAll()
  return all[handle] ?? null
}

export const saveSheet = async (sheet: StoredSheet) => {
  const all = await readAll()
  all[sheet.handle] = sheet
  await fs.mkdir(ROOT, { recursive: true })
  await fs.writeFile(DB_FILE, JSON.stringify(all, null, 2))
}

// Local stand-in for R2 deletion: remove the blob files for orphaned keys.
export const deleteBlobs = async (keys: string[]) => {
  await Promise.all(
    keys.map((key) =>
      fs.unlink(path.join(blobRoot(), key)).catch(() => undefined)
    )
  )
}
