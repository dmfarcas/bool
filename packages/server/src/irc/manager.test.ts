import { describe, it, expect, vi, beforeAll } from 'vitest'
import { EventEmitter } from 'node:events'
import * as http from 'node:http'
import type { AddressInfo } from 'node:net'
import { getDb } from '../db.js'
import { ensureAppSchema } from '../schema.js'
import { createNetwork, setAutoConnect } from '../networks.js'
import { listJoined } from '../channel-state.js'
import { IrcManager } from './manager.js'
import type { IrcClientLike } from './connection.js'
import type { ServerMessage } from '@bool/shared'

// The link-preview pipeline (fetchPreview -> assertPublicUrl) correctly
// blocks loopback/private addresses (SSRF protection) — but that means a
// local http.createServer test fixture on 127.0.0.1 can never be reached
// through the REAL assertPublicUrl. To exercise the REAL fetch/redirect/
// meta-extraction path end to end (the part that was actually broken — see
// link-preview.ts pinnedGet), we stub only the SSRF resolution step to
// treat the loopback fixture as "validated", exactly like the guard would
// for a real public host. Everything downstream (the HTTP GET, the pinned
// `lookup` option, HTML parsing, hub publish) runs unmocked.
vi.mock('../ssrf.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ssrf.js')>()
  return {
    ...actual,
    assertPublicUrl: vi.fn(async (rawUrl: string) => ({ url: new URL(rawUrl), ip: '127.0.0.1' })),
  }
})

function fakeClient(): IrcClientLike {
  const ee = new EventEmitter() as any
  ee.user = { nick: 'bool' }
  ee.network = { name: 'TestNet', cap: { enabled: [], isEnabled: () => false } }
  ee.connect = vi.fn(() => ee.emit('registered', { nick: 'bool' }))
  ee.say = vi.fn()
  ee.tagmsg = vi.fn()
  ee.join = vi.fn()
  ee.part = vi.fn()
  ee.quit = vi.fn()
  ee.changeNick = vi.fn()
  ee.raw = vi.fn()
  return ee
}

beforeAll(() => ensureAppSchema(getDb()))

describe('IrcManager', () => {
  it('connects a network and routes events to the hub; say() delegates', () => {
    const clients: any[] = []
    const mgr = new IrcManager(() => {
      const c = fakeClient()
      clients.push(c)
      return c
    })
    const net = createNetwork('userM', { name: 'TestNet', host: 'h', port: 6697, tls: true, nick: 'bool' })
    const out: ServerMessage[] = []
    mgr.getHub().subscribe('userM', (m) => out.push(m))
    mgr.connectNetwork('userM', net.id)

    expect(mgr.isConnected('userM', net.id)).toBe(true)
    expect(out.some((m) => m.type === 'net:state' && (m as any).state === 'registered')).toBe(true)

    mgr.say('userM', net.id, '#x', 'hi')
    expect(clients[0].say).toHaveBeenCalledWith('#x', 'hi')
  })

  it('is idempotent per user:network and isolates users', () => {
    const mgr = new IrcManager(() => fakeClient())
    const netA = createNetwork('userA2', { name: 'N', host: 'h', port: 1, tls: false, nick: 'a' })
    mgr.connectNetwork('userA2', netA.id)
    const first = mgr.getConnection('userA2', netA.id)
    mgr.connectNetwork('userA2', netA.id)
    expect(mgr.getConnection('userA2', netA.id)).toBe(first) // reused
    expect(mgr.getConnection('userB2', netA.id)).toBeUndefined() // other user isolated
  })

  it('say returns false when not connected', () => {
    const mgr = new IrcManager(() => fakeClient())
    expect(mgr.say('nobody', 999, '#x', 'hi')).toBe(false)
  })

  it('routes command methods to the active connection', () => {
    const mgr = new IrcManager(() => fakeClient())
    const net = createNetwork('userCmd', { name: 'TestNet', host: 'h', port: 6697, tls: true, nick: 'bool' })
    const userId = 'userCmd'
    const networkId = net.id
    mgr.connectNetwork(userId, networkId)

    expect(mgr.setNick(userId, networkId, 'neo')).toBe(true)
    expect(mgr.setTopic(userId, networkId, '#x', 't')).toBe(true)
    expect(mgr.whois(userId, networkId, 'bob')).toBe(true)
    expect(mgr.sendAction(userId, networkId, '#x', 'waves')).toBe(true)
    // Unknown network returns false
    expect(mgr.setNick(userId, 9999, 'neo')).toBe(false)
  })

  it('disconnectNetwork removes the connection and marks it disconnected', () => {
    const mgr = new IrcManager(() => fakeClient())
    const net = createNetwork('userDN', { name: 'N', host: 'h', port: 6697, tls: true, nick: 'bool' })
    mgr.connectNetwork('userDN', net.id)
    expect(mgr.getConnection('userDN', net.id)).toBeDefined()
    expect(mgr.isConnected('userDN', net.id)).toBe(true)

    mgr.disconnectNetwork('userDN', net.id)

    expect(mgr.getConnection('userDN', net.id)).toBeUndefined()
    expect(mgr.isConnected('userDN', net.id)).toBe(false)
  })

  it('persists self-joins/parts and rejoins persisted channels on (re)registration', () => {
    const clients: any[] = []
    const mgr = new IrcManager(() => {
      const c = fakeClient()
      clients.push(c)
      return c
    })
    const net = createNetwork('userResume', { name: 'TestNet', host: 'h', port: 6697, tls: true, nick: 'bool' })
    mgr.connectNetwork('userResume', net.id)
    const client = clients[0]

    // Self-join #a is persisted.
    client.emit('join', { channel: '#a', nick: 'bool' })
    expect(listJoined(net.id)).toContain('#a')

    // Self-part #a removes it from the persisted set.
    client.emit('part', { channel: '#a', nick: 'bool' })
    expect(listJoined(net.id)).not.toContain('#a')

    // Rejoin #a, then simulate a reconnect (a second 'registered' emission) —
    // the manager should replay every persisted channel by calling join() again.
    client.emit('join', { channel: '#a', nick: 'bool' })
    client.join.mockClear()
    client.emit('registered', { nick: 'bool' })
    expect(client.join).toHaveBeenCalledWith('#a')
  })

  it('resumeAll reconnects every network flagged auto_connect', () => {
    const clients: any[] = []
    const mgr = new IrcManager(() => {
      const c = fakeClient()
      clients.push(c)
      return c
    })
    const net = createNetwork('userAutoConn', { name: 'TestNet', host: 'h', port: 6697, tls: true, nick: 'bool' })
    setAutoConnect('userAutoConn', net.id, true)

    mgr.resumeAll()

    expect(mgr.isConnected('userAutoConn', net.id)).toBe(true)
  })

  // Audit F6: a URL in a chat message produced NO preview client-side
  // (`previews: {}`), even though fetchPreview is wired up and publishes
  // preview:result on success. Reproduce through the REAL pipeline: a real
  // local HTTP fixture, the real fetchPreview -> pinnedGet -> extractMeta
  // path, and the real hub.publish — nothing about the fetch/parse/publish
  // mechanics mocked (only SSRF resolution of the loopback fixture, per the
  // vi.mock('../ssrf.js') above).
  //
  // The fixture URL deliberately uses the hostname `localhost` rather than
  // the literal IP `127.0.0.1`: Node's HTTP client skips DNS resolution
  // entirely for a literal IP host, so a literal-IP fixture would never
  // exercise pinnedGet's custom `lookup` option — the exact code path that
  // was silently broken (it didn't handle Node's Happy-Eyeballs
  // `{ all: true }` lookup calling convention, active by default since
  // Node 20, for any non-literal hostname).
  it('fires a preview:result through the real fetch pipeline for a URL in chat:msg (audit F6)', async () => {
    const html = `
      <html><head>
        <meta property="og:title" content="Fixture Title" />
        <meta property="og:image" content="https://example.com/img.png" />
      </head><body>hi</body></html>
    `
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' })
      res.end(html)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const port = (server.address() as AddressInfo).port
    const fixtureUrl = `http://localhost:${port}/page`

    try {
      const clients: any[] = []
      const mgr = new IrcManager(() => {
        const c = fakeClient()
        clients.push(c)
        return c
      })
      const net = createNetwork('userPreview', { name: 'TestNet', host: 'h', port: 6697, tls: true, nick: 'bool' })

      const previewPromise = new Promise<ServerMessage>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timed out waiting for preview:result')), 5000)
        mgr.getHub().subscribe('userPreview', (m) => {
          if (m.type === 'preview:result') {
            clearTimeout(timer)
            resolve(m)
          }
        })
      })

      mgr.connectNetwork('userPreview', net.id)
      const client = clients[0]
      client.emit('message', {
        type: 'privmsg',
        nick: 'alice',
        target: '#chan',
        message: `check this out ${fixtureUrl}`,
      })

      const preview = await previewPromise

      expect(preview).toMatchObject({
        type: 'preview:result',
        url: fixtureUrl,
        ok: true,
        title: 'Fixture Title',
        image: 'https://example.com/img.png',
      })
    } finally {
      server.close()
    }
  })
})
