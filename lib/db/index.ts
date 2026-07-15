import { drizzle } from 'drizzle-orm/mysql2'
import mysql from 'mysql2/promise'
import * as schema from './schema'

// TiDB Serverless speaks MySQL over TLS (port 4000). The pool only connects
// on first query, so a missing DATABASE_URL doesn't break `next build`.
const url = new URL(
  process.env.DATABASE_URL ?? 'mysql://user:pass@localhost:4000/pettan'
)

const pool = mysql.createPool({
  host: url.hostname,
  port: Number(url.port || 4000),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: url.pathname.slice(1),
  ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
  connectionLimit: 4,
})

export const db = drizzle(pool, { schema, mode: 'default' })
