import { redirect } from 'next/navigation'
import AuthStatus from '@/components/AuthStatus'
import UsernameSetup from '@/components/UsernameSetup'
import { getViewer } from '@/lib/server/viewer'

export const dynamic = 'force-dynamic'

// First-login onboarding: pick the username that becomes the public URL.
export default async function WelcomePage() {
  const viewer = await getViewer()
  if (viewer.mode === 'local') redirect('/me')
  if (viewer.mode === 'guest') redirect('/api/auth/signin')
  if (viewer.username) redirect('/me')

  return (
    <>
      <AuthStatus name={viewer.name} image={viewer.image} />
      <UsernameSetup />
    </>
  )
}
