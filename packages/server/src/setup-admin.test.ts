import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from './app.js'
import { getDb } from './db.js'

let app: FastifyInstance

beforeAll(async () => {
  app = buildApp()
  await app.ready()
})
afterAll(async () => {
  await app.close()
})

const uniq = () => `a${Math.floor(performance.now() * 1000) % 1_000_000}`

// Clean file-scoped DB (0 users). Tests run top-to-bottom.
describe('POST /api/setup (first-admin bootstrap, server-gated on userCount === 0)', () => {
  it('creates the first admin when no users exist', async () => {
    const name = uniq()
    const res = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: {
        email: `${name}@example.test`,
        password: 'password1234',
        name,
        username: name,
      },
    })
    expect(res.statusCode).toBeLessThan(400)

    const row = getDb()
      .prepare('SELECT role FROM user WHERE username = ?')
      .get(name) as { role: string | null } | undefined
    expect(row?.role).toBe('admin')
  })

  it('returns 409 when users already exist (re-checked at creation time)', async () => {
    const name = uniq()
    const res = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: {
        email: `${name}@example.test`,
        password: 'password1234',
        name,
        username: name,
      },
    })
    expect(res.statusCode).toBe(409)

    // No extra user was created.
    const row = getDb()
      .prepare('SELECT id FROM user WHERE username = ?')
      .get(name) as { id: string } | undefined
    expect(row).toBeUndefined()
  })
})
