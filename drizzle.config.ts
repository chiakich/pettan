import { readFileSync } from 'node:fs'
import { defineConfig } from 'drizzle-kit'

// drizzle-kit doesn't auto-load .env.local the way Next does, so pull
// DATABASE_URL out of it here; otherwise the connection falls back to
// localhost:4000 and refuses.
if (!process.env.DATABASE_URL) {
  try {
    for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
      const m = line.match(/^\s*DATABASE_URL\s*=\s*(.*?)\s*$/)
      if (m) {
        process.env.DATABASE_URL = m[1].replace(/^["']|["']$/g, '')
        break
      }
    }
  } catch {
    // No .env.local; rely on a real env var or the localhost fallback.
  }
}

// TiDB Serverless requires TLS; drizzle-kit's mysql2 connection only enables
// it when dbCredentials carries an explicit ssl option (a bare url string
// isn't enough), so this mirrors lib/db/index.ts's connection setup.
const url = new URL(
  process.env.DATABASE_URL ?? 'mysql://user:pass@localhost:4000/pettan'
)

export default defineConfig({
  schema: './lib/db/schema.ts',
  out: './drizzle',
  dialect: 'mysql',
  dbCredentials: {
    host: url.hostname,
    port: Number(url.port || 4000),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    ssl: { rejectUnauthorized: true },
  },
})
