# Pettan ぺったん

Upload your stickers, get a laptop-lid-style sticker sheet as a shareable
self-intro page.

## Architecture

| Piece | Choice | Notes |
| --- | --- | --- |
| Framework | Next.js (App Router) | Deployed as `output: "standalone"` |
| Hosting | fly.io shared-cpu-1x / 256MB | Build runs on fly's remote builder; the machine only runs `node server.js`. 512MB swap configured in `fly.toml`. |
| Auth | Auth.js v5 + Drizzle adapter | Google provider to start; LINE/Discord later |
| Database | TiDB Serverless | MySQL protocol over TLS, `mysql2` driver |
| Images | Cloudflare R2 | Browser uploads via presigned PUT (`/api/upload`); served from the bucket's public domain. Zero image bytes through fly. |

Design principle: **all image work happens in the browser**. Trimming
transparent borders, baking the white die-cut outline, WebP encoding
(`lib/stickerize.ts`) and the packing layout (`lib/layout.ts`, a d3-cloud
style alpha-mask + Archimedean-spiral packer) run client-side, so the server
only does auth, CRUD, and presigning.

## Development

```bash
pnpm install
cp .env.example .env.local   # fill in TiDB / R2 / GitHub OAuth credentials
pnpm db:push                   # create tables in TiDB (needs VPN to reach TiDB's :4000)
pnpm dev
```

The studio page works without any credentials — upload images or click
"載入範例貼紙" to try the layout. Env vars are only needed for login,
persistence, and uploads.

## Deployment

```bash
fly launch --no-deploy   # first time; reuses fly.toml
fly secrets set DATABASE_URL=... AUTH_SECRET=... AUTH_GOOGLE_ID=... \
  AUTH_GOOGLE_SECRET=... R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... \
  R2_SECRET_ACCESS_KEY=... R2_BUCKET=pettan R2_PUBLIC_URL=...
fly deploy
```

## Roadmap

- [x] Sheet persistence (local mock + TiDB), R2 presigned upload flow
- [x] Public sheet page `/[handle]` with hover stories, links, pan/zoom
- [x] Per-sticker title/description/link, outline, corner radius, size tiers
- [x] Manual mode (IG-story-style scale/rotate handle, drag to place)
- [ ] OG image baked client-side at publish, uploaded to R2
- [ ] Load an existing sheet back into the editor for re-editing
- [ ] LINE / Discord login providers
