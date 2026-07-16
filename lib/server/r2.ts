// Server-only R2 helpers.
import { AwsClient } from 'aws4fetch'

// R2_PUBLIC_URL is documented as a bare domain (e.g. "img.pettan.chiaki.ch"),
// but is easy to paste with or without a scheme. Normalize so a stray typo
// in the env var doesn't turn every sticker URL into a broken relative path.
export const r2PublicUrl = (key: string): string | null => {
  const base = process.env.R2_PUBLIC_URL
  if (!base) return null
  const withScheme = /^https?:\/\//.test(base) ? base : `https://${base}`
  return `${withScheme.replace(/\/$/, '')}/${key}`
}

// Best-effort deletion of orphaned objects (stickers removed since the last
// publish). Failures are swallowed: a lingering object is harmless and the
// publish itself must not fail because cleanup didn't.
export const deleteR2Objects = async (keys: string[]): Promise<void> => {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } =
    process.env
  if (
    keys.length === 0 ||
    !R2_ACCOUNT_ID ||
    !R2_ACCESS_KEY_ID ||
    !R2_SECRET_ACCESS_KEY ||
    !R2_BUCKET
  ) {
    return
  }
  const r2 = new AwsClient({
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  })
  await Promise.all(
    keys.map((key) =>
      r2
        .fetch(
          `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}/${key}`,
          { method: 'DELETE' }
        )
        .catch(() => undefined)
    )
  )
}
