import NextAuth from 'next-auth'
import Google from 'next-auth/providers/google'
import { DrizzleAdapter } from '@auth/drizzle-adapter'
import { db } from '@/lib/db'

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: DrizzleAdapter(db),
  // LINE / Discord are the likely next additions for the TW/JP audience.
  providers: [Google],
  // fly.io sits behind a proxy; the Host header is trustworthy there.
  trustHost: true,
})
