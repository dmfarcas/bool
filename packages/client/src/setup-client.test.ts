import { describe, it, expect, vi, afterEach } from 'vitest'
import { fetchSetupStatus, validateInvite, createInvite } from './setup-client.js'

afterEach(() => vi.restoreAllMocks())

function mockFetch(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: status < 400, status, json: async () => body })) as unknown as typeof fetch,
  )
}

describe('setup-client', () => {
  it('fetchSetupStatus returns needsSetup from the server', async () => {
    mockFetch(200, { needsSetup: true })
    await expect(fetchSetupStatus()).resolves.toEqual({ needsSetup: true })
  })

  it('validateInvite hits /api/invites/:code and returns validity', async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ valid: true }) }))
    vi.stubGlobal('fetch', f as unknown as typeof fetch)
    await expect(validateInvite('ABCD-EFGH-JKLM')).resolves.toEqual({ valid: true })
    expect(f).toHaveBeenCalledWith('/api/invites/ABCD-EFGH-JKLM', expect.objectContaining({ credentials: 'include' }))
  })

  it('createInvite POSTs to /api/invites and returns the code', async () => {
    mockFetch(200, { code: 'ABCD-EFGH-JKLM' })
    await expect(createInvite()).resolves.toEqual({ code: 'ABCD-EFGH-JKLM' })
  })
})
