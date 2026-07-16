// TiDB-backed sheet persistence, mirroring the local-mode JSON store's
// shapes so pages and API routes stay storage-agnostic.
import { asc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { sheets, stickers } from '@/lib/db/schema'
import { r2PublicUrl } from './r2'
import type { StoredSheet, StoredSticker } from './store'

export type SheetInput = {
  handle: string
  title: string
  mode: 'auto' | 'manual'
  fillRatio: number
  gap: number
  seed: number
  bgColor: string
  stickers: Array<Omit<StoredSticker, 'id'>>
}

export const getSheetFromDb = async (
  handle: string
): Promise<StoredSheet | null> => {
  const sheet = await db.query.sheets.findFirst({
    where: eq(sheets.handle, handle),
  })
  if (!sheet) return null
  const rows = await db
    .select()
    .from(stickers)
    .where(eq(stickers.sheetId, sheet.id))
    .orderBy(asc(stickers.createdAt))
  return {
    id: sheet.id,
    userId: sheet.userId,
    handle: sheet.handle,
    title: sheet.title,
    mode: sheet.mode,
    fillRatio: sheet.fillRatio,
    gap: sheet.gap,
    seed: sheet.seed,
    bgColor: sheet.bgColor,
    updatedAt: sheet.updatedAt.toISOString(),
    stickers: rows.map((row) => ({
      id: row.id,
      key: row.r2Key,
      publicUrl: r2PublicUrl(row.r2Key) ?? '',
      title: row.title,
      description: row.description ?? '',
      url: row.url,
      weight: row.weight,
      outline: row.outline,
      radius: row.radius,
      width: row.width,
      height: row.height,
      cx: row.cx,
      cy: row.cy,
      renderW: row.renderW,
      renderH: row.renderH,
      rotation: row.rotation,
    })),
  }
}

export const saveSheetToDb = async (
  userId: string,
  input: SheetInput
): Promise<{ ok: true; removedKeys: string[] } | { error: 'handle-taken' }> => {
  const existing = await db.query.sheets.findFirst({
    where: eq(sheets.handle, input.handle),
  })
  if (existing && existing.userId !== userId) {
    return { error: 'handle-taken' }
  }

  // Keys that survive this publish are reused; the rest become orphans in R2.
  const nextKeys = new Set(input.stickers.map((s) => s.key))
  let removedKeys: string[] = []

  let sheetId = existing?.id
  if (existing) {
    const oldRows = await db
      .select({ r2Key: stickers.r2Key })
      .from(stickers)
      .where(eq(stickers.sheetId, existing.id))
    removedKeys = oldRows
      .map((r) => r.r2Key)
      .filter((k) => !nextKeys.has(k))
    await db
      .update(sheets)
      .set({
        title: input.title,
        mode: input.mode,
        fillRatio: input.fillRatio,
        gap: input.gap,
        seed: input.seed,
        bgColor: input.bgColor,
      })
      .where(eq(sheets.id, existing.id))
    // Replace wholesale: the editor always publishes the full sheet.
    await db.delete(stickers).where(eq(stickers.sheetId, existing.id))
  } else {
    sheetId = crypto.randomUUID()
    await db.insert(sheets).values({
      id: sheetId,
      userId,
      handle: input.handle,
      title: input.title,
      mode: input.mode,
      fillRatio: input.fillRatio,
      gap: input.gap,
      seed: input.seed,
      bgColor: input.bgColor,
    })
  }

  await db.insert(stickers).values(
    input.stickers.map((s) => ({
      id: crypto.randomUUID(),
      sheetId: sheetId!,
      r2Key: s.key,
      title: s.title,
      description: s.description,
      url: s.url,
      weight: Math.round(s.weight),
      outline: s.outline,
      radius: Math.round(s.radius),
      width: Math.round(s.width),
      height: Math.round(s.height),
      cx: s.cx,
      cy: s.cy,
      renderW: s.renderW,
      renderH: s.renderH,
      rotation: s.rotation,
    }))
  )
  return { ok: true, removedKeys }
}
