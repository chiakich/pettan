// One-off, idempotent migration: add user.username (+ unique index) without
// drizzle-kit's aggressive truncate/diff. Reads DATABASE_URL from .env.local.
import { readFileSync } from 'node:fs'
import mysql from 'mysql2/promise'

let dbUrl = process.env.DATABASE_URL
if (!dbUrl) {
  for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*(.*?)\s*$/)
    if (m) {
      dbUrl = m[1].replace(/^["']|["']$/g, '')
      break
    }
  }
}
if (!dbUrl) throw new Error('DATABASE_URL not found (env or .env.local)')

const url = new URL(dbUrl)
const conn = await mysql.createConnection({
  host: url.hostname,
  port: Number(url.port || 4000),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: url.pathname.slice(1),
  ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
})

const db = url.pathname.slice(1)
const has = async (sql, params) => {
  const [rows] = await conn.execute(sql, params)
  return rows[0].n > 0
}

const hasColumn = await has(
  `SELECT COUNT(*) n FROM information_schema.columns
   WHERE table_schema=? AND table_name='user' AND column_name='username'`,
  [db]
)
if (hasColumn) {
  console.log('• user.username already exists — skipping column')
} else {
  await conn.query('ALTER TABLE `user` ADD COLUMN `username` varchar(32)')
  console.log('✓ added column user.username')
}

const hasIndex = await has(
  `SELECT COUNT(*) n FROM information_schema.statistics
   WHERE table_schema=? AND table_name='user' AND index_name='user_username_unique'`,
  [db]
)
if (hasIndex) {
  console.log('• unique index user_username_unique already exists — skipping')
} else {
  await conn.query(
    'ALTER TABLE `user` ADD CONSTRAINT `user_username_unique` UNIQUE (`username`)'
  )
  console.log('✓ added unique index user_username_unique')
}

await conn.end()
console.log('done ✓')
