import {
  boolean,
  double,
  int,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/mysql-core'
import type { AdapterAccountType } from 'next-auth/adapters'

// --- Auth.js tables (shape required by @auth/drizzle-adapter) ---

export const users = mysqlTable('user', {
  id: varchar('id', { length: 255 })
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: varchar('name', { length: 255 }),
  email: varchar('email', { length: 255 }).unique(),
  emailVerified: timestamp('emailVerified', { mode: 'date', fsp: 3 }),
  image: varchar('image', { length: 255 }),
  // Public URL slug, chosen once at onboarding: pettan.example/<username>.
  // Null until the user picks one. Also the handle of their single sheet.
  username: varchar('username', { length: 32 }).unique(),
})

export const accounts = mysqlTable(
  'account',
  {
    userId: varchar('userId', { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 255 }).$type<AdapterAccountType>().notNull(),
    provider: varchar('provider', { length: 255 }).notNull(),
    providerAccountId: varchar('providerAccountId', { length: 255 }).notNull(),
    refresh_token: varchar('refresh_token', { length: 255 }),
    access_token: varchar('access_token', { length: 255 }),
    expires_at: int('expires_at'),
    token_type: varchar('token_type', { length: 255 }),
    scope: varchar('scope', { length: 255 }),
    id_token: varchar('id_token', { length: 2048 }),
    session_state: varchar('session_state', { length: 255 }),
  },
  (account) => [
    primaryKey({ columns: [account.provider, account.providerAccountId] }),
  ]
)

export const sessions = mysqlTable('session', {
  sessionToken: varchar('sessionToken', { length: 255 }).primaryKey(),
  userId: varchar('userId', { length: 255 })
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expires: timestamp('expires', { mode: 'date' }).notNull(),
})

export const verificationTokens = mysqlTable(
  'verificationToken',
  {
    identifier: varchar('identifier', { length: 255 }).notNull(),
    token: varchar('token', { length: 255 }).notNull(),
    expires: timestamp('expires', { mode: 'date' }).notNull(),
  },
  (token) => [primaryKey({ columns: [token.identifier, token.token] })]
)

// --- pettan tables ---

export const sheets = mysqlTable('sheet', {
  id: varchar('id', { length: 36 })
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: varchar('userId', { length: 255 })
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  // Public URL slug: pettan.example/<handle>
  handle: varchar('handle', { length: 32 }).notNull().unique(),
  title: varchar('title', { length: 120 }).notNull().default(''),
  // Layout settings, kept for re-editing. Placements themselves are baked
  // per sticker so the public page renders without the layout engine.
  mode: mysqlEnum('mode', ['auto', 'manual']).notNull().default('auto'),
  fillRatio: double('fillRatio').notNull().default(0.55),
  gap: int('gap').notNull().default(4),
  seed: int('seed').notNull().default(1),
  bgColor: varchar('bgColor', { length: 9 }).notNull().default('#000000'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow().onUpdateNow(),
})

export const stickers = mysqlTable('sticker', {
  id: varchar('id', { length: 36 })
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  sheetId: varchar('sheetId', { length: 36 })
    .notNull()
    .references(() => sheets.id, { onDelete: 'cascade' }),
  r2Key: varchar('r2Key', { length: 255 }).notNull(),
  title: varchar('title', { length: 120 }).notNull().default(''),
  description: text('description'),
  // Optional external link; the public page wraps the sticker in an <a>.
  url: varchar('url', { length: 500 }).notNull().default(''),
  // Processing settings (re-applied when the owner edits).
  weight: int('weight').notNull().default(100),
  outline: boolean('outline').notNull().default(true),
  // Corner radius in percent of the shorter edge (0–50).
  radius: int('radius').notNull().default(0),
  // Intrinsic pixel size of the processed WebP.
  width: int('width').notNull(),
  height: int('height').notNull(),
  // Baked placement on the 1200×800 artboard.
  cx: double('cx').notNull(),
  cy: double('cy').notNull(),
  renderW: double('renderW').notNull(),
  renderH: double('renderH').notNull(),
  rotation: double('rotation').notNull().default(0),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
})
