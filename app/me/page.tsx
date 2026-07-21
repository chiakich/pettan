import { redirect } from 'next/navigation'
import Editor from '@/components/editor/Editor'
import type { InitialSheet } from '@/components/editor/types'
import { getViewer } from '@/lib/server/viewer'

// Auth env vars only exist at runtime on fly, never at build time — this
// page must not be prerendered with the localMode branch baked in.
export const dynamic = 'force-dynamic'

export default async function MePage() {
  const viewer = await getViewer()

  // Dev escape hatch: no auth/DB reachable, run the editor against local files.
  if (viewer.mode === 'local') return <Editor localMode />

  if (viewer.mode === 'guest') redirect('/api/auth/signin')
  if (!viewer.username) redirect('/welcome')

  // Hydrate the editor with the user's published sheet (as online-only
  // stickers) so a fresh device still shows their existing sheet.
  let initial: InitialSheet | null = null
  try {
    const { getSheetFromDb } = await import('@/lib/server/sheets')
    const sheet = await getSheetFromDb(viewer.username)
    if (sheet) {
      initial = {
        handle: sheet.handle,
        mode: sheet.mode,
        fillRatio: sheet.fillRatio,
        gap: sheet.gap,
        seed: sheet.seed,
        bgColor: sheet.bgColor,
        stickers: sheet.stickers.map((s) => ({
          key: s.key,
          publicUrl: s.publicUrl,
          title: s.title,
          description: s.description,
          url: s.url,
          weight: s.weight,
          outline: s.outline,
          radius: s.radius,
          width: s.width,
          height: s.height,
          cx: s.cx,
          cy: s.cy,
          renderW: s.renderW,
          renderH: s.renderH,
          rotation: s.rotation,
        })),
      }
    }
  } catch {
    // No reachable sheet reads as a fresh editor.
  }

  return (
    <Editor
      localMode={false}
      username={viewer.username}
      initial={initial}
      authName={viewer.name}
      authImage={viewer.image}
    />
  )
}
