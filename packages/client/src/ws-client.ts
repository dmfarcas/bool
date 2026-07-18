import { parseServerMessage, type ClientMessage, type ServerMessage } from '@bool/shared'

export interface WebSocketLike {
  send(data: string): void
  close(): void
  addEventListener(type: 'open' | 'message' | 'close', cb: (ev: unknown) => void): void
}

export interface WsClient {
  send(msg: ClientMessage): void
  onMessage(cb: (msg: ServerMessage) => void): void
  onOpen(cb: () => void): void
  onClose(cb: () => void): void
  close(): void
}

export function createWsClient(opts: {
  url: string
  socketFactory?: (url: string) => WebSocketLike
  reconnect?: { baseMs?: number; maxMs?: number }
}): WsClient {
  const factory = opts.socketFactory ?? ((u: string) => new WebSocket(u) as unknown as WebSocketLike)
  const baseMs = opts.reconnect?.baseMs ?? 1000
  const maxMs = opts.reconnect?.maxMs ?? 30_000

  const handlers: ((msg: ServerMessage) => void)[] = []
  const openHandlers: (() => void)[] = []
  const closeHandlers: (() => void)[] = []
  const queue: string[] = []
  let sock: WebSocketLike | null = null
  let isOpen = false
  let closedByUser = false
  let attempt = 0
  let retryTimer: ReturnType<typeof setTimeout> | null = null

  function connect(): void {
    retryTimer = null
    const s = factory(opts.url)
    sock = s

    s.addEventListener('open', () => {
      if (sock !== s) return // a stale socket from a superseded attempt
      isOpen = true
      attempt = 0
      for (const json of queue) s.send(json)
      queue.length = 0
      openHandlers.forEach((h) => h())
    })

    s.addEventListener('close', () => {
      if (sock !== s) return
      isOpen = false
      closeHandlers.forEach((h) => h())
      if (closedByUser) return
      // Exponential backoff with a little jitter so a fleet of tabs doesn't stampede.
      const delay = Math.min(baseMs * 2 ** attempt, maxMs) + Math.random() * 250
      attempt += 1
      retryTimer = setTimeout(connect, delay)
    })

    s.addEventListener('message', (ev) => {
      if (sock !== s) return
      const data = (ev as { data: string }).data
      let msg: ServerMessage
      try {
        msg = parseServerMessage(data)
      } catch {
        return
      }
      handlers.forEach((h) => h(msg))
    })
  }

  connect()

  return {
    send: (msg) => {
      const json = JSON.stringify(msg)
      if (isOpen && sock) {
        sock.send(json)
      } else {
        queue.push(json)
      }
    },
    onMessage: (cb) => handlers.push(cb),
    onOpen: (cb) => openHandlers.push(cb),
    onClose: (cb) => closeHandlers.push(cb),
    close: () => {
      closedByUser = true
      if (retryTimer) clearTimeout(retryTimer)
      sock?.close()
    },
  }
}
