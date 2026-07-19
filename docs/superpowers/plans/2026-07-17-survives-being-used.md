# "Survives Being Used" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Take bool from "demos well" to Slack-level daily driver, in two phases: **Phase 1 (Tasks 1–8)** fixes the spine the 2026-07-17 cold-start audit found broken — DM identity, WS reconnect, session persistence/restore, mobile layout, dead slash commands, newcomer routing — gated by a CI job that drives the real stack end-to-end. **Phase 2 (Tasks 9–14)** builds the Slack-grade surface: click-a-human actions everywhere, visible connection state, a real channel browser, working link previews, channel-entry orientation, and the polish batch.

**Architecture:** Server-side fixes land at the IRC ingestion boundary (`IrcConnection`) and the WS switch (`ws.ts`); persistence uses the already-existing-but-unwired `channels` table plus a new `auto_connect` column; the client gets a reconnecting WS wrapper and a `session:targets` rehydration message. The CI gate is a dependency-light Node smoke script driving the real Docker image against a throwaway ergo IRC server — the audit, automated. Phase 2 rides the same rails: new `chan:list:results` protocol message fed by irc-framework's `channel list` events, one reusable `UserPopover` consuming existing store actions, and diagnosis-first tasks for the two silently-failing pipelines (MOTD numerics, link previews).

**Tech Stack:** Node 20/22, Fastify, irc-framework, better-sqlite3, zod (shared protocol), React 19 + Zustand, Vitest, Docker Compose, ergo (IRC server for CI), GitHub Actions.

**Spec:** `docs/superpowers/audits/2026-07-17-cold-start-audit.md` (findings B1–B7, F1–F3).

## Global Constraints

- `.js` extensions on all relative imports (ESM).
- No hardcoded colors — tokens from `styles/tokens.css`/`app.css` only.
- TDD: failing test → minimal impl → green → commit. Tests: `pnpm --filter @bool/server test`, `pnpm --filter @bool/client test`, `pnpm --filter @bool/shared test`.
- Keep the full suite green: `pnpm -r test` and `pnpm -r typecheck` before each commit.
- Branch: `feat/ux-overhaul`.
- All user-visible copy: plain English, zero IRC jargon (audit B7/F-class).
- CRLF-strip every string interpolated into a raw IRC line (`stripCrlf` in `connection.ts` — existing security posture).

**Verified current-state facts this plan relies on:**
- `IrcConnection.wire()` forwards privmsg/notice/action with `target: e.target` verbatim (`connection.ts:103-118`); `client.user.nick` holds own nick; test fixture pattern is `fakeClient()`/`makeConn()` in `connection.test.ts:6-37`.
- `ws.ts` `handleMessage` switch has NO cases for `user:away`/`user:invite`/`chan:names:req`; `chat:send` ignores `msg.notice` (`ws.ts:114-120`). The zod schemas for all three client messages already exist (`protocol.ts:52-54`) and are in `clientMessageSchema`.
- `ws-client.ts` has zero reconnect logic; `chat-store.init()` (`chat-store.ts:337-354`) creates it once and queues one `hello`.
- `schema.ts:18-24` defines `channels(id, network_id, name, joined)` — **read and written by nothing**.
- `networks` table has no `auto_connect` column; `index.ts` boot connects nothing.
- On WS subscribe, server sends only `net:list` + `read:list` (`ws.ts:43-45`); `getHistory(userId, networkId, target, limit, before)` exists in `messages.ts`.
- `Sidebar.tsx:211` wraps `.rail`+`.side` in `<div style={{ display: 'contents' }}>`; `base.css:69-84` mobile rules use child combinators (`.app > .rail`) which never match through the wrapper — root cause of audit B4.
- `MainPane.tsx:126-132` renders `EmptyState` (primitive supports `action: { label, onClick }`); `AppShell.tsx` owns `setNetworkSettingsOpen` and passes `onOpenNetworkSettings` to `Sidebar` only.
- `chat-store.ts` reducer `chan:join` with `self: true` creates the target but never selects it; `Sidebar.tsx:191-195` `networkUnread` sums ALL targets including `kind === 'status'` (ident noise badges — audit F3); `TargetState` lives in `store/types.ts`.
- `EmptyState` primitive: `{ title, description?, icon?, action? }`.
- Playwright harness exists (`packages/client/playwright.config.ts`, boots server+vite on a throwaway DB) but has never run in this environment; there is **no `.github/workflows/` directory at all**.
- `ConnectionBanner.tsx` shows "Connection lost — reconnecting…" whenever `connection === 'closed'` — currently a lie; after Task 3 it becomes true.

---

### Task 1: Key incoming DMs by counterparty, not by our own nick (audit B1)

**Files:**
- Modify: `packages/server/src/irc/connection.ts:103-118`
- Test: `packages/server/src/irc/connection.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `chat:msg` events whose `target` for private messages is always the **other** party. No schema change; every downstream consumer (persistence, hub, client store) inherits the fix.

- [ ] **Step 1: Write the failing tests** (append to `connection.test.ts`, reusing the existing `makeConn()` helper — own nick in the fixture is `bool`)

```ts
describe('IrcConnection — DM target normalization (audit B1)', () => {
  it('keys an incoming PM by the sender, not by our own nick', () => {
    const { client, out } = makeConn()
    // boolprobe717 sends us a PM: raw PRIVMSG target is OUR nick.
    client.emit('message', { type: 'privmsg', nick: 'ada', target: 'bool', message: 'psst', tags: {} })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg.target).toBe('ada')     // thread key = counterparty
    expect(msg.from).toBe('ada')
    expect(msg.self).toBe(false)
  })

  it('keys our own echoed PM by the recipient (unchanged)', () => {
    const { client, out } = makeConn()
    // echo-message: we sent a PM to ada; server echoes it back to us.
    client.emit('message', { type: 'privmsg', nick: 'bool', target: 'ada', message: 'hi', tags: {} })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg.target).toBe('ada')
    expect(msg.self).toBe(true)
  })

  it('normalizes case-insensitively (IRC nicks are caseless)', () => {
    const { client, out } = makeConn()
    client.emit('message', { type: 'privmsg', nick: 'ada', target: 'BOOL', message: 'yo', tags: {} })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg.target).toBe('ada')
  })

  it('leaves channel messages untouched', () => {
    const { client, out } = makeConn()
    client.emit('message', { type: 'privmsg', nick: 'ada', target: '#x', message: 'hi', tags: {} })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg.target).toBe('#x')
  })

  it('keys a NickServ notice by the service nick', () => {
    const { client, out } = makeConn()
    client.emit('message', { type: 'notice', nick: 'NickServ', target: 'bool', message: 'identify pls', tags: {} })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg.target).toBe('NickServ')
    expect(msg.kind).toBe('notice')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @bool/server test -- src/irc/connection.test.ts`
Expected: FAIL — first/third/fifth cases get `target: 'bool'`/`'BOOL'` (own nick).

- [ ] **Step 3: Minimal implementation**

In `connection.ts`, inside the `client.on('message', …)` handler, replace the sink call's `target` computation:

```ts
    client.on('message', (e: any) => {
      if (e.type !== 'privmsg' && e.type !== 'notice' && e.type !== 'action') return
      const self = !!e.nick && e.nick === client.user.nick
      const isChannel = typeof e.target === 'string' && (e.target.startsWith('#') || e.target.startsWith('&'))
      // A PM's raw target is the RECIPIENT. For incoming PMs that's our own
      // nick — useless as a thread key. Key PM threads by the counterparty.
      const target = !isChannel && !self && typeof e.target === 'string'
        && e.target.toLowerCase() === client.user.nick.toLowerCase()
          ? (e.nick ?? e.target)
          : e.target
      this.sink({
        type: 'chat:msg',
        networkId: nid,
        target,
        from: e.nick ?? '',
        kind: e.type,
        text: e.message ?? '',
        self,
        ...(e.tags?.msgid ? { msgid: e.tags.msgid } : {}),
        ...(typeof e.time === 'number' ? { time: e.time } : {}),
        ...(e.account ? { account: e.account } : {}),
        ...(e.tags?.['+draft/reply'] ? { replyTo: e.tags['+draft/reply'] } : {}),
      })
    })
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @bool/server test -- src/irc/connection.test.ts`
Expected: PASS (all existing + 5 new).

- [ ] **Step 5: Full server suite + typecheck + commit**

Run: `pnpm --filter @bool/server test && pnpm --filter @bool/server typecheck`

```bash
git add packages/server/src/irc/connection.ts packages/server/src/irc/connection.test.ts
git commit -m "fix(server): key incoming DMs by counterparty, not own nick (audit B1)"
```

---

### Task 2: Honor the notice flag; wire away/invite/names through the server (audit B6)

**Files:**
- Modify: `packages/server/src/irc/connection.ts` (new methods)
- Modify: `packages/server/src/irc/manager.ts` (passthroughs)
- Modify: `packages/server/src/ws.ts` (switch cases)
- Test: `packages/server/src/irc/connection.test.ts`, `packages/server/src/ws-irc.test.ts`

**Interfaces:**
- Consumes: existing client messages `user:away`, `user:invite`, `chan:names:req`, and `chat:send{notice:true}` (schemas already in `protocol.ts:28,52-54`).
- Produces on `IrcConnection`: `notice(target: string, text: string): void`, `setAway(message?: string): void`, `invite(nick: string, channel: string): void`, `requestNames(channel: string): void`.
- Produces on `IrcManager` (all `(userId: string, networkId: number, …) => boolean`, returning false when not connected, mirroring `say`): `notice(userId, networkId, target, text)`, `setAway(userId, networkId, message?)`, `invite(userId, networkId, nick, channel)`, `requestNames(userId, networkId, channel)`.

**Note:** `requestNames` sends `NAMES <channel>`; irc-framework replies via its `userlist` event, which `wire()` already forwards as `chan:names` — so `/names` refreshes the member list end-to-end with no new server→client message.

- [ ] **Step 1: Write the failing connection tests** (append to `connection.test.ts`)

```ts
describe('IrcConnection — notice/away/invite/names (audit B6)', () => {
  it('notice() sends a NOTICE, not a PRIVMSG', () => {
    const { conn, client } = makeConn()
    conn.notice('ada', 'heads up')
    expect(client.raw).toHaveBeenCalledWith('NOTICE ada :heads up')
    expect(client.say).not.toHaveBeenCalled()
  })
  it('setAway() sends AWAY with and without a message', () => {
    const { conn, client } = makeConn()
    conn.setAway('brb lunch')
    expect(client.raw).toHaveBeenCalledWith('AWAY :brb lunch')
    conn.setAway()
    expect(client.raw).toHaveBeenCalledWith('AWAY')
  })
  it('invite() sends INVITE nick channel', () => {
    const { conn, client } = makeConn()
    conn.invite('ada', '#dev')
    expect(client.raw).toHaveBeenCalledWith('INVITE ada #dev')
  })
  it('requestNames() sends NAMES channel', () => {
    const { conn, client } = makeConn()
    conn.requestNames('#dev')
    expect(client.raw).toHaveBeenCalledWith('NAMES #dev')
  })
  it('CRLF is stripped from all raw args (no command injection)', () => {
    const { conn, client } = makeConn()
    conn.notice('ada\r\nQUIT', 'x\r\ny')
    expect(client.raw).toHaveBeenCalledWith('NOTICE adaQUIT :xy')
    conn.setAway('a\r\nb')
    expect(client.raw).toHaveBeenCalledWith('AWAY :ab')
    conn.invite('a\rb', '#c\nd')
    expect(client.raw).toHaveBeenCalledWith('INVITE ab #cd')
  })
})
```

- [ ] **Step 2: Run to verify fail**

Run: `pnpm --filter @bool/server test -- src/irc/connection.test.ts`
Expected: FAIL — `conn.notice is not a function` etc.

- [ ] **Step 3: Implement the connection methods** (in `connection.ts`, next to `whois()`; follow the existing raw+stripCrlf idiom)

```ts
  notice(target: string, text: string): void {
    this.client?.raw(`NOTICE ${stripCrlf(target)} :${stripCrlf(text)}`)
  }
  setAway(message?: string): void {
    this.client?.raw(message ? `AWAY :${stripCrlf(message)}` : 'AWAY')
  }
  invite(nick: string, channel: string): void {
    this.client?.raw(`INVITE ${stripCrlf(nick)} ${stripCrlf(channel)}`)
  }
  requestNames(channel: string): void {
    this.client?.raw(`NAMES ${stripCrlf(channel)}`)
  }
```

- [ ] **Step 4: Add manager passthroughs** (in `manager.ts`, next to `whois`; identical shape)

```ts
  notice(userId: string, networkId: number, target: string, text: string): boolean {
    const c = this.conns.get(keyOf(userId, networkId))
    if (!c || !c.isConnected()) return false
    c.notice(target, text)
    return true
  }
  setAway(userId: string, networkId: number, message?: string): boolean {
    const c = this.conns.get(keyOf(userId, networkId))
    if (!c || !c.isConnected()) return false
    c.setAway(message)
    return true
  }
  invite(userId: string, networkId: number, nick: string, channel: string): boolean {
    const c = this.conns.get(keyOf(userId, networkId))
    if (!c || !c.isConnected()) return false
    c.invite(nick, channel)
    return true
  }
  requestNames(userId: string, networkId: number, channel: string): boolean {
    const c = this.conns.get(keyOf(userId, networkId))
    if (!c || !c.isConnected()) return false
    c.requestNames(channel)
    return true
  }
```

- [ ] **Step 5: Wire the WS switch** (in `ws.ts` `handleMessage`, after the `chat:send` case; also patch `chat:send` itself)

Replace the `chat:send` case body:

```ts
        case 'chat:send': {
          const ok = msg.action
            ? ircManager.sendAction(userId, msg.networkId, msg.target, msg.text)
            : msg.notice
              ? ircManager.notice(userId, msg.networkId, msg.target, msg.text)
              : ircManager.say(userId, msg.networkId, msg.target, msg.text, msg.replyTo)
          if (!ok) send({ type: 'net:error', networkId: msg.networkId, message: 'not connected' })
          break
        }
```

Add the three new cases (each reports `not connected` like `chat:send` does — silence was the audit's core complaint):

```ts
        case 'user:away': {
          const ok = ircManager.setAway(userId, msg.networkId, msg.message)
          if (!ok) send({ type: 'net:error', networkId: msg.networkId, message: 'not connected' })
          break
        }
        case 'user:invite': {
          const ok = ircManager.invite(userId, msg.networkId, msg.nick, msg.channel)
          if (!ok) send({ type: 'net:error', networkId: msg.networkId, message: 'not connected' })
          break
        }
        case 'chan:names:req': {
          const ok = ircManager.requestNames(userId, msg.networkId, msg.channel)
          if (!ok) send({ type: 'net:error', networkId: msg.networkId, message: 'not connected' })
          break
        }
```

- [ ] **Step 6: Add WS-level tests.** Open `packages/server/src/ws-irc.test.ts`, copy the existing test pattern for `chat:send` (how it builds a socket/session and asserts on the manager or fake IRC client), and add cases asserting: `chat:send{notice:true}` reaches `notice()`; `user:away` reaches `setAway()`; `chan:names:req` reaches `requestNames()`; each replies `net:error` when the network is not connected. Mirror the file's existing setup verbatim — do not invent a new harness.

- [ ] **Step 7: Run everything**

Run: `pnpm --filter @bool/server test && pnpm --filter @bool/server typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add packages/server/src/irc/connection.ts packages/server/src/irc/connection.test.ts packages/server/src/irc/manager.ts packages/server/src/ws.ts packages/server/src/ws-irc.test.ts
git commit -m "feat(server): honor notice flag; wire /away /invite /names through IRC (audit B6)"
```

---

### Task 3: WS auto-reconnect with backoff (audit B2)

**Files:**
- Modify: `packages/client/src/ws-client.ts`
- Modify: `packages/client/src/store/chat-store.ts:337-354` (`init()`)
- Test: `packages/client/src/ws-client.test.ts`

**Interfaces:**
- `createWsClient(opts)` keeps its exact signature and return type (`WsClient`); reconnection is internal. New optional opts: `reconnect?: { baseMs?: number; maxMs?: number }` (defaults 1000 / 30000).
- Behavior contract for consumers: `onOpen` fires on EVERY (re)connect; `onClose` on every drop; `close()` stops reconnection permanently; `send()` while disconnected queues and flushes on next open.
- `chat-store.init()` sends `hello` inside `onOpen` (so it re-registers per connection) instead of one queued send.

- [ ] **Step 1: Write the failing tests** (append to `ws-client.test.ts`; reuse the file's existing fake-socket helper if one exists — check the top of the file first and mirror it. A self-contained fake:)

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createWsClient, type WebSocketLike } from './ws-client.js'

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
```

- [ ] **Step 2: Run to verify fail**

Run: `pnpm --filter @bool/client test -- src/ws-client.test.ts`
Expected: FAIL — factory called once, never again.

- [ ] **Step 3: Implement** — replace the body of `createWsClient` (keep `WebSocketLike`/`WsClient` exports untouched):

```ts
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
```

- [ ] **Step 4: Re-register on every open** — in `chat-store.ts` `init()`, replace the tail:

```ts
      client.onOpen(() => {
        set({ connection: 'open' })
        // Re-sent on every (re)connect: the server subscribes + replays state per socket.
        client.send({ type: 'hello', clientVersion: PROTOCOL_VERSION })
      })
      client.onClose(() => set({ connection: 'closed' }))

      client.onMessage((msg: ServerMessage) => {
        set((state) => reduceServerMessage(state, msg))
      })
```

(Delete the old trailing `client.send({ type: 'hello', … })` line — it's inside `onOpen` now.)

- [ ] **Step 5: Run the client suite**

Run: `pnpm --filter @bool/client test && pnpm --filter @bool/client typecheck`
Expected: PASS. If an existing chat-store test asserted the queued-hello behavior, update it to fire the fake socket's `open` first — the contract is now "hello per open".

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/ws-client.ts packages/client/src/ws-client.test.ts packages/client/src/store/chat-store.ts
git commit -m "feat(client): WS auto-reconnect with capped backoff; hello per connection (audit B2)"
```

---

### Task 4: Persist joined channels + resume IRC on boot (audit B3, server half)

**Files:**
- Create: `packages/server/src/channel-state.ts` + `channel-state.test.ts`
- Modify: `packages/server/src/schema.ts` (guarded `auto_connect` column)
- Modify: `packages/server/src/networks.ts` (`setAutoConnect`, `listAutoConnect`)
- Modify: `packages/server/src/irc/manager.ts` (persist joins/parts; rejoin on registered; `resumeAll`)
- Modify: `packages/server/src/ws.ts` (`net:connect`/`net:disconnect` set the flag)
- Modify: `packages/server/src/index.ts` (call `resumeAll` at boot)
- Test: `packages/server/src/irc/manager.test.ts` (extend, mirroring its existing fake-factory pattern)

**Interfaces:**
- `channel-state.ts` produces:
  `upsertJoined(networkId: number, name: string): void` (INSERT … ON CONFLICT SET joined=1),
  `markParted(networkId: number, name: string): void` (UPDATE joined=0),
  `listJoined(networkId: number): string[]`.
- `networks.ts` produces: `setAutoConnect(userId: string, networkId: number, on: boolean): void`, `listAutoConnect(): Array<{ userId: string; networkId: number }>` (all users — used at boot).
- `manager.ts` produces: `resumeAll(): void`.

- [ ] **Step 1: Schema.** In `schema.ts`, after the existing `CREATE TABLE` block, add a guarded migration (`better-sqlite3`; the file's `ensureAppSchema` runs at boot):

```ts
  // auto_connect: 1 = operator had this network connected; resume it on boot.
  const cols = db.prepare(`PRAGMA table_info(networks)`).all() as { name: string }[]
  if (!cols.some((c) => c.name === 'auto_connect')) {
    db.exec(`ALTER TABLE networks ADD COLUMN auto_connect INTEGER NOT NULL DEFAULT 0`)
  }
```

- [ ] **Step 2: Write failing channel-state tests**

```ts
// packages/server/src/channel-state.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { upsertJoined, markParted, listJoined } from './channel-state.js'
// Mirror how networks.test.ts / messages.test.ts obtain a fresh test DB
// (in-memory BOOL_DB + ensureAppSchema) — copy that file's beforeEach verbatim.

describe('channel-state', () => {
  it('upsert + list round-trips and is idempotent', () => {
    upsertJoined(1, '#dev')
    upsertJoined(1, '#dev')
    upsertJoined(1, '##ops')
    expect(listJoined(1).sort()).toEqual(['##ops', '#dev'].sort())
  })
  it('markParted removes from the joined list but keeps the row', () => {
    upsertJoined(1, '#dev')
    markParted(1, '#dev')
    expect(listJoined(1)).toEqual([])
    upsertJoined(1, '#dev') // rejoin flips it back
    expect(listJoined(1)).toEqual(['#dev'])
  })
  it('scopes by network', () => {
    upsertJoined(1, '#dev')
    upsertJoined(2, '#dev')
    markParted(1, '#dev')
    expect(listJoined(2)).toEqual(['#dev'])
  })
})
```

- [ ] **Step 3: Run to verify fail**, then implement `channel-state.ts`:

```ts
// packages/server/src/channel-state.ts
import { getDb } from './db.js'

export function upsertJoined(networkId: number, name: string): void {
  getDb().prepare(`
    INSERT INTO channels (network_id, name, joined) VALUES (?, ?, 1)
    ON CONFLICT(network_id, name) DO UPDATE SET joined = 1
  `).run(networkId, name)
}

export function markParted(networkId: number, name: string): void {
  getDb().prepare(`UPDATE channels SET joined = 0 WHERE network_id = ? AND name = ?`).run(networkId, name)
}

export function listJoined(networkId: number): string[] {
  const rows = getDb().prepare(`SELECT name FROM channels WHERE network_id = ? AND joined = 1 ORDER BY name`).all(networkId) as { name: string }[]
  return rows.map((r) => r.name)
}
```

Run: `pnpm --filter @bool/server test -- src/channel-state.test.ts` → PASS.

- [ ] **Step 4: networks.ts additions**

```ts
export function setAutoConnect(userId: string, networkId: number, on: boolean): void {
  getDb().prepare(`UPDATE networks SET auto_connect = ? WHERE user_id = ? AND id = ?`).run(on ? 1 : 0, userId, networkId)
}

export function listAutoConnect(): Array<{ userId: string; networkId: number }> {
  const rows = getDb().prepare(`SELECT user_id, id FROM networks WHERE auto_connect = 1`).all() as { user_id: string; id: number }[]
  return rows.map((r) => ({ userId: r.user_id, networkId: r.id }))
}
```

- [ ] **Step 5: Manager — persist membership and rejoin.** In `manager.ts`:

Imports: `import { upsertJoined, markParted, listJoined } from '../channel-state.js'` and `import { listAutoConnect } from '../networks.js'`.

Inside `persistingSink` (before `this.hub.publish(userId, msg)`), track membership and rejoin on registration:

```ts
      if (msg.type === 'chan:join' && msg.self) upsertJoined(msg.networkId, msg.channel)
      if (msg.type === 'chan:part' && msg.nick === conn.currentNick()) markParted(msg.networkId, msg.channel)
      if (msg.type === 'net:state' && msg.state === 'registered') {
        // Rejoin every persisted channel after (re)registration — this is what
        // makes an IRC session resume across server restarts (audit B3).
        for (const ch of listJoined(msg.networkId)) conn.join(ch)
      }
```

Add the boot resume method:

```ts
  /** Reconnect every network the operator had running (called once at boot). */
  resumeAll(): void {
    for (const { userId, networkId } of listAutoConnect()) {
      try {
        this.connectNetwork(userId, networkId)
      } catch (err) {
        console.error(`[IrcManager] resume failed for network ${networkId}`, err)
      }
    }
  }
```

- [ ] **Step 6: ws.ts flips the flag** — in the `net:connect` / `net:disconnect` cases:

```ts
        case 'net:connect':
          ircManager.connectNetwork(userId, msg.networkId)
          setAutoConnect(userId, msg.networkId, true)
          break
        case 'net:disconnect':
          ircManager.disconnectNetwork(userId, msg.networkId)
          setAutoConnect(userId, msg.networkId, false)
          sendNetList()
          break
```

(Import `setAutoConnect` from `./networks.js`.)

- [ ] **Step 7: index.ts boot** — inside the existing `.then((address) => { … })` after `startRetention()`:

```ts
      import('./irc/singleton.js').then(({ ircManager }) => ircManager.resumeAll())
```

(Static import is fine too if it doesn't create a cycle — check how `ws.ts` imports the singleton and mirror it.)

- [ ] **Step 8: Manager tests.** Open `manager.test.ts`, mirror its existing fake-factory setup, and add:
  - after `connectNetwork` + fake `registered` + fake self-`join` of `#a`: `listJoined(networkId)` contains `#a`;
  - after fake self-`part`: it doesn't;
  - a second `registered` emission (simulating reconnect) calls `join('#a')` on the fake client again (spy on the connection's underlying fake client `join`).

- [ ] **Step 9: Full suite + typecheck + commit**

Run: `pnpm --filter @bool/server test && pnpm --filter @bool/server typecheck`

```bash
git add packages/server/src/channel-state.ts packages/server/src/channel-state.test.ts packages/server/src/schema.ts packages/server/src/networks.ts packages/server/src/irc/manager.ts packages/server/src/irc/manager.test.ts packages/server/src/ws.ts packages/server/src/index.ts
git commit -m "feat(server): persist joined channels, auto_connect flag, resume IRC on boot (audit B3)"
```

---

### Task 5: Session snapshot on WS subscribe — client world survives refresh (audit B3, client half)

**Files:**
- Modify: `packages/shared/src/protocol.ts` (new `session:targets` server message)
- Modify: `packages/server/src/messages.ts` (`listRecentTargets`)
- Modify: `packages/server/src/ws.ts` (send snapshot on subscribe)
- Modify: `packages/client/src/store/chat-store.ts` (reducer case)
- Test: `packages/shared/src/protocol.test.ts` (or wherever schema tests live — `ls packages/shared/src` first), `packages/server/src/messages.test.ts`, `packages/client/src/store/chat-store.test.ts`

**Interfaces:**
- Protocol produces `sessionTargetsSchema`:
  `{ type: 'session:targets', targets: Array<{ networkId: number; target: string; kind: 'channel' | 'pm' | 'status'; unread: number }> }` — added to `serverMessageSchema` union.
- `messages.ts` produces `listRecentTargets(userId: string, limit = 50): Array<{ networkId: number; target: string; kind: 'channel' | 'pm' | 'status'; unread: number }>` — distinct targets from the messages table (last 30 days), `unread` = messages newer than the read marker.
- Client reducer creates missing targets from the snapshot without clobbering existing ones.

- [ ] **Step 1: Protocol schema (+ failing parse test)**

In `protocol.ts` near the other server schemas:

```ts
export const sessionTargetsSchema = z.object({
  type: z.literal('session:targets'),
  targets: z.array(z.object({
    networkId: z.number().int(),
    target: z.string(),
    kind: z.enum(['channel', 'pm', 'status']),
    unread: z.number().int(),
  })),
})
```

Add `sessionTargetsSchema` to the `serverMessageSchema` `discriminatedUnion` array. Test (in the shared package's existing schema test file):

```ts
it('parses session:targets', () => {
  const msg = parseServerMessage(JSON.stringify({
    type: 'session:targets',
    targets: [{ networkId: 1, target: '#dev', kind: 'channel', unread: 3 }],
  }))
  expect(msg.type).toBe('session:targets')
})
```

- [ ] **Step 2: `listRecentTargets` (+ failing test in `messages.test.ts`, mirroring its DB setup)**

```ts
export function listRecentTargets(
  userId: string,
  limit = 50,
): Array<{ networkId: number; target: string; kind: 'channel' | 'pm' | 'status'; unread: number }> {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000
  const rows = getDb().prepare(`
    SELECT m.network_id AS networkId, m.target AS target,
           SUM(CASE WHEN m.ts > COALESCE(r.ts, 0) AND m.sender != '' THEN 1 ELSE 0 END) AS unread
    FROM messages m
    LEFT JOIN read_markers r
      ON r.user_id = m.user_id AND r.network_id = m.network_id AND r.target = m.target
    WHERE m.user_id = ? AND m.ts > ?
    GROUP BY m.network_id, m.target
    ORDER BY MAX(m.ts) DESC
    LIMIT ?
  `).all(userId, cutoff, limit) as Array<{ networkId: number; target: string; unread: number }>
  return rows.map((r) => ({
    ...r,
    kind: r.target === '*' ? 'status' as const
      : r.target.startsWith('#') || r.target.startsWith('&') ? 'channel' as const : 'pm' as const,
  }))
}
```

Check `read_markers`'s actual column names in `schema.ts` before writing the JOIN (`user_id`/`network_id`/`target`/`ts` expected — adjust to reality if they differ). Test: store 2 messages for `#a` + 1 for `ada`, set a read marker covering the first `#a` message, expect `[{target:'#a',unread:1,kind:'channel'},{target:'ada',unread:1,kind:'pm'}]` (order by recency).

- [ ] **Step 3: Send on subscribe** — in `ws.ts` right after `send({ type: 'read:list', … })`:

```ts
    send({ type: 'session:targets', targets: listRecentTargets(userId) })
```

(Import `listRecentTargets` from `./messages.js`.) This runs on every socket connect — which after Task 3 includes every reconnect, so a refresh-free reconnect also re-syncs.

- [ ] **Step 4: Client reducer (+ failing store test)**

Test (mirroring `chat-store.test.ts` conventions):

```ts
it('session:targets creates missing targets but never clobbers live ones', () => {
  // live target with unread 5 exists
  useChat.setState({ targets: { '1:#dev': { networkId: 1, target: '#dev', kind: 'channel', unread: 5 } } } as any)
  const partial = (reduceServerMessage as any) // if not exported, drive via the ws fake instead — mirror how other reducer tests inject messages
  // Preferred: drive through the store's message path the way existing tests do.
  // Assert: '1:#dev' keeps unread 5; '1:ada' appears with unread 2, kind 'pm'.
})
```

(The file already has a pattern for feeding server messages into the store — a fake socket factory whose `message` event is fired. Reuse it; do not export the reducer just for tests.)

Reducer case in `chat-store.ts`:

```ts
    case 'session:targets': {
      const targets = { ...state.targets }
      for (const t of msg.targets) {
        const key = targetKey(t.networkId, t.target)
        if (!targets[key]) {
          targets[key] = { networkId: t.networkId, target: t.target, kind: t.kind, unread: t.unread }
        }
      }
      return { targets }
    }
```

- [ ] **Step 5: Selecting a restored target must load its history.** Verify (don't assume): grep `loadHistory` in `components/` — `MessageList.tsx` calls it when a selected target has no messages (the audit saw its "Loading history" status). If the call is gated on something snapshot targets lack, fix the gate. Add/keep one jsdom test: select a target that has zero messages → `history:request` is sent (assert via the fake socket's `sent` list).

- [ ] **Step 6: Full suites + typecheck + commit**

Run: `pnpm --filter @bool/shared test && pnpm --filter @bool/server test && pnpm --filter @bool/client test && pnpm -r typecheck`

```bash
git add packages/shared/src/protocol.ts packages/shared/src/*.test.ts packages/server/src/messages.ts packages/server/src/messages.test.ts packages/server/src/ws.ts packages/client/src/store/chat-store.ts packages/client/src/store/chat-store.test.ts
git commit -m "feat: session:targets snapshot — channels/DMs/unreads survive restart+refresh (audit B3)"
```

---

### Task 6: Fix the mobile drawer (audit B4)

**Files:**
- Modify: `packages/client/src/components/Sidebar.tsx:211` (wrapper → fragment)
- Modify: `packages/client/src/styles/base.css:69-84` (defensive selector loosening)
- Test: `packages/client/src/components/AppShell.test.tsx` (or create alongside if absent — check `ls packages/client/src/components/ | grep AppShell` first)
- Create: `packages/client/e2e/mobile-drawer.spec.ts`

**Root cause (verified):** `Sidebar` returns `<div style={{ display: 'contents' }}>…</div>`. `display: contents` erases the box for *layout* (desktop grid works) but NOT for *selector matching* — `base.css`'s mobile rules `.app > .rail` / `.app > .side` never match, so at ≤760px the columns collapse (`grid-template-columns: 1fr`) while rail+side stay in flow → the stacked mess in audit shot 08.

**Interfaces:** none — pure structure/CSS fix.

- [ ] **Step 1: Write the failing structural test** (jsdom CAN catch this — the child combinator is the regression):

```tsx
it('renders .rail and .side as DIRECT children of .app (mobile CSS depends on it)', () => {
  seedStore() // mirror the file's existing store setup
  render(<AppShell />)
  const app = document.querySelector('.app')!
  expect(app.querySelector(':scope > .rail')).not.toBeNull()
  expect(app.querySelector(':scope > .side')).not.toBeNull()
})
```

- [ ] **Step 2: Run to verify fail**

Run: `pnpm --filter @bool/client test -- src/components/AppShell.test.tsx`
Expected: FAIL — both are grandchildren via the `display: contents` div.

- [ ] **Step 3: Fix.** In `Sidebar.tsx`, replace the wrapper:

```tsx
  return (
    <>
      {/* Network rail */}
      <nav className="rail" aria-label="Networks">
      …
      </aside>
    </>
  )
```

(The div has no class, ref, or handlers — a fragment is a drop-in.) Then in `base.css`, loosen the four child combinators as a belt-and-suspenders (any future wrapper won't silently re-break mobile):
`.app > .rail` → `.app .rail`, `.app > .side` → `.app .side`, `.app.drawer-open > .rail` → `.app.drawer-open .rail`, `.app.drawer-open > .side` → `.app.drawer-open .side`.

- [ ] **Step 4: Run tests**

Run: `pnpm --filter @bool/client test && pnpm --filter @bool/client typecheck`
Expected: PASS.

- [ ] **Step 5: Playwright spec** (real-browser proof; the harness boots server+vite itself):

```ts
// packages/client/e2e/mobile-drawer.spec.ts
import { test, expect } from '@playwright/test'
import { signUpAndEnter } from './helpers' // check helpers.ts for the real export name & signature first

test.use({ viewport: { width: 390, height: 844 } })

test('mobile: sidebar is off-canvas until the drawer toggle opens it', async ({ page }) => {
  await signUpAndEnter(page)
  const rail = page.locator('.rail')
  // Off-canvas: translated fully out of the viewport.
  await expect(rail).not.toBeInViewport()
  await page.locator('.drawer-toggle').click()
  await expect(rail).toBeInViewport()
  await expect(page.locator('.side')).toBeInViewport()
})
```

Run: `pnpm --filter @bool/client exec playwright test e2e/mobile-drawer.spec.ts` (install browsers first with `pnpm --filter @bool/client exec playwright install chromium` — if the environment cannot install browsers, note it in the task report; the jsdom test in Step 1 is the mandatory gate).

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/components/Sidebar.tsx packages/client/src/styles/base.css packages/client/src/components/AppShell.test.tsx packages/client/e2e/mobile-drawer.spec.ts
git commit -m "fix(client): mobile drawer — display:contents wrapper broke .app > .rail selectors (audit B4)"
```

---

### Task 7: Zero-state routing, join-opens-channel, mention & noise-free badges (audit B7 + F1 + F2 + F3)

**Files:**
- Modify: `packages/client/src/components/MainPane.tsx` (zero-state CTA), `AppShell.tsx` (prop + event listener + title effect), `CommandPalette.tsx` (Add-network action), `Sidebar.tsx` (badge logic)
- Modify: `packages/client/src/store/chat-store.ts` + `store/types.ts` (pending-join select, mention counting)
- Modify: `packages/client/src/styles/app.css` (mention badge color)
- Test: `packages/client/src/components/MainPane.test.tsx`, `CommandPalette.test.tsx`, `Sidebar.test.tsx`, `store/chat-store.test.ts` (extend each, mirroring existing conventions)

**Interfaces:**
- `MainPaneProps` gains `onOpenNetworkSettings?: () => void` (AppShell already owns the handler and passes it to Sidebar — reuse the same `openNetworkSettings` callback).
- `TargetState` (in `store/types.ts`) gains `mentions?: number` (optional so no other construction site needs edits).
- New DOM event: `document.dispatchEvent(new CustomEvent('bool:open-network-dir'))` — mirrors the existing `bool:open-search` pattern (`CommandPalette.tsx:205`); AppShell listens and opens the network dialog.

- [ ] **Step 1: Failing tests — zero-state routing**

Append to `MainPane.test.tsx` (mirror its store seeding):

```tsx
it('with zero networks, the empty state routes to the network directory', () => {
  // store with NO networks
  const onOpen = vi.fn()
  render(<MainPane onOpenNetworkSettings={onOpen} />)
  expect(screen.getByText(/connect to a network/i)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /browse networks/i }))
  expect(onOpen).toHaveBeenCalled()
})

it('with networks but nothing selected, keeps the pick-a-channel copy', () => {
  seedStore() // has a network
  render(<MainPane onOpenNetworkSettings={() => {}} />)
  expect(screen.getByText(/pick a channel/i)).toBeInTheDocument()
})
```

Append to `CommandPalette.test.tsx`:

```tsx
it('offers an "Add a network" action that fires bool:open-network-dir', () => {
  seedStore()
  const spy = vi.fn()
  document.addEventListener('bool:open-network-dir', spy)
  render(<CommandPalette open onClose={() => {}} />)
  fireEvent.click(screen.getByText('Add a network'))
  expect(spy).toHaveBeenCalled()
  document.removeEventListener('bool:open-network-dir', spy)
})
```

- [ ] **Step 2: Implement zero-state routing**

`MainPane.tsx` — add the prop and branch the empty state:

```tsx
export interface MainPaneProps {
  drawerOpen?: boolean
  onToggleDrawer?: () => void
  onOpenNetworkSettings?: () => void
}
```

```tsx
      ) : (
        <div className="msgs-empty-wrap">
          {Object.keys(networks).length === 0 ? (
            <EmptyState
              title="Connect to a network to get started"
              description="bool talks to IRC networks — communities full of channels. Pick one from the directory and you'll be chatting in under a minute."
              action={onOpenNetworkSettings
                ? { label: 'Browse networks', onClick: onOpenNetworkSettings }
                : undefined}
            />
          ) : (
            <EmptyState
              title="Pick a channel to start chatting"
              description="Choose a channel or direct message from the sidebar, or press ⌘K to jump anywhere."
            />
          )}
        </div>
      )
```

(`networks` via `const networks = useChat((s) => s.networks)` — the component already imports `useChat`.) In `AppShell.tsx` pass it: `<MainPane drawerOpen={drawerOpen} onToggleDrawer={onToggleDrawer} onOpenNetworkSettings={openNetworkSettings} />`, and add the palette-event listener next to the `bool:open-search` one:

```tsx
  useEffect(() => {
    const onOpenDir = () => setNetworkSettingsOpen(true)
    document.addEventListener('bool:open-network-dir', onOpenDir)
    return () => document.removeEventListener('bool:open-network-dir', onOpenDir)
  }, [])
```

`CommandPalette.tsx` — in the Actions `CommandGroup` (next to the Keyboard-shortcuts row), add:

```tsx
                <CommandItem
                  id={optionId('add-network')}
                  {...({ role: 'option' } as any)}
                  value="add-network"
                  onSelect={() => { document.dispatchEvent(new CustomEvent('bool:open-network-dir')); onClose() }}
                  className="cp-item"
                  keywords={['add', 'network', 'connect', 'server', 'irc', 'join']}
                >
                  <span className="cp-icon cp-icon-act" aria-hidden>+</span>
                  <span className="cp-main">
                    <span className="cp-name">Add a network</span>
                    <span className="cp-sub">Browse the network directory</span>
                  </span>
                </CommandItem>
```

Run the two test files → PASS.

- [ ] **Step 3: Failing tests — join opens the channel (F1)**

Append to `chat-store.test.ts` (using the file's fake-socket message-injection pattern):

```ts
it('join() selects the channel once the server confirms our join', () => {
  // init store with fake socket, add network 1
  useChat.getState().join(1, '#dev')
  // server confirms:
  fireServerMessage({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'me', self: true })
  expect(useChat.getState().selected).toBe('1:#dev')
})

it('a rejoin replayed by the server does NOT yank selection', () => {
  useChat.getState().select('1:#other')
  fireServerMessage({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'me', self: true })
  expect(useChat.getState().selected).toBe('1:#other')
})
```

Implement in `chat-store.ts`: module-level `let _pendingJoin: string | null = null`; in the `join` action set `_pendingJoin = targetKey(networkId, channel).toLowerCase()`; in the reducer's `chan:join` `self` branch:

```ts
      if (msg.self) {
        const select = _pendingJoin === key.toLowerCase()
        if (select) _pendingJoin = null
        return {
          ...(select ? { selected: key } : {}),
          targets: { …existing object spread unchanged… },
        }
      }
```

(Server-initiated rejoins — Task 4's resume — never match `_pendingJoin`, so reconnection doesn't steal focus.)

- [ ] **Step 4: Failing tests — mentions & badge noise (F2 + F3)**

`chat-store.test.ts`:

```ts
it('counts a mention when an unselected channel message contains our nick', () => {
  // network 1 nick is 'me' (from net:list fixture); selected elsewhere
  fireServerMessage({ type: 'chat:msg', networkId: 1, target: '#dev', from: 'ada', kind: 'privmsg', text: 'hey me: look', self: false })
  const t = useChat.getState().targets['1:#dev']!
  expect(t.unread).toBe(1)
  expect(t.mentions).toBe(1)
})

it('does not count substring false-positives (nick "me" inside "some")', () => {
  fireServerMessage({ type: 'chat:msg', networkId: 1, target: '#dev', from: 'ada', kind: 'privmsg', text: 'awesome stuff', self: false })
  expect(useChat.getState().targets['1:#dev']!.mentions ?? 0).toBe(0)
})

it('select() clears mentions along with unread', () => { /* bump then select, expect 0 */ })
```

`Sidebar.test.tsx`:

```tsx
it('rail badge excludes server/status noise', () => {
  // seed: network 1 with '1:*' unread 4 and '1:#dev' unread 2
  render(<Sidebar onOpenNetworkSettings={() => {}} />)
  expect(screen.getByText('2')).toBeInTheDocument()   // rail badge = 2, not 6
  expect(screen.queryByText('6')).not.toBeInTheDocument()
})

it('a channel with mentions gets the mention badge class', () => {
  // seed '1:#dev' with unread 2, mentions 1
  render(<Sidebar onOpenNetworkSettings={() => {}} />)
  const badge = screen.getByText('2')
  expect(badge.className).toContain('mention')
})
```

- [ ] **Step 5: Implement mentions + badges**

`store/types.ts`: add `mentions?: number` to `TargetState`.

`chat-store.ts` — helper above the reducer:

```ts
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function mentionsNick(body: string, nick: string | undefined): boolean {
  if (!nick) return false
  // IRC nick boundary: not preceded/followed by nick-ish chars ([A-Za-z0-9_\-\[\]\\^{}|`]).
  const nickChar = 'A-Za-z0-9_\\-\\[\\]\\\\^{}|`'
  return new RegExp(`(^|[^${nickChar}])${escapeRegExp(nick)}([^${nickChar}]|$)`, 'i').test(body)
}
```

In the `chat:msg` case, alongside the unread bump:

```ts
      const ownNick = state.networks[msg.networkId]?.nick
      const isMention = shouldBumpUnread && msg.kind !== 'notice' && mentionsNick(msg.text, ownNick)
      const mentions = (existingTarget?.mentions ?? 0) + (isMention ? 1 : 0)
```

…and include `mentions` in the constructed target. In `select()` and `markRead()`, reset `mentions: 0` wherever `unread: 0` is set.

`Sidebar.tsx` — `networkUnread` filters noise:

```ts
      .filter((t) => t.networkId === id && t.kind !== 'status')
      .reduce((sum, t) => sum + t.unread, 0)
```

…and the channel-row badge (line ~49) becomes:

```tsx
        <span className={`b${(target.mentions ?? 0) > 0 ? ' mention' : ''}`}>{target.unread}</span>
```

`app.css` — next to the existing `.chan` badge rules (grep `.b {` under the sidebar section):

```css
.chan .b.mention {
  background: var(--amber);
  color: var(--on-accent);
}
```

- [ ] **Step 6: Tab-title unread count.** In `AppShell.tsx`:

```tsx
  const unreadTotal = useChat((s) =>
    Object.values(s.targets).reduce((n, t) => (t.kind === 'status' ? n : n + t.unread), 0))
  const mentionTotal = useChat((s) =>
    Object.values(s.targets).reduce((n, t) => (t.kind === 'status' ? n : n + (t.mentions ?? 0)), 0))

  useEffect(() => {
    document.title = mentionTotal > 0 ? `(${mentionTotal}) • bool`
      : unreadTotal > 0 ? `(${unreadTotal}) bool` : 'bool'
  }, [unreadTotal, mentionTotal])
```

Test (in `AppShell.test.tsx`): seed a target with unread 3 → render → `expect(document.title).toBe('(3) bool')`; bump mentions → `(1) • bool`.

- [ ] **Step 7: Full client suite + typecheck + commit**

Run: `pnpm --filter @bool/client test && pnpm --filter @bool/client typecheck`

```bash
git add packages/client/src/components/MainPane.tsx packages/client/src/components/MainPane.test.tsx packages/client/src/components/AppShell.tsx packages/client/src/components/AppShell.test.tsx packages/client/src/components/CommandPalette.tsx packages/client/src/components/CommandPalette.test.tsx packages/client/src/components/Sidebar.tsx packages/client/src/components/Sidebar.test.tsx packages/client/src/store/chat-store.ts packages/client/src/store/chat-store.test.ts packages/client/src/store/types.ts packages/client/src/styles/app.css
git commit -m "feat(client): zero-state routes to directory; join opens channel; mention badges + honest counts (audit B7,F1-F3)"
```

---

### Task 8: CI reality gate — the audit, automated

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `docker-compose.ci.yml`
- Create: `tools/ci-smoke.mjs`
- Modify: root `package.json` (add `ws` devDependency for the smoke script)

**Interfaces:**
- Consumes: the shipping `Dockerfile`; ergo IRC server image (`ghcr.io/ergochat/ergo:stable` — plaintext :6667 by default); Task 4's resume + Task 5's snapshot (the restart assertions depend on them).
- Produces: a `ci` workflow with jobs `unit` (typecheck + all vitest suites) and `smoke` (docker build → real signup → real IRC join/message → container restart → world intact).

- [ ] **Step 1: Compose file for CI**

```yaml
# docker-compose.ci.yml — bool + a throwaway IRC server, for the smoke gate.
services:
  bool:
    build: .
    ports:
      - "3030:3030"
    environment:
      BETTER_AUTH_URL: http://localhost:3030
    volumes:
      - bool-ci-data:/data
    depends_on:
      - irc
  irc:
    image: ghcr.io/ergochat/ergo:stable
    ports:
      - "6667:6667"

volumes:
  bool-ci-data:
```

- [ ] **Step 2: The smoke script** — plain Node, `ws` for the WebSocket (undici's global WebSocket cannot send cookies):

```js
// tools/ci-smoke.mjs — the cold-start audit, automated.
// signup → WS → add+connect network (ergo) → join → message → echo →
// restart bool → reconnect → networks/channels/history all still there.
import { execSync } from 'node:child_process'
import WebSocket from 'ws'

const BASE = process.env.BOOL_URL ?? 'http://localhost:3030'
const IRC_HOST = process.env.BOOL_IRC_HOST ?? 'irc'   // service name inside the compose network
const die = (msg) => { console.error(`SMOKE FAIL: ${msg}`); process.exit(1) }
const step = (msg) => console.log(`✓ ${msg}`)

async function waitFor(fn, what, ms = 60_000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    try { const v = await fn(); if (v) return v } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  die(`timeout waiting for ${what}`)
}

// -- 1. server up --
await waitFor(async () => (await fetch(BASE)).ok, 'server http')
step('server is up')

// -- 2. first-user signup (better-auth email+password endpoint) --
const email = `smoke-${Date.now()}@ci.local`
const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, password: 'smoke-password-1', name: 'smoke', username: `smoke${Date.now() % 1e6}` }),
})
if (!res.ok) die(`signup ${res.status}: ${await res.text()}`)
const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
if (!cookie) die('no session cookie from signup')
step('signed up + got session cookie')

// -- 3. WS session helper --
function connectWs() {
  return new Promise((resolve, reject) => {
    const sock = new WebSocket(`${BASE.replace('http', 'ws')}/ws`, { headers: { cookie } })
    const inbox = []
    const waiters = []
    sock.on('message', (d) => {
      const msg = JSON.parse(d.toString())
      inbox.push(msg)
      waiters.forEach((w) => w())
    })
    sock.on('open', () => {
      sock.send(JSON.stringify({ type: 'hello', clientVersion: 1 }))
      resolve({
        sock,
        inbox,
        send: (m) => sock.send(JSON.stringify(m)),
        expect: (pred, what, ms = 30_000) => waitFor(() => inbox.find(pred), what, ms),
        onPush: () => new Promise((r) => waiters.push(r)),
      })
    })
    sock.on('error', reject)
  })
}

let ws = await connectWs()
step('ws connected')

// -- 4. add + connect the CI IRC network --
ws.send({ type: 'net:add', name: 'ci', host: IRC_HOST, port: 6667, tls: false, nick: 'smokebot' })
const netList = await ws.expect((m) => m.type === 'net:list' && m.networks.length > 0, 'net:list with network')
const nid = netList.networks[0].id
ws.send({ type: 'net:connect', networkId: nid })
await ws.expect((m) => m.type === 'net:state' && m.state === 'registered', 'IRC registered')
step('registered on IRC')

// -- 5. join + message + echo --
ws.send({ type: 'chan:join', networkId: nid, channel: '#smoke' })
await ws.expect((m) => m.type === 'chan:join' && m.channel === '#smoke' && m.self, 'self join')
ws.send({ type: 'chat:send', networkId: nid, target: '#smoke', text: 'hello from ci' })
await ws.expect((m) => m.type === 'chat:msg' && m.text === 'hello from ci', 'message echo')
step('joined #smoke and message echoed')

// -- 6. restart the app container (the audit's killer test) --
ws.sock.close()
execSync('docker compose -f docker-compose.ci.yml restart bool', { stdio: 'inherit' })
await waitFor(async () => (await fetch(BASE)).ok, 'server back up')
step('bool restarted')

// -- 7. the world must come back --
ws = await connectWs()
await ws.expect((m) => m.type === 'net:state' && m.state === 'registered', 'IRC resumed after restart', 90_000)
await ws.expect((m) => m.type === 'session:targets' && m.targets.some((t) => t.target === '#smoke'), 'session snapshot lists #smoke')
ws.send({ type: 'history:request', networkId: nid, target: '#smoke' })
await ws.expect((m) => m.type === 'history:batch' && m.messages.some((x) => x.body === 'hello from ci'), 'history survived restart')
step('world intact after restart — session resumed, channel listed, history preserved')

console.log('SMOKE PASS')
process.exit(0)
```

Before finalizing, verify two live details against the code and adjust the script: (a) the better-auth signup path + body — grep `sign-up` in `packages/server/src/auth-routes.ts` and `packages/client/src/SetupWizard.tsx` to copy the exact endpoint and field names the wizard uses; (b) whether `hello`'s `clientVersion` value must equal `PROTOCOL_VERSION` (import-free: read the constant in `packages/shared/src/protocol.ts` and hardcode it with a comment).

- [ ] **Step 3: Add `ws` and a script** to root `package.json`: `"ws": "^8.18.0"` in `devDependencies`; script `"ci:smoke": "node tools/ci-smoke.mjs"`. Run `pnpm install`.

- [ ] **Step 4: The workflow**

```yaml
# .github/workflows/ci.yml
name: ci
on:
  push:
    branches: [main, 'feat/**']
  pull_request:

jobs:
  unit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with: { version: 9 }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm -r typecheck
      - run: pnpm -r test

  smoke:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - name: Build and start the real stack
        run: docker compose -f docker-compose.ci.yml up -d --build
      - name: Install smoke deps
        run: npm install ws@8
      - name: Run the cold-start smoke (signup → IRC → restart → intact)
        run: BOOL_IRC_HOST=irc node tools/ci-smoke.mjs
      - name: Dump logs on failure
        if: failure()
        run: docker compose -f docker-compose.ci.yml logs
```

- [ ] **Step 5: Prove it locally before committing**

Run: `docker compose -f docker-compose.ci.yml up -d --build && BOOL_IRC_HOST=irc node tools/ci-smoke.mjs`
Expected: `SMOKE PASS`. (Locally the script talks to `localhost:3030`, and bool reaches ergo via the compose network as `irc` — hence `BOOL_IRC_HOST=irc`.) Then `docker compose -f docker-compose.ci.yml down -v`.

- [ ] **Step 6: Commit**

```bash
git add .github/workflows/ci.yml docker-compose.ci.yml tools/ci-smoke.mjs package.json pnpm-lock.yaml
git commit -m "ci: reality gate — docker build + real IRC smoke incl. restart survival (audit process findings)"
```

---

---

# Phase 2 — the Slack-level surface (Tasks 9–14)

**Additional verified facts Phase 2 relies on:**
- There is **zero** `onContextMenu`/click interaction on people anywhere: `MemberRow` (`MemberList.tsx:38`) is not a button; message sender names in `MessageList.tsx` are plain text. The only clickable element in the member pane is the collapse toggle.
- Store actions already exist for every people-action: `messageUser`, `whois`, `kick`, `setMode`, `invite` — the popover is pure UI + one new `openDm` action (open a DM *without* sending).
- `MainPane.tsx` already has the positioned-popup pattern (`appearance-popup` + outside-click close via `appearanceRef`) — reuse it for the popover.
- irc-framework 4.14.0 emits `'channel list start'` / `'channel list'` (batched array of `{ channel, num_users, topic }`) / `'channel list end'` (verified in `node_modules/.pnpm/irc-framework@4.14.0/...//src/commands/handlers/misc.js:14-38`). `chan:list` (client→server) already exists and calls `listChannels` → raw `LIST`; **no results pipeline exists** — replies fall into the numeric formatter.
- `numerics.ts` SUPPRESSes only `353/366/332/333` — MOTD (372/375/376) and welcome numerics SHOULD reach the `*` console, but the audit observed none arriving: the `client.on('raw')` path silently produced nothing after registration. Root cause unknown — Task 10 diagnoses it live.
- `fetchPreview` IS called by `manager.ts:66` on every URL-bearing message, but the audit's GitHub URL produced no `preview:result` client-side, and both failure paths are silent (`.catch(() => {})` in manager; zod-parse drop in `ws-client`). Root cause unknown — Task 12 diagnoses it with a controlled fixture.
- The `##channel` display bug: `Sidebar.tsx:47` and `MainPane.tsx` header both render a hardcoded `#` sigil + `name.slice(1)` — for `##bool-audit` that shows "# #bool-audit".
- Topic overlap (audit F8): `.topbar .ch h1` has no flex constraint and `.topbar .topic` has no `flex: 1` — they collide instead of truncating side-by-side (`app.css:395-409`).
- The reaction `+` chip (`Reactions.tsx:92-105`) is an always-rendered 22px inline button under every message — audit called out the noise; make it hover/focus-revealed.
- WS-6 Task 6 leftovers sit **uncommitted** in the working tree: `ShortcutCheatsheet.tsx` + test (complete, green) — missing only `.cheat-*` styles, AppShell mounting, and the `bool:open-cheatsheet` listener. Task 14 lands them.
- The stale first-boot log (`bootstrap-admin.ts` `firstAdminHint()`) still tells operators to hand-run SQL; the SetupWizard has made that automatic since WS-2.

### Task 9: Click a human — `UserPopover` on member rows and message nicks (audit "no right click")

**Files:**
- Create: `packages/client/src/components/UserPopover.tsx` + `UserPopover.test.tsx`
- Modify: `packages/client/src/components/MemberList.tsx` (rows become buttons that open it)
- Modify: `packages/client/src/components/MessageList.tsx` (sender names become buttons)
- Modify: `packages/client/src/store/chat-store.ts` (+`openDm`), `store/types.ts` if needed
- Modify: `packages/client/src/styles/app.css` (`.user-pop*` styles)

**Interfaces:**
- Produces `UserPopover(props: { networkId: number; nick: string; canOp: boolean; anchor: { x: number; y: number }; onClose: () => void })` — renders a `role="menu"` popup with items: **Message**, **Whois**, **Invite to channel…** always; **Op / Deop / Voice / Devoice / Kick / Ban** only when `canOp`.
- Produces store action `openDm(networkId: number, nick: string): void` — creates the PM target if missing and selects it, sends nothing.
- `canOp` = does OUR nick hold `o` in the current channel: `target.names?.find(n => n.nick === networks[nid].nick)?.modes.includes('o')`.

- [ ] **Step 1: Failing store test** (append to `chat-store.test.ts`):

```ts
it('openDm creates + selects the PM target without sending anything', () => {
  useChat.getState().openDm(1, 'ada')
  expect(useChat.getState().selected).toBe('1:ada')
  expect(useChat.getState().targets['1:ada']).toMatchObject({ kind: 'pm', target: 'ada' })
  expect(sentMessages()).toEqual([])  // use the file's fake-socket sent-capture
})
```

Implement in `chat-store.ts` (next to `messageUser`, which it is a send-free sibling of):

```ts
    openDm(networkId: number, nick: string) {
      const key = targetKey(networkId, nick)
      set((state) => ({
        selected: key,
        targets: {
          ...state.targets,
          [key]: state.targets[key] ?? { networkId, target: nick, kind: 'pm', unread: 0 },
        },
      }))
    },
```

- [ ] **Step 2: Failing popover tests**

```tsx
// packages/client/src/components/UserPopover.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { UserPopover } from './UserPopover.js'
import { useChat } from '../store/chat-store.js'

const base = { networkId: 1, nick: 'ada', anchor: { x: 10, y: 10 }, onClose: vi.fn() }

describe('UserPopover', () => {
  it('is a menu with the always-available actions', () => {
    render(<UserPopover {...base} canOp={false} />)
    const menu = screen.getByRole('menu', { name: /ada/i })
    expect(menu).toBeInTheDocument()
    for (const label of ['Message', 'Whois']) {
      expect(screen.getByRole('menuitem', { name: label })).toBeInTheDocument()
    }
    expect(screen.queryByRole('menuitem', { name: 'Kick' })).not.toBeInTheDocument()
  })

  it('shows op actions only when canOp', () => {
    render(<UserPopover {...base} canOp />)
    for (const label of ['Op', 'Deop', 'Voice', 'Devoice', 'Kick', 'Ban']) {
      expect(screen.getByRole('menuitem', { name: label })).toBeInTheDocument()
    }
  })

  it('Message opens a DM and closes', () => {
    const onClose = vi.fn()
    const openDm = vi.spyOn(useChat.getState(), 'openDm').mockImplementation(() => {})
    render(<UserPopover {...base} canOp={false} onClose={onClose} />)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Message' }))
    expect(openDm).toHaveBeenCalledWith(1, 'ada')
    expect(onClose).toHaveBeenCalled()
    openDm.mockRestore()
  })

  it('Ban sends +b with a nick mask (no syntax typed by the user)', () => {
    // channel context: select 1:#dev first (mirror seed helpers)
    const setMode = vi.spyOn(useChat.getState(), 'setMode').mockImplementation(() => {})
    render(<UserPopover {...base} canOp />)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ban' }))
    expect(setMode).toHaveBeenCalledWith(1, expect.any(String), '+b', 'ada!*@*')
    setMode.mockRestore()
  })

  it('closes on Escape and on outside click', () => {
    const onClose = vi.fn()
    render(<UserPopover {...base} canOp={false} onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})
```

- [ ] **Step 3: Implement `UserPopover.tsx`**

```tsx
// packages/client/src/components/UserPopover.tsx
import { useEffect, useRef } from 'react'
import { useChat, targetKey } from '../store/chat-store.js'

export interface UserPopoverProps {
  networkId: number
  nick: string
  canOp: boolean
  anchor: { x: number; y: number }
  onClose: () => void
}

export function UserPopover({ networkId, nick, canOp, anchor, onClose }: UserPopoverProps) {
  const ref = useRef<HTMLDivElement>(null)
  const selected = useChat((s) => s.selected)
  const channel = selected?.startsWith(`${networkId}:`) ? selected.slice(selected.indexOf(':') + 1) : null

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])

  const store = () => useChat.getState()
  const run = (fn: () => void) => () => { fn(); onClose() }

  const items: Array<{ label: string; onClick: () => void }> = [
    { label: 'Message', onClick: run(() => store().openDm(networkId, nick)) },
    { label: 'Whois', onClick: run(() => store().whois(networkId, nick)) },
  ]
  if (canOp && channel) {
    items.push(
      { label: 'Op', onClick: run(() => store().setMode(networkId, channel, '+o', nick)) },
      { label: 'Deop', onClick: run(() => store().setMode(networkId, channel, '-o', nick)) },
      { label: 'Voice', onClick: run(() => store().setMode(networkId, channel, '+v', nick)) },
      { label: 'Devoice', onClick: run(() => store().setMode(networkId, channel, '-v', nick)) },
      { label: 'Kick', onClick: run(() => store().kick(networkId, channel, nick)) },
      { label: 'Ban', onClick: run(() => store().setMode(networkId, channel, '+b', `${nick}!*@*`)) },
    )
  }

  return (
    <div
      ref={ref}
      className="user-pop"
      role="menu"
      aria-label={nick}
      style={{ left: Math.min(anchor.x, window.innerWidth - 180), top: Math.min(anchor.y, window.innerHeight - 240) }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }}
    >
      <div className="user-pop-nick" aria-hidden>{nick}</div>
      {items.map((it) => (
        <button key={it.label} type="button" role="menuitem" className="user-pop-item" onClick={it.onClick}>
          {it.label}
        </button>
      ))}
    </div>
  )
}
```

Styles in `app.css` (tokens only, ≥24px targets):

```css
/* ---- User popover (click a nick anywhere) ---- */
.user-pop {
  position: fixed;
  z-index: 950;
  min-width: 160px;
  background: var(--bg-2);
  border: 1px solid var(--line-2);
  border-radius: var(--radius);
  box-shadow: 0 12px 40px -8px var(--shadow-overlay, rgba(0,0,0,.6));
  padding: 4px;
  display: flex;
  flex-direction: column;
}
.user-pop-nick {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--ink-2);
  padding: 6px 10px 4px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 4px;
}
.user-pop-item {
  text-align: left;
  font-size: 13px;
  color: var(--ink-0);
  background: none;
  border: none;
  border-radius: var(--radius-sm);
  padding: 6px 10px;
  min-height: 28px;
  cursor: pointer;
}
.user-pop-item:hover,
.user-pop-item:focus-visible {
  background: var(--bg-4);
}
```

- [ ] **Step 4: Wire into `MemberList.tsx`.** `MemberRow` (line 38) becomes a `<button type="button" className="mem-row" …>` (keep the existing inner markup); `MemberList` holds `const [pop, setPop] = useState<{ nick: string; x: number; y: number } | null>(null)`; row `onClick={(e) => setPop({ nick: entry.nick, x: e.clientX, y: e.clientY })}`. Compute `canOp` from the selected target's names + own nick (see Interfaces). Render `{pop && <UserPopover networkId={nid} nick={pop.nick} canOp={canOp} anchor={pop} onClose={() => setPop(null)} />}`. Thread `nid` from `selected`. Add a test: click the row for `ada` → menu appears; `Message` selects `1:ada`.

- [ ] **Step 5: Wire into `MessageList.tsx`.** Locate the element rendering `msg.sender` in the message row markup (the nick-colored span; grep `sender` in the render JSX). Wrap it in the same pattern: a `<button type="button" className="msg-nick-btn">` opening `UserPopover` (skip when `msg.self` or sender is empty/`'*'`). One popover state at the `MessageList` level, same `canOp` computation. Style `.msg-nick-btn { background: none; border: none; padding: 0; font: inherit; color: inherit; cursor: pointer; }` so it inherits the existing nick styling.

- [ ] **Step 6: Full suite + typecheck + commit**

Run: `pnpm --filter @bool/client test && pnpm --filter @bool/client typecheck`

```bash
git add packages/client/src/components/UserPopover.tsx packages/client/src/components/UserPopover.test.tsx packages/client/src/components/MemberList.tsx packages/client/src/components/MessageList.tsx packages/client/src/store/chat-store.ts packages/client/src/store/chat-store.test.ts packages/client/src/styles/app.css
git commit -m "feat(client): UserPopover — click any nick for Message/Whois/op actions (kills slash-command dependency)"
```

---

### Task 10: Visible connection state + fix the silent numerics/MOTD pipeline (audit F4)

**Files:**
- Modify: `packages/client/src/store/chat-store.ts` + `store/types.ts` (keep the full `net:state` state, not just a boolean)
- Modify: `packages/client/src/components/Sidebar.tsx` (network header shows state + Reconnect button; rail dot states)
- Modify: `packages/server/src/irc/connection.ts` (diagnose + fix the raw/numerics path)
- Test: extend `chat-store.test.ts`, `Sidebar.test.tsx`, `connection.test.ts`

**Interfaces:**
- `NetworkState` in `store/types.ts` gains `state: 'connecting' | 'registered' | 'reconnecting' | 'closed'` (keep `connected: boolean` derived for existing consumers).
- Sidebar copy (zero jargon): connecting → "Connecting…", registered → nothing (normal), reconnecting → "Reconnecting…", closed → "Disconnected" + a **Reconnect** button calling `connectNetwork(id)`.

- [ ] **Step 1: Failing store test** — `net:state` with each state value lands in `networks[id].state`; `connected` stays `state === 'registered'`. Implement by extending the `net:state` reducer case (`chat-store.ts:78-92`) with `state: msg.state`.

- [ ] **Step 2: Failing Sidebar tests** — seed `networks[1].state = 'closed'` → "Disconnected" + button `Reconnect` visible; clicking calls `connectNetwork(1)` (spy). Seed `'connecting'` → "Connecting…" text present. Implement in the sidebar's network header block (`Sidebar.tsx` `side-head` area, line ~83): a `.net-status` line under the host, rendered only when `state !== 'registered'`.

- [ ] **Step 3: Diagnose the dead numerics pipeline — live, before touching code.** The audit proved post-registration numerics (001–005, MOTD 372/375/376, LUSERS 251–255) never reach the `*` console even though `formatNumeric` passes them. With the dev stack running (`pnpm --filter @bool/server dev` + a real network, or against ergo via `docker compose -f docker-compose.ci.yml up irc`), add a temporary `console.log('[raw]', e)` at the top of the `client.on('raw', …)` handler in `connection.ts:174` and connect. Determine which is true:
  (a) `raw` never fires on the Client object (only on `client.connection`) → listen on the right emitter;
  (b) `e.from_server` is falsy for numerics → drop that guard and rely on the numeric regex;
  (c) events fire but `formatNumeric` returns null for real lines → fix the parser against the logged lines.
  Then write a `connection.test.ts` case that emits the exact raw event shape you observed and asserts a `chat:msg` console line is sinked. Remove the temporary log.

- [ ] **Step 4: Keep the console clean while making it honest.** Whatever Step 3 finds, keep the SUPPRESS set and add `PING`-adjacent numerics if noisy (`smoke-test judgment: MOTD + welcome + errors in; routine LUSERS counts are fine either way`). The rail-badge noise fix already landed in Task 7 (status targets don't badge), so routing MORE to the console is now safe.

- [ ] **Step 5: Full suites + typecheck + commit**

```bash
git add packages/client/src/store/chat-store.ts packages/client/src/store/types.ts packages/client/src/store/chat-store.test.ts packages/client/src/components/Sidebar.tsx packages/client/src/components/Sidebar.test.tsx packages/server/src/irc/connection.ts packages/server/src/irc/connection.test.ts
git commit -m "feat: visible per-network connection state + reconnect button; fix dead numerics console (audit F4)"
```

---

### Task 11: A real channel browser on live /list data (audit F5, supersedes the WS-5 plan)

**Files:**
- Modify: `packages/shared/src/protocol.ts` (`chan:list:results` server message)
- Modify: `packages/server/src/irc/connection.ts` (forward irc-framework's `channel list` events)
- Modify: `packages/client/src/store/chat-store.ts` (hold results)
- Create: `packages/client/src/components/ChannelBrowser.tsx` + `ChannelBrowser.test.tsx`
- Modify: `packages/client/src/components/Sidebar.tsx` (the join affordance opens it)
- Modify: `packages/client/src/styles/app.css` (`.chb-*` styles)

**Interfaces:**
- Protocol produces `chanListResultsSchema`: `{ type: 'chan:list:results', networkId: number, channels: Array<{ name: string; users: number; topic: string }>, done: boolean }` — added to `serverMessageSchema`. Batches stream in (`done: false`) and finish with `done: true`.
- Store gains `channelList: { networkId: number; channels: Array<{ name: string; users: number; topic: string }>; done: boolean } | null` in state (reset on `chan:list` send).
- `ChannelBrowser({ networkId, onClose })` — search box (client-side filter), rows sorted by `users` desc showing name + user count + topic, Enter/click joins (existing `join` action; Task 7 makes the join auto-open).

- [ ] **Step 1: Protocol schema + parse test** (same pattern as Task 5 Step 1):

```ts
export const chanListResultsSchema = z.object({
  type: z.literal('chan:list:results'),
  networkId: z.number().int(),
  channels: z.array(z.object({ name: z.string(), users: z.number().int(), topic: z.string() })),
  done: z.boolean(),
})
```

- [ ] **Step 2: Server forwarding (+ failing connection test).** Test: emit `('channel list', [{ channel: '#a', num_users: 42, topic: 't' }])` then `('channel list end')` on the fake client → sink receives `chan:list:results` with `done:false` then an empty `done:true`. Implement in `wire()`:

```ts
    client.on('channel list', (channels: any[]) => {
      this.sink({
        type: 'chan:list:results',
        networkId: nid,
        channels: (channels ?? []).map((c: any) => ({
          name: String(c.channel ?? ''),
          users: Number(c.num_users ?? 0),
          topic: String(c.topic ?? ''),
        })),
        done: false,
      })
    })
    client.on('channel list end', () => {
      this.sink({ type: 'chan:list:results', networkId: nid, channels: [], done: true })
    })
```

- [ ] **Step 3: Store (+ failing test).** `chan:list:results` reducer appends batches for the same `networkId` and flips `done`; the `listChannels` action resets `channelList` to `{ networkId, channels: [], done: false }` before sending. Test: two batches accumulate; `done:true` marks complete; a new `listChannels` call clears.

- [ ] **Step 4: `ChannelBrowser` UI (+ failing tests).** Tests: renders rows from `channelList` sorted by users desc; typing in the search filters by name/topic; clicking a row calls `join(networkId, name)` and closes; while `!done` shows "Loading channels… (N so far)". Implementation: a `Dialog`-hosted panel (reuse `Dialog.js` like `NetworkDirectory` does) that calls `listChannels(networkId)` in a mount effect, renders `.chb-row` buttons. Sidebar: next to the existing "Join a channel" input (`Sidebar.tsx` join affordance), add a "Browse all channels" button opening it; keep the quick-type input for people who know the name.

- [ ] **Step 5: Live verify against ergo** (`docker compose -f docker-compose.ci.yml up -d` + dev client): create two channels from a second WS session or the smoke script, open the browser, see them listed with counts. Screenshot to `design/shots/impl-channel-browser.png`.

- [ ] **Step 6: Full suites + typecheck + commit**

```bash
git add packages/shared/src/protocol.ts packages/server/src/irc/connection.ts packages/server/src/irc/connection.test.ts packages/client/src/store/chat-store.ts packages/client/src/store/chat-store.test.ts packages/client/src/components/ChannelBrowser.tsx packages/client/src/components/ChannelBrowser.test.tsx packages/client/src/components/Sidebar.tsx packages/client/src/styles/app.css design/shots/impl-channel-browser.png
git commit -m "feat: channel browser on live /list results — no more blank join prompt (audit F5)"
```

---

### Task 12: Link previews — diagnose the silent pipeline, then fix what you find (audit F6)

**Files:**
- Modify: `packages/server/src/irc/manager.ts` (observability), `packages/server/src/link-preview.ts` (whatever the diagnosis demands)
- Test: `packages/server/src/link-preview.test.ts`, `packages/server/src/irc/manager.test.ts`

**Interfaces:** none new — `preview:result` already exists end-to-end (schema, manager publish, client reducer, and the client renders `state.previews` — verify the render site with `grep -rn previews packages/client/src/components/` and note it in the task report).

- [ ] **Step 1: Make failure visible.** Replace the two silent swallows in `manager.ts:66-82`: the `.then` gains an `else` logging `console.warn('[preview] not ok', res.url, res.error ?? '')`; the `.catch` becomes `.catch((err) => console.warn('[preview] failed', urlMatch[0], err?.message))`. (Preview failure must stay non-fatal — log, never throw.)

- [ ] **Step 2: Reproduce through the REAL pipeline.** Extend `manager.test.ts`: boot a local `http.createServer` fixture serving an HTML page with og:title/og:image; drive a fake-factory `chat:msg` containing `http://127.0.0.1:<port>/page` through `persistingSink`; assert a `preview:result` with `ok:true` reaches the hub subscriber. **Expected: this test FAILS or errors** — that failure IS the diagnosis. Likely suspects, in order: (a) the SSRF guard (`ssrf.ts`) correctly blocks `127.0.0.1` in tests — use the guard's documented test hook/allowlist if it has one, else check what `fetchPreview` returns for public URLs by mocking DNS; (b) `preview:result` published with fields that fail `previewResultSchema` on the client (e.g. `error` field present, or `ok:false` shape not in the union) — compare the manager's published object against the schema field-by-field; (c) fetch/agent options failing inside Docker. Fix the actual cause; keep the test.

- [ ] **Step 3: Prove it in the product.** Run the dev stack, send a message with a public HTTPS URL (e.g. `https://github.com`) in a real channel, verify a preview card renders in the browser. Screenshot to `design/shots/impl-link-preview.png`. If the client render site turns out to be missing/unreached (previews stored but never drawn), fix that here too — the audit only proved `previews: {}`.

- [ ] **Step 4: Full suite + typecheck + commit**

```bash
git add packages/server/src/irc/manager.ts packages/server/src/irc/manager.test.ts packages/server/src/link-preview.ts packages/server/src/link-preview.test.ts design/shots/impl-link-preview.png
git commit -m "fix(server): link previews actually fire — observable failures + real-pipeline test (audit F6)"
```

---

### Task 13: Channel-entry orientation + topic truncation (audit F7 + F8)

**Files:**
- Modify: `packages/client/src/components/MessageList.tsx` (history-start divider)
- Modify: `packages/client/src/styles/app.css` (`.topbar` flex fix; `.msgs-start` styles)
- Test: `packages/client/src/components/MessageList.test.tsx`

**Interfaces:** none new.

- [ ] **Step 1: Failing test — the history-start divider:**

```tsx
it('shows a history-start note at the top of a channel with messages', () => {
  seedChannelWithMessages() // mirror the file's seeding
  render(<MessageList />)
  expect(screen.getByText(/beginning of your history in/i)).toBeInTheDocument()
})
```

- [ ] **Step 2: Implement.** In `MessageList.tsx`, render above the first message (as the Virtuoso header — the component config has a `components`/`Header` slot; check how the list is configured and use its header mechanism, NOT a fake first row):

```tsx
<div className="msgs-start">
  <span className="msgs-start-line" aria-hidden />
  Beginning of your history in {targetName} — IRC shows messages from the moment you joined.
  <span className="msgs-start-line" aria-hidden />
</div>
```

```css
.msgs-start {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 16px 10px;
  font-family: var(--mono);
  font-size: 11px;
  color: var(--ink-3);
  text-align: center;
}
.msgs-start-line { flex: 1; height: 1px; background: var(--line); }
```

(jsdom can't render Virtuoso rows — if the header slot also doesn't render in jsdom, assert via the component's props/config the way the existing MessageList tests handle Virtuoso, and note the visual check in Step 4.)

- [ ] **Step 3: Topic truncation fix.** In `app.css` topbar rules: give the title block `flex: none` and the topic the remaining space —

```css
.topbar .ch { flex: none; min-width: 0; max-width: 40%; }
.topbar .topic { flex: 1; }
```

(Keep the existing `overflow/ellipsis/nowrap` on `.topic`. Check the `.topbar` rule itself has `display: flex; align-items: center; gap: …` — it does, or the audit screenshot could not have put them on one line.)

- [ ] **Step 4: Visual verify** (dev stack or seeded `window.__bool`): long-topic channel shows `# name │ topic…` truncating cleanly at 1440px and 768px. Screenshot `design/shots/impl-topic-truncate.png`.

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/components/MessageList.tsx packages/client/src/components/MessageList.test.tsx packages/client/src/styles/app.css design/shots/impl-topic-truncate.png
git commit -m "feat(client): history-start orientation note + topic truncation fix (audit F7,F8)"
```

---

### Task 14: The polish batch — every remaining audit paper-cut, plus the stranded cheatsheet

**Files:**
- Modify: `packages/client/src/components/Sidebar.tsx` + `MainPane.tsx` (`##` sigil rendering)
- Modify: `packages/client/src/components/Reactions.tsx` + `app.css` (hover-reveal `+`)
- Modify: `packages/client/src/components/MainPane.tsx` (human connection chip)
- Modify: `packages/client/src/components/NetworkDirectory.tsx` (NICK → "Nickname" + helper)
- Modify: `packages/server/src/bootstrap-admin.ts` (`firstAdminHint` copy)
- Commit as-is + wire: `packages/client/src/components/ShortcutCheatsheet.tsx` + `.test.tsx` (already in tree, tests green), `AppShell.tsx` (mount + `?` + event listener), `app.css` (`.cheat-*` styles)
- Test: extend the matching test files per item

Each item is a mini TDD cycle; commit once at the end.

- [ ] **Step 1: `##` sigils.** Failing tests: Sidebar row for target `##bool-audit` renders sigil `##` and name `bool-audit` (no space-split); MainPane header likewise. Implement in both render sites:

```tsx
const sigil = target.target.match(/^[#&]+/)?.[0] ?? ''
const bare = target.target.slice(sigil.length)
// <span className="hash">{sigil}</span><span className="name">{bare}</span>
```

(Sidebar row: replace the hardcoded `#` + `slice(1)` at `Sidebar.tsx:37-47`; MainPane header: same replacement in the `<h1>`.)

- [ ] **Step 2: Hover-reveal reactions.** The `+` trigger (`Reactions.tsx:92`) gets `className="rx-add"` moved to CSS-controlled visibility: default `opacity: 0`, revealed by `.msg-row:hover .rx-add, .rx-add:focus-visible, .rx-has-any .rx-add { opacity: 1 }` — find the message row's actual class (grep the message row wrapper class in `MessageList.tsx`) and use it. Existing reaction chips (non-zero counts) stay always-visible. Keyboard users keep access via `:focus-visible`. jsdom test: the button still exists in the DOM (a11y unchanged); visibility is CSS-only.

- [ ] **Step 3: Human connection chip.** `MainPane.tsx` renders `Connection: open` (the `conn-dot` + description). Replace the copy: `open` → "Connected", `connecting` → "Connecting…", `closed` → "Offline — reconnecting". Test asserts the new strings.

- [ ] **Step 4: Nickname copy.** `NetworkDirectory.tsx` nick step: label "NICK" → "NICKNAME"; helper line under the field: `This is your public name on this network. If it's taken, we'll add a number.` (plain text, `.dir-hint` class or the form's existing helper style — grep how the SetupWizard renders its password hint and reuse that class). Test: `getByLabelText(/nickname/i)` resolves.

- [ ] **Step 5: First-boot log.** `firstAdminHint()` in `bootstrap-admin.ts` still prints the run-SQL instructions. Replace the message body with: `No admin yet — open http://localhost:<port> and the setup wizard will create the admin account.` Keep the function signature; update its test (`bootstrap-admin.test.ts`) to the new copy.

- [ ] **Step 6: Land the stranded cheatsheet (WS-6 Task 6).** The component + test are complete in the working tree. Finish the three missing pieces:
  1. `.cheat-*` styles in `app.css` next to the `.cp-*` block:

```css
/* ---- "?" shortcut cheatsheet overlay ---- */
.cheat-panel {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: min(560px, 92vw);
  max-height: 80vh;
  overflow-y: auto;
  background: var(--bg-1);
  border: 1px solid var(--line-2);
  border-radius: 14px;
  box-shadow: 0 40px 120px -20px var(--shadow-overlay, rgba(0,0,0,.8)), 0 0 0 1px var(--glow);
  z-index: 901;
  padding: 20px 22px;
}
.cheat-title {
  font-family: var(--mono);
  font-size: 11px;
  letter-spacing: 1.2px;
  text-transform: uppercase;
  color: var(--ink-3);
  margin: 14px 0 6px;
}
.cheat-title:first-child { margin-top: 0; }
.cheat-list { list-style: none; margin: 0; padding: 0; }
.cheat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 28px;
  padding: 2px 0;
}
.cheat-desc { font-size: 13px; color: var(--ink-1); }
.cheat-cmd { font-family: var(--mono); font-size: 13px; color: var(--green); }
.cheat-syntax { font-family: var(--mono); font-size: 12px; color: var(--ink-2); }
```

  2. Mount in `AppShell.tsx` next to the palette: `const [cheatOpen, openCheat, closeCheat] = useCheatsheetShortcut()` and `<ShortcutCheatsheet open={cheatOpen} onClose={closeCheat} />`; extend `useCheatsheetShortcut`'s effect (in `ShortcutCheatsheet.tsx`) to also listen for the palette's event: `document.addEventListener('bool:open-cheatsheet', () => setOpen(true))` with cleanup, so the palette's "Keyboard shortcuts" row works.
  3. Run its tests: `pnpm --filter @bool/client test -- src/components/ShortcutCheatsheet.test.tsx` → 6 pass. Also commit the previously-uncommitted `palette-commands.ts` one-liner (`/back` syntax hint) sitting in the tree.

- [ ] **Step 7: Full client+server suites + typecheck + commit**

```bash
git add packages/client/src/components/Sidebar.tsx packages/client/src/components/MainPane.tsx packages/client/src/components/Reactions.tsx packages/client/src/components/NetworkDirectory.tsx packages/client/src/components/ShortcutCheatsheet.tsx packages/client/src/components/ShortcutCheatsheet.test.tsx packages/client/src/components/AppShell.tsx packages/client/src/palette-commands.ts packages/client/src/styles/app.css packages/server/src/bootstrap-admin.ts packages/server/src/bootstrap-admin.test.ts
git commit -m "polish: ## sigils, hover reactions, human connection copy, nickname help, honest boot log, ? cheatsheet landed (audit POLISH batch)"
```

---

### Task 15: Message-surface mock parity — day bars, join/part lines, inline mentions, code blocks

**Target:** `design/direction-a/index.html` (the committed Direction-A mock). Verified gaps: `.daybar` day dividers, `.sys`/join-part system lines, `.mention-inline` chip + `.self-mention` row tint, ``` code blocks with `.code-h` language header. Verified already-done (do NOT rebuild): mIRC colors (`IrcBody`), replies (`ReplyContext`), reactions, typing, link-preview card, slash autocomplete.

**Files:**
- Modify: `packages/client/src/components/MessageList.tsx` (day dividers; render system lines)
- Modify: `packages/client/src/store/chat-store.ts` (join/part/quit become renderable system messages)
- Modify: `packages/client/src/components/MessageRow.tsx` + `components/irc-format.ts` + `IrcBody.tsx` (mention chip, self-mention tint, code fences)
- Modify: `packages/client/src/styles/app.css` (`.daybar`, `.sys`, `.mention-inline`, `.self-mention`, `.code`, `.code-h` — port the mock's rules onto tokens)
- Test: `MessageList.test.tsx`, `MessageRow.test.tsx` (create if absent — check first), `irc-format.test.ts`, `chat-store.test.ts`

**Interfaces:**
- `StoredMsg.kind` gains `'system'` (check the shared type first — `kind` today is `'privmsg' | 'notice' | 'action'` from `chatMsgSchema`; extend the *client-side* `StoredMsg` type only, or the shared enum if `StoredMsg` lives in shared — follow where the type is declared and update its test).
- Store: `chan:join` (non-self AND self), `chan:part`, `presence:quit` reducer cases ALSO append a system `StoredMsg` (`sender: ''`, `body: '→ ada joined' / '← ada left (reason)' / '⇐ ada quit (reason)'`) to the channel's messages — capped by the existing `mergeMessages` 500-cap.
- `parseIrc` (in `irc-format.ts`) gains fence handling; `IrcBody` renders `{ kind: 'code', lang, text }` segments as `.code` blocks.

- [ ] **Step 1: System lines — failing store test:**

```ts
it('a join renders as a system line in the channel messages', () => {
  fireServerMessage({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'ada', self: false })
  const msgs = useChat.getState().messages['1:#dev'] ?? []
  expect(msgs.some((m) => m.kind === 'system' && /ada joined/.test(m.body))).toBe(true)
})
it('system lines never bump unread or mentions', () => {
  fireServerMessage({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'ada', self: false })
  expect(useChat.getState().targets['1:#dev']?.unread ?? 0).toBe(0)
})
```

Implement: in each of the three reducer cases, build the system `StoredMsg` (`id: nextMsgId(), ts: Date.now(), target: channel, kind: 'system'`) and merge it into `state.messages[key]` alongside the existing names bookkeeping. `MessageRow` renders `kind === 'system'` as a single muted line (`.sys` class, no avatar/nick/hover tools — mirror the mock's `.sys` styling: mono, `--ink-3`, 11px). Mock CSS reference (port to tokens, don't copy hex): `design/direction-a/index.html:342-350`.

- [ ] **Step 2: Day dividers — failing test:** seed messages across two dates (`ts` values a day apart) → `render(<MessageList />)` → both `Today` and the older date label appear. Implement in the row-mapping logic of `MessageList.tsx`: when `new Date(msg.ts).toDateString() !== new Date(prev.ts).toDateString()`, render a `.daybar` before the row (`Today` / `Yesterday` / `Mar 14` via `toLocaleDateString(undefined, { month: 'short', day: 'numeric' })`). Note: grouping logic already compares `prev` at `MessageList.tsx:74` — piggyback there. CSS from mock line 243-245 (flex + hairline pseudo-elements), tokens only.

- [ ] **Step 3: Inline mention highlight — failing irc-format test:**

```ts
it('wraps our nick in a mention segment', () => {
  const segs = parseIrc('hey dmf: look at this', { selfNick: 'dmf' })
  expect(segs.some((s) => s.kind === 'mention' && s.text === 'dmf')).toBe(true)
})
```

Extend `parseIrc` (check its actual signature first — add an optional `opts?: { selfNick?: string }` param defaulting to none so existing callers are untouched) to split out self-nick occurrences using the same boundary regex as Task 7's `mentionsNick` (import it — single source). `IrcBody` renders mention segments as `<span className="mention-inline">`. `MessageRow`: when the message body mentions self (reuse `mentionsNick`), add `self-mention` to the row class. CSS from mock lines 273-274 (amber chip + amber inset bar), tokens (`--amber`, `--amber-dim`).

- [ ] **Step 4: Code fences — failing irc-format test:**

```ts
it('parses a triple-backtick fence into a code segment with language', () => {
  const segs = parseIrc('```python\nprint(1)\n```')
  const code = segs.find((s) => s.kind === 'code') as any
  expect(code.lang).toBe('python')
  expect(code.text).toBe('print(1)')
})
it('inline `code` spans become code segments', () => {
  const segs = parseIrc('use `git rebase` carefully')
  expect(segs.some((s) => s.kind === 'code' && s.text === 'git rebase')).toBe(true)
})
```

Implement fence-first parsing (before linkify), then `IrcBody` renders block-code as the mock's `.code` + `.code-h` (language header uppercase in `--green`) and inline code as a `.tk-key`-style span. No syntax highlighting — the mock fakes it and YAGNI; monospace + header is the parity bar.

- [ ] **Step 5: Full client suite + typecheck + visual verify** (seeded `window.__bool` pass: a channel containing a mention, a fence, a join, and messages spanning two days — screenshot `design/shots/impl-mock-parity-msgs.png`) **+ commit**

```bash
git add packages/client/src/components/MessageList.tsx packages/client/src/components/MessageList.test.tsx packages/client/src/components/MessageRow.tsx packages/client/src/components/irc-format.ts packages/client/src/components/irc-format.test.ts packages/client/src/components/IrcBody.tsx packages/client/src/store/chat-store.ts packages/client/src/store/chat-store.test.ts packages/client/src/styles/app.css design/shots/impl-mock-parity-msgs.png
git commit -m "feat(client): mock parity — day bars, join/part lines, inline mentions, code blocks"
```

---

### Task 16: Presence + sidebar parity — away states, DM dots, sidebar filter, composer emoji, caps statline

**Verified feasibility:** irc-framework 4.14.0 requests `away-notify` at registration (`registration.js:144`) and emits `away`/`back` events (`handlers/user.js:80-115`); `EmojiPicker` already exists (used by Reactions); `client.network.cap.enabled` lists negotiated caps.

**Files:**
- Modify: `packages/shared/src/protocol.ts` (`presence:away` server msg; `caps` on `net:state`)
- Modify: `packages/server/src/irc/connection.ts` (forward away/back; caps on registered)
- Modify: `packages/client/src/store/chat-store.ts` + `store/types.ts` (away flags on names; caps on network)
- Modify: `packages/client/src/components/MemberList.tsx` (dim away members), `Sidebar.tsx` (DM presence dots + filter box), `Composer.tsx` (emoji button), `MainPane.tsx` (caps statline)
- Test: matching test files per component

**Interfaces:**
- `presenceAwaySchema`: `{ type: 'presence:away', networkId: number, nick: string, away: boolean }` → `serverMessageSchema`.
- `netStateSchema` gains `caps: z.array(z.string()).optional()`.
- `NameEntry` (the `{ nick, modes }` shape in `chanNamesSchema`/store) gains client-side `away?: boolean`.

- [ ] **Step 1: Server forwarding (+ failing connection test):** emit `('away', { nick: 'ada' })` / `('back', { nick: 'ada' })` on the fake client → sink gets `presence:away` with `away: true/false`. On `registered`, `net:state` includes `caps: client.network.cap.enabled`. Implement in `wire()`:

```ts
    client.on('away', (e: any) => {
      if (e.nick && e.nick !== client.user.nick)
        this.sink({ type: 'presence:away', networkId: nid, nick: e.nick, away: true })
    })
    client.on('back', (e: any) => {
      if (e.nick && e.nick !== client.user.nick)
        this.sink({ type: 'presence:away', networkId: nid, nick: e.nick, away: false })
    })
```

…and in the `registered` handler add `caps: client.network.cap.enabled` to the `net:state` sink call.

- [ ] **Step 2: Store (+ failing tests):** `presence:away` flips `away` on every matching `names` entry across that network's targets (same iteration shape as `presence:quit`); `net:state` stores `caps` on the network. Tests mirror the `presence:quit`/`presence:nick` ones.

- [ ] **Step 3: UI — away dim + DM dots (+ failing tests):** `MemberList` row gets `className={…${entry.away ? ' away' : ''}}` with `.mem-row.away { opacity: .5 }` (mock line 402). `Sidebar` DM rows render `<span className={`pres ${away ? 'idle' : 'on'}`} />` when the DM counterparty appears in any shared channel's names (helper: scan `targets` for the nick; absent → no dot, and note MONITOR as the deferred proper solution). Mock CSS line 210 → tokens (`--green`/`--amber`/`--ink-3`).

- [ ] **Step 4: Sidebar filter (+ failing test):** a `.side-search` input above the channel groups filtering channels+DMs by substring (client-side, `useState`); Escape clears; the filter box only renders when the network has >8 targets (mock shows it always — but empty-state noise matters more; note the divergence in the task report). Test: type `py` → `#python` stays, `##bool-audit` gone.

- [ ] **Step 5: Composer emoji (+ failing test):** a `.ct` emoji button in the composer tools row opening the existing `EmojiPicker`; selection inserts at cursor into `value`. Test: click button → picker opens → pick → value contains the emoji.

- [ ] **Step 6: Caps statline:** `MainPane` topbar, channel view only: `<div className="stat-caps">{caps.filter(c => ['echo-message','message-tags','away-notify','labeled-response'].includes(c)).join(' · ')}</div>` in mono `--ink-3` (mock line 224). Renders nothing when caps unknown. Test: seed caps → text present.

- [ ] **Step 7: Full suites + typecheck + visual pass + commit**

```bash
git add packages/shared/src/protocol.ts packages/server/src/irc/connection.ts packages/server/src/irc/connection.test.ts packages/client/src/store/chat-store.ts packages/client/src/store/types.ts packages/client/src/store/chat-store.test.ts packages/client/src/components/MemberList.tsx packages/client/src/components/MemberList.test.tsx packages/client/src/components/Sidebar.tsx packages/client/src/components/Sidebar.test.tsx packages/client/src/components/Composer.tsx packages/client/src/components/Composer.test.tsx packages/client/src/components/MainPane.tsx packages/client/src/components/MainPane.test.tsx packages/client/src/styles/app.css
git commit -m "feat: presence parity — away-notify, DM dots, sidebar filter, composer emoji, caps statline"
```

---

## Explicitly deferred (tracked, not in this plan)

- WS-3 account menu; WS-8 full a11y sweep (the popover/cheatsheet/browser tasks each carry their own a11y requirements inline); push-notification end-to-end verification (`notifier.ts`/`push-routes.ts` exist, untested in the audit); email field / password-reset story in the setup wizard.
- MONITOR-based presence for DM counterparties with no shared channel (Task 16 ships shared-channel-derived presence; MONITOR is the correct long-term source).
- Mock features intentionally NOT built: fake syntax highlighting inside code blocks (mock hardcodes token colors), `role-tag` badges (no data source), the mock's always-visible sidebar filter (gated to >8 targets — divergence noted in Task 16).
- Recomputing `unread` for the *selected* target after snapshot restore (v1: snapshot unread applies only to unselected targets — `select()` zeroes on click anyway).
- A final whole-branch Ralph visual pass (desktop + 390px, all overlays) after Task 14 — run it as the review gate before merge.

## Self-Review

- **Spec coverage:** B1→T1, B2→T3, B3→T4+T5, B4→T6, B5→already fixed+T8 guards it, B6→T2 (client half already committed in-audit), B7→T7, F1/F2/F3→T7, F4→T10, F5→T11, F6→T12, F7/F8→T13, POLISH batch→T14, "no right click"→T9, process findings→T8. **Mock parity (design/direction-a) audited feature-by-feature:** already-implemented set verified (mIRC colors, replies, reactions, typing, preview card, autocomplete, density); remaining gaps → T15 (day bars, join/part lines, inline mentions, code blocks) + T16 (away presence, DM dots, sidebar filter, composer emoji, caps statline); intentional divergences named in the deferred list. Only WS-3, WS-8, push verification, email/reset, and MONITOR presence remain deferred — each named. ✓
- **Placeholder scan:** every code step carries real code; the three "mirror the existing pattern" steps (T2·S6, T4·S8, T5·S4) each name the exact file and the exact assertion to make, with a concrete confirm-first instruction — the WS-6 style that worked. ✓
- **Type consistency:** `notice/setAway/invite/requestNames` names match across connection→manager→ws (T2); `upsertJoined/markParted/listJoined` match T4 usage; `sessionTargetsSchema`/`session:targets` consistent T5 client+server; `mentions?: number` optional everywhere (T7); smoke script consumes only messages defined in the protocol today plus T5's `session:targets`. ✓
- **Honest risks:** (1) ergo image tag/default-config drift — pinned `:stable`, plaintext 6667 is its documented default; if it changes, the smoke fails loudly, which is the point. (2) better-auth signup endpoint shape is verified in T8·S2 before use, not assumed. (3) T4's rejoin-on-registered runs inside `persistingSink` before hub publish — join() on a just-registered connection is safe (irc-framework queues). (4) The `read_markers` column names in T5's SQL are flagged for verification against `schema.ts` before writing the JOIN. (5) T10 and T12 are diagnosis-first by design — the audit proved the *symptom* (no MOTD, no previews) but not the cause; each task reproduces through the real pipeline before fixing, and the reproduction becomes the regression test. (6) T13's Virtuoso header slot may not render in jsdom — the task names the fallback assertion. (7) Phase 2 tasks 9/11/13 include browser screenshots as evidence because jsdom cannot see positioning/visibility — the deferred-list names the final Ralph pass as the merge gate.
- **Ordering:** Phase 1 first, in numeric order (T5 needs T4; T7's noise fix makes T10's console routing safe; T8 needs T4+T5). Phase 2 in numeric order (T9 before T14's polish touches the same files; T11 reuses T7's join-auto-open). CI (T8) lands before Phase 2 starts so every Phase-2 task runs under the reality gate.
