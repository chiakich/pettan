import { redirect } from 'next/navigation'
import Editor from '@/components/editor/Editor'

// Auth env vars only exist at runtime on fly, never at build time — this
// page must not be prerendered with the localMode branch baked in.
export const dynamic = 'force-dynamic'

export default async function MePage() {
  // Explicit dev escape hatch: skip login while DB/OAuth aren't reachable.
  const authConfigured =
    process.env.PETTAN_LOCAL_MODE !== '1' &&
    Boolean(process.env.AUTH_SECRET && process.env.AUTH_GOOGLE_ID)
  if (authConfigured) {
    const { auth } = await import('@/auth')
    const session = await auth()
    if (!session?.user) redirect('/api/auth/signin')
  }
  return <Editor localMode={!authConfigured} />
}
