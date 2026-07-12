import { getDb } from './db.js'

type SessionLike = { user: { id: string; role?: string | null } }

/**
 * Number of rows in Better Auth's `user` table. Guarded so it still returns 0
 * before migrations have run against a fresh DB. This is the single source of
 * truth for "is this the very first account?" — used both by the sign-up
 * database hook (first user → admin) and by the server-gated `/api/setup` route.
 */
export function userCount(): number {
  try {
    const row = getDb().prepare('SELECT COUNT(*) AS cnt FROM user').get() as { cnt: number }
    return row.cnt
  } catch {
    return 0
  }
}

function adminIds(): string[] {
  return (process.env.BOOL_ADMIN_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

export function isAdmin(session: SessionLike | null): boolean {
  if (!session) return false
  if (session.user.role === 'admin') return true
  return adminIds().includes(session.user.id)
}

export function firstAdminHint(): string {
  return [
    'No admin configured yet.',
    'Register the first user, then either:',
    '  - set BOOL_ADMIN_IDS=<that user id> and restart, or',
    "  - run: UPDATE user SET role='admin' WHERE username='<name>'; in bool.db",
  ].join('\n')
}
