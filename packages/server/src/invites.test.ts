import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from './db.js'
import { ensureAppSchema } from './schema.js'
import { issueInvite, validateInvite, consumeInvite } from './invites.js'

beforeAll(() => ensureAppSchema(getDb()))

describe('invites', () => {
  it('issues a non-empty code that then validates', () => {
    const { code } = issueInvite('admin-1')
    expect(code.length).toBeGreaterThanOrEqual(8)
    expect(validateInvite(code)).toBe(true)
  })

  it('does not validate an unknown code', () => {
    expect(validateInvite('does-not-exist')).toBe(false)
  })

  it('consumes a code exactly once (single-use)', () => {
    const { code } = issueInvite('admin-1')
    expect(consumeInvite(code, 'user-9')).toBe(true)
    // already used → no longer valid, cannot be consumed again
    expect(validateInvite(code)).toBe(false)
    expect(consumeInvite(code, 'user-10')).toBe(false)
  })

  it('consuming an unknown code returns false', () => {
    expect(consumeInvite('nope', 'user-1')).toBe(false)
  })
})
