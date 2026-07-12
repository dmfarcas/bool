import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from './app.js'
import { getDb } from './db.js'
import { issueInvite } from './invites.js'

let app: FastifyInstance

beforeAll(async () => {
  app = buildApp()
  await app.ready()
})
afterAll(async () => {
  await app.close()
})

const uniq = () => `u${Math.floor(performance.now() * 1000) % 1_000_000}`

async function signUp(payload: Record<string, unknown>) {
  return app.inject({
    method: 'POST',
    url: '/api/auth/sign-up/email',
    payload,
  })
}

function roleOf(username: string): string | null {
  const row = getDb()
    .prepare('SELECT role FROM user WHERE username = ?')
    .get(username) as { role: string | null } | undefined
  return row?.role ?? null
}

// These tests share one file-scoped DB (0 users at the start). They run top-to-bottom.
describe('server-side invite-gated registration enforcement', () => {
  it('the FIRST created user becomes admin (no invite required)', async () => {
    const name = uniq()
    const res = await signUp({
      email: `${name}@example.test`,
      password: 'password1234',
      name,
      username: name,
    })
    expect(res.statusCode).toBeLessThan(400)
    expect(roleOf(name)).toBe('admin')

    const count = (
      getDb().prepare('SELECT COUNT(*) AS c FROM user').get() as { c: number }
    ).c
    expect(count).toBe(1)
  })

  it('a SECOND registration with NO invite is rejected (403) via the direct better-auth endpoint', async () => {
    const name = uniq()
    const res = await signUp({
      email: `${name}@example.test`,
      password: 'password1234',
      name,
      username: name,
    })
    expect(res.statusCode).toBe(403)
    // and no row was created
    expect(roleOf(name)).toBeNull()
  })

  it('a registration with an INVALID invite code is rejected (403)', async () => {
    const name = uniq()
    const res = await signUp({
      email: `${name}@example.test`,
      password: 'password1234',
      name,
      username: name,
      inviteCode: 'NOPE-NOPE-NOPE',
    })
    expect(res.statusCode).toBe(403)
    expect(roleOf(name)).toBeNull()
  })

  it('a registration with a VALID invite succeeds and marks the invite used (single-use)', async () => {
    // Admin (user #1) issues an invite.
    const adminId = (
      getDb().prepare("SELECT id FROM user WHERE role = 'admin' LIMIT 1").get() as { id: string }
    ).id
    const { code } = issueInvite(adminId)

    const name = uniq()
    const first = await signUp({
      email: `${name}@example.test`,
      password: 'password1234',
      name,
      username: name,
      inviteCode: code,
    })
    expect(first.statusCode).toBeLessThan(400)
    expect(roleOf(name)).toBe('user') // NOT admin — only the first user is admin

    // The invite is now consumed; reusing it must be rejected.
    const name2 = uniq()
    const second = await signUp({
      email: `${name2}@example.test`,
      password: 'password1234',
      name: name2,
      username: name2,
      inviteCode: code,
    })
    expect(second.statusCode).toBe(403)
    expect(roleOf(name2)).toBeNull()
  })
})
