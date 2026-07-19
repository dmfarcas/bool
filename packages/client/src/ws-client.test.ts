import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createWsClient, type WebSocketLike } from './ws-client.js'

function fakeSocket() {
  const listeners: Record<string, ((ev: unknown) => void)[]> = {}
  const sock: WebSocketLike = {
    send: vi.fn(),
    close: vi.fn(),
    addEventListener: (type, cb) => {
      ;(listeners[type] ??= []).push(cb as (ev: unknown) => void)
    },
  }
  const emit = (type: string, ev: unknown) => (listeners[type] ?? []).forEach((cb) => cb(ev))
  return { sock, emit }
}

describe('ws-client', () => {
  it('parses server messages and forwards them to onMessage', () => {
    const { sock, emit } = fakeSocket()
    const client = createWsClient({ url: 'ws://x/ws', socketFactory: () => sock })
    const received: unknown[] = []
    client.onMessage((m) => received.push(m))

    emit('message', { data: JSON.stringify({ type: 'pong', t: 7 }) })

    expect(received).toEqual([{ type: 'pong', t: 7 }])
  })

  it('serializes outgoing client messages', () => {
    const { sock, emit } = fakeSocket()
    const client = createWsClient({ url: 'ws://x/ws', socketFactory: () => sock })
    emit('open', {})
    client.send({ type: 'ping', t: 9 })
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'ping', t: 9 }))
  })

  it('buffers sends before open and flushes on open', () => {
    const { sock, emit } = fakeSocket()
    const client = createWsClient({ url: 'ws://x/ws', socketFactory: () => sock })

    client.send({ type: 'ping', t: 1 })
    expect(sock.send).not.toHaveBeenCalled()

    emit('open', {})
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'ping', t: 1 }))

    client.send({ type: 'ping', t: 2 })
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'ping', t: 2 }))
  })

  it('drops unparseable inbound messages without throwing or invoking handler', () => {
    const { sock, emit } = fakeSocket()
    const client = createWsClient({ url: 'ws://x/ws', socketFactory: () => sock })
    const handler = vi.fn()
    client.onMessage(handler)

    expect(() => emit('message', { data: 'not-json' })).not.toThrow()
    expect(handler).not.toHaveBeenCalled()
  })

  it('calls onOpen callbacks when the socket opens', () => {
    const { sock, emit } = fakeSocket()
    const client = createWsClient({ url: 'ws://x/ws', socketFactory: () => sock })
    const openCb = vi.fn()
    client.onOpen(openCb)
    expect(openCb).not.toHaveBeenCalled()
    emit('open', {})
    expect(openCb).toHaveBeenCalledTimes(1)
  })

  it('calls onClose callbacks when the socket closes', () => {
    const { sock, emit } = fakeSocket()
    const client = createWsClient({ url: 'ws://x/ws', socketFactory: () => sock })
    const closeCb = vi.fn()
    client.onClose(closeCb)
    expect(closeCb).not.toHaveBeenCalled()
    emit('close', {})
    expect(closeCb).toHaveBeenCalledTimes(1)
  })
})

function fakeSocketFactory() {
  const sockets: Array<WebSocketLike & { listeners: Record<string, ((ev: unknown) => void)[]>; sent: string[]; fire: (t: string, ev?: unknown) => void }> = []
  const factory = vi.fn((_url: string) => {
    const listeners: Record<string, ((ev: unknown) => void)[]> = { open: [], message: [], close: [] }
    const sock = {
      listeners,
      sent: [] as string[],
      send: (d: string) => sock.sent.push(d),
      close: () => sock.fire('close'),
      addEventListener: (t: 'open' | 'message' | 'close', cb: (ev: unknown) => void) => listeners[t]!.push(cb),
      fire: (t: string, ev?: unknown) => listeners[t]!.forEach((cb) => cb(ev)),
    }
    sockets.push(sock)
    return sock
  })
  return { factory, sockets }
}

describe('createWsClient — auto-reconnect (audit B2)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('recreates the socket after close, with backoff', () => {
    const { factory, sockets } = fakeSocketFactory()
    createWsClient({ url: '/ws', socketFactory: factory })
    expect(factory).toHaveBeenCalledTimes(1)
    sockets[0]!.fire('open')
    sockets[0]!.fire('close')
    // first retry after ~baseMs (1000ms default + jitter <250ms)
    vi.advanceTimersByTime(1300)
    expect(factory).toHaveBeenCalledTimes(2)
    // second drop → longer wait (2000ms + jitter)
    sockets[1]!.fire('close')
    vi.advanceTimersByTime(1300)
    expect(factory).toHaveBeenCalledTimes(2) // not yet
    vi.advanceTimersByTime(1200)
    expect(factory).toHaveBeenCalledTimes(3)
  })

  it('fires onOpen on every reconnect and resets backoff', () => {
    const { factory, sockets } = fakeSocketFactory()
    const client = createWsClient({ url: '/ws', socketFactory: factory })
    const opens = vi.fn()
    client.onOpen(opens)
    sockets[0]!.fire('open')
    sockets[0]!.fire('close')
    vi.advanceTimersByTime(1300)
    sockets[1]!.fire('open')
    expect(opens).toHaveBeenCalledTimes(2)
    // after a successful open, the next drop retries at base delay again
    sockets[1]!.fire('close')
    vi.advanceTimersByTime(1300)
    expect(factory).toHaveBeenCalledTimes(3)
  })

  it('flushes queued sends on the NEW socket after reconnect', () => {
    const { factory, sockets } = fakeSocketFactory()
    const client = createWsClient({ url: '/ws', socketFactory: factory })
    sockets[0]!.fire('open')
    sockets[0]!.fire('close')
    client.send({ type: 'ping', t: 1 } as any) // queued while down
    vi.advanceTimersByTime(1300)
    sockets[1]!.fire('open')
    expect(sockets[1]!.sent).toContainEqual(JSON.stringify({ type: 'ping', t: 1 }))
  })

  it('close() stops reconnection for good', () => {
    const { factory, sockets } = fakeSocketFactory()
    const client = createWsClient({ url: '/ws', socketFactory: factory })
    sockets[0]!.fire('open')
    client.close()
    vi.advanceTimersByTime(60_000)
    expect(factory).toHaveBeenCalledTimes(1)
  })

  it('caps backoff at maxMs', () => {
    const { factory, sockets } = fakeSocketFactory()
    createWsClient({ url: '/ws', socketFactory: factory, reconnect: { baseMs: 1000, maxMs: 4000 } })
    for (let i = 0; i < 6; i++) {
      sockets[i]!.fire('close')
      vi.advanceTimersByTime(4300) // maxMs + jitter always suffices
      expect(factory).toHaveBeenCalledTimes(i + 2)
    }
  })
})
