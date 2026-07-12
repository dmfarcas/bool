import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from './app.js'
import { issueInvite } from './invites.js'

let app: FastifyInstance

beforeAll(async () => {
  app = buildApp()
  await app.ready()
})
afterAll(async () => {
  await app.close()
})

describe('setup routes', () => {
  it('GET /api/setup-status returns a boolean needsSetup', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/setup-status' })
    expect(res.statusCode).toBe(200)
    expect(typeof res.json().needsSetup).toBe('boolean')
  })

  it('GET /api/invites/:code reports validity without auth', async () => {
    const { code } = issueInvite('admin-seed')
    const ok = await app.inject({ method: 'GET', url: `/api/invites/${code}` })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().valid).toBe(true)

    const bad = await app.inject({ method: 'GET', url: '/api/invites/NOPE-NOPE-NOPE' })
    expect(bad.statusCode).toBe(200)
    expect(bad.json().valid).toBe(false)
  })

  it('POST /api/invites requires an admin session (401 when anonymous)', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/invites' })
    expect(res.statusCode).toBe(401)
  })
})
