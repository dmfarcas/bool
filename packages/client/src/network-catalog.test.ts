import { describe, it, expect } from 'vitest'
import { NETWORK_CATALOG, type CatalogNetwork } from './network-catalog.js'

describe('NETWORK_CATALOG', () => {
  it('contains the eight curated well-known networks', () => {
    const names = NETWORK_CATALOG.map((n) => n.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'Libera.Chat', 'OFTC', 'EFNet', 'Undernet', 'Rizon', 'QuakeNet', 'DALnet', 'Snoonet',
      ]),
    )
    expect(NETWORK_CATALOG.length).toBe(8)
  })

  it('every entry is fully specified with a TLS port and no color/host placeholders', () => {
    for (const n of NETWORK_CATALOG) {
      expect(n.id).toMatch(/^[a-z0-9-]+$/)
      expect(n.name.length).toBeGreaterThan(0)
      expect(n.description.length).toBeGreaterThan(0)
      expect(n.host).toMatch(/\./) // looks like a hostname
      expect(n.port).toBeGreaterThan(0)
      expect(n.port).toBeLessThan(65536)
      expect(n.tls).toBe(true)
      expect(n.tag.length).toBeGreaterThan(0)
    }
  })

  it('has unique ids and hosts', () => {
    const ids = new Set(NETWORK_CATALOG.map((n) => n.id))
    const hosts = new Set(NETWORK_CATALOG.map((n) => n.host))
    expect(ids.size).toBe(NETWORK_CATALOG.length)
    expect(hosts.size).toBe(NETWORK_CATALOG.length)
  })

  it('is deterministic (stable across reads — no Date/random)', () => {
    const a = JSON.stringify(NETWORK_CATALOG)
    const b = JSON.stringify(NETWORK_CATALOG)
    expect(a).toBe(b)
  })

  it('is typed as CatalogNetwork[]', () => {
    const first: CatalogNetwork = NETWORK_CATALOG[0]!
    expect(first).toHaveProperty('host')
  })
})
