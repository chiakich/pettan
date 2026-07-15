import { promises as fs } from 'fs'
import path from 'path'
import { isLocalMode } from '@/lib/server/env'
import { blobRoot } from '@/lib/server/store'

const MAX_BLOB_BYTES = 5 * 1024 * 1024

// Local-mode stand-in for R2: PUT plays the presigned upload, GET plays the
// bucket's public domain. Refuses to exist outside local mode.
const resolveKey = (parts: string[]) => {
  const key = parts.join('/')
  if (!/^[a-zA-Z0-9][a-zA-Z0-9/_.-]*$/.test(key) || key.includes('..')) {
    return null
  }
  return key
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  if (!isLocalMode()) return new Response(null, { status: 404 })
  const key = resolveKey((await context.params).path)
  if (!key) return new Response(null, { status: 400 })
  try {
    const data = await fs.readFile(path.join(blobRoot(), key))
    return new Response(new Uint8Array(data), {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return new Response(null, { status: 404 })
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  if (!isLocalMode()) return new Response(null, { status: 404 })
  const key = resolveKey((await context.params).path)
  if (!key) return new Response(null, { status: 400 })
  const body = await request.arrayBuffer()
  if (body.byteLength === 0 || body.byteLength > MAX_BLOB_BYTES) {
    return Response.json({ error: 'invalid size' }, { status: 400 })
  }
  const target = path.join(blobRoot(), key)
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, Buffer.from(body))
  return Response.json({ ok: true })
}
