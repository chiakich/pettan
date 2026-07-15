import { AwsClient } from 'aws4fetch'
import { auth } from '@/auth'
import { isLocalMode } from '@/lib/server/env'

// Issues a presigned PUT URL so the browser uploads straight to R2; sticker
// bytes never pass through this server. In local mode the dev-blob route
// stands in for R2 with the exact same client flow.
export async function POST(request: Request) {
  if (isLocalMode()) {
    const key = `stickers/dev/${crypto.randomUUID()}.webp`
    return Response.json({
      key,
      uploadUrl: `/api/dev-blob/${key}`,
      publicUrl: `/api/dev-blob/${key}`,
    })
  }

  const session = await auth()
  if (!session?.user?.id) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }

  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL } =
    process.env
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) {
    return Response.json({ error: 'storage not configured' }, { status: 503 })
  }

  const { contentType } = (await request.json()) as { contentType?: string }
  if (contentType !== 'image/webp' && contentType !== 'image/png') {
    return Response.json({ error: 'unsupported content type' }, { status: 400 })
  }

  const key = `stickers/${session.user.id}/${crypto.randomUUID()}.webp`
  const r2 = new AwsClient({
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  })
  const target = new URL(
    `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}/${key}`
  )
  target.searchParams.set('X-Amz-Expires', '600')
  const signed = await r2.sign(
    new Request(target, { method: 'PUT', headers: { 'Content-Type': contentType } }),
    { aws: { signQuery: true, service: 's3' } }
  )

  return Response.json({
    key,
    uploadUrl: signed.url,
    publicUrl: R2_PUBLIC_URL ? `${R2_PUBLIC_URL}/${key}` : null,
  })
}
