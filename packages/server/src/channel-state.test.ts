import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from './db.js'
import { ensureAppSchema } from './schema.js'
import { createNetwork } from './networks.js'
import { upsertJoined, markParted, listJoined } from './channel-state.js'

beforeAll(() => ensureAppSchema(getDb()))

// channels.network_id has a FK to networks(id) (enforced: db.ts sets `foreign_keys = ON`),
// and this file's DB is shared across all `it` blocks (per-file, not per-test — see
// test/setup.ts). So each test creates its own real network(s) via createNetwork,
// both to satisfy the FK and to keep tests isolated from each other's channel rows.
describe('channel-state', () => {
  it('upsert + list round-trips and is idempotent', () => {
    const net = createNetwork('csUser1', { name: 'N1', host: 'h', port: 6697, tls: true, nick: 'n' })
    upsertJoined(net.id, '#dev')
    upsertJoined(net.id, '#dev')
    upsertJoined(net.id, '##ops')
    expect(listJoined(net.id).sort()).toEqual(['##ops', '#dev'].sort())
  })
  it('markParted removes from the joined list but keeps the row', () => {
    const net = createNetwork('csUser2', { name: 'N2', host: 'h', port: 6697, tls: true, nick: 'n' })
    upsertJoined(net.id, '#dev')
    markParted(net.id, '#dev')
    expect(listJoined(net.id)).toEqual([])
    upsertJoined(net.id, '#dev') // rejoin flips it back
    expect(listJoined(net.id)).toEqual(['#dev'])
  })
  it('scopes by network', () => {
    const net1 = createNetwork('csUser3', { name: 'N3', host: 'h', port: 6697, tls: true, nick: 'n' })
    const net2 = createNetwork('csUser3', { name: 'N4', host: 'h', port: 6697, tls: true, nick: 'n' })
    upsertJoined(net1.id, '#dev')
    upsertJoined(net2.id, '#dev')
    markParted(net1.id, '#dev')
    expect(listJoined(net2.id)).toEqual(['#dev'])
  })
})
