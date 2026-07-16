// A username is also the public URL slug and the handle of the user's sheet.
// Lowercase, digits and dashes, 2–31 chars, not starting with a dash.
export const HANDLE_PATTERN = /^[a-z0-9][a-z0-9-]{1,30}$/

export const RESERVED_HANDLES = new Set([
  'me',
  'api',
  'admin',
  'assets',
  'static',
  'welcome',
  'login',
  'logout',
  'signin',
  'signout',
  'settings',
  'about',
  'help',
])

export const validateHandle = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const handle = value.toLowerCase().trim()
  if (!HANDLE_PATTERN.test(handle) || RESERVED_HANDLES.has(handle)) return null
  return handle
}
