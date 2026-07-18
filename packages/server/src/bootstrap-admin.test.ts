import { describe, it, expect } from 'vitest'
import { isAdmin, firstAdminHint } from './bootstrap-admin.js'

describe('firstAdminHint', () => {
  it('tells operators to open the URL and let the setup wizard create the admin (audit polish)', () => {
    const hint = firstAdminHint()
    expect(hint).toMatch(/open http:\/\/localhost:<port>/i)
    expect(hint).toMatch(/setup wizard will create the admin account/i)
    // No more hand-rolled SQL instructions.
    expect(hint).not.toMatch(/UPDATE user SET role/i)
    expect(hint).not.toMatch(/BOOL_ADMIN_IDS/i)
  })
})

describe('isAdmin', () => {
  it('is true for role admin', () => {
    expect(isAdmin({ user: { id: 'x', role: 'admin' } } as any)).toBe(true)
  })
  it('is true for an id in BOOL_ADMIN_IDS', () => {
    process.env.BOOL_ADMIN_IDS = 'abc,def'
    expect(isAdmin({ user: { id: 'def', role: 'user' } } as any)).toBe(true)
  })
  it('is false for a plain user', () => {
    process.env.BOOL_ADMIN_IDS = ''
    expect(isAdmin({ user: { id: 'zzz', role: 'user' } } as any)).toBe(false)
  })
})
