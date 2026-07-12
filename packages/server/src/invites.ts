import { randomBytes } from 'node:crypto'
import { getDb } from './db.js'

export function ensureInvitesSchema(): void {
  // Table is created by ensureAppSchema; this is a defensive no-op hook for callers
  // that want to guarantee the table exists before issuing.
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS invites (
      code TEXT PRIMARY KEY,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      used_by TEXT,
      used_at INTEGER
    );
  `)
}

/** Unambiguous base32-ish alphabet (no 0/O/1/I) for human-typeable codes. */
function makeCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = randomBytes(12)
  let out = ''
  for (const b of bytes) out += alphabet[b % alphabet.length]
  return `${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}`
}

export function issueInvite(userId: string): { code: string } {
  const code = makeCode()
  getDb()
    .prepare('INSERT INTO invites (code, created_by, created_at) VALUES (?, ?, ?)')
    .run(code, userId, Date.now())
  return { code }
}

export function validateInvite(code: string): boolean {
  const row = getDb()
    .prepare('SELECT used_by FROM invites WHERE code = ?')
    .get(code) as { used_by: string | null } | undefined
  return !!row && row.used_by === null
}

export function consumeInvite(code: string, usedBy: string): boolean {
  const result = getDb()
    .prepare('UPDATE invites SET used_by = ?, used_at = ? WHERE code = ? AND used_by IS NULL')
    .run(usedBy, Date.now(), code)
  return result.changes === 1
}
