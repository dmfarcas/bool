# WS-5 Channel Browser — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A world-class, searchable/sortable channel directory backed by IRC `/LIST` — each row shows channel name, topic, and member count; results are filterable, sortable by member count / name, virtualized for large lists, previewable (topic + count) before joining, and joinable directly from a result. End the "Server"/status-group cram in the sidebar by relocating the status buffer to a small "server log" affordance in the network header.

**Architecture:** The server already *issues* `LIST` (`IrcConnection.listChannels()` → `client.raw('LIST …')`) and the client already has a `chan:list` request message, a `listChannels(networkId, filter?)` store action, and a `/list` command parse. **But the RPL_LIST (322) rows are never collected as structured data** — they fall through the generic `raw` handler → `formatNumeric()` → get dumped into the `*` status buffer as plain `chat:msg` notices. There is **no `chan:list:result` server message, no `323` (RPL_LISTEND) handling, no reducer case, and no client state to hold results.** This workstream **adds the streaming LIST plumbing** (collect 322 rows in the connection, emit a structured `chan:list:result` batch on 323, add the shared message type + client reducer + store state), then builds `ChannelBrowser.tsx` on top of it, and refactors `Sidebar.tsx` to drop the status group.

**Tech Stack:** React 19 + TypeScript + Zustand (client) · Fastify + irc-framework (server) · `react-virtuoso` (already a client dependency, used in `MessageList.tsx`) · Vitest + React Testing Library + jsdom (client) · Vitest (server) · shared Zod protocol (`packages/shared`).

## Global Constraints

See `2026-07-12-bool-ux-overhaul-INDEX.md` → Global Constraints. Key for this workstream: `.js` relative import extensions; **no hardcoded colors** (use `tokens.css` custom properties); a11y baseline (keyboard-operable, focus trap+restore in the overlay, `role`/labels correct, 24px/44px targets, 4.5:1 contrast, `prefers-reduced-motion`); large lists **virtualized**; SQLite only (this workstream needs **no** DB changes — `/LIST` is fetched live, resolving spec §8 open-question 3 in favor of live fetch); TDD (failing test → minimal impl → green → commit); keep `pnpm -r test` green; all work on `feat/ux-overhaul`.

### Prior-art trace (what exists vs. what must be added)

Read end-to-end before implementing. Current reality:

| Layer | File | State today |
|---|---|---|
| Command parse | `packages/client/src/commands.ts` | ✅ `/list` → `{ kind: 'list'; filter? }` **exists** |
| Store action | `packages/client/src/store/chat-store.ts:406` | ✅ `listChannels(networkId, filter?)` sends `{ type: 'chan:list', networkId, filter? }` **exists** |
| Client request schema | `packages/shared/src/protocol.ts:34` | ✅ `chanListSchema` (`chan:list`) **exists** |
| WS route | `packages/server/src/ws.ts:110` | ✅ `case 'chan:list'` → `ircManager.listChannels(...)` **exists** |
| Manager | `packages/server/src/irc/manager.ts:162` | ✅ `listChannels(userId, networkId, filter?)` **exists** |
| Connection LIST send | `packages/server/src/irc/connection.ts:204` | ✅ `listChannels(filter?)` → `client.raw('LIST …')` **exists** |
| **322 row collection** | `packages/server/src/irc/connection.ts:174` (`raw` handler) | ❌ **MISSING** — 322 lines go to `formatNumeric()` → dumped as `*` status `chat:msg`, never structured |
| **`chan:list:result` server msg** | `packages/shared/src/protocol.ts` | ❌ **MISSING** — no server→client result schema |
| **Client reducer + state** | `packages/client/src/store/chat-store.ts` | ❌ **MISSING** — no `chan:list:result` case, no `channelList` state |
| **ChannelBrowser UI** | — | ❌ **MISSING** — no component; only the tiny inline `#channel` join input in `Sidebar.tsx` |
| Sidebar "Server" cram | `packages/client/src/components/Sidebar.tsx:153-172` | ❌ status buffer jammed into a "Server" group — **to be removed** |

**Conclusion:** the request path (client→server→`LIST`) exists; the **result path (322/323 → structured stream → client state) does NOT and must be added.** This plan adds it.

### Files created / modified

**Server (add streaming LIST result):**
- Modify: `packages/server/src/irc/connection.ts` — collect `322` rows, emit `chan:list:result` on `323`; suppress 322/321/323 from the `*` status dump.
- Modify: `packages/server/src/irc/connection.test.ts` — tests for 322 collection + 323 flush + no status leak.
- Modify: `packages/server/src/irc/numerics.ts` — add `321`/`322`/`323` to `SUPPRESS`.
- Modify: `packages/server/src/irc/numerics.test.ts` — assert LIST numerics are suppressed.

**Shared (new server→client message type):**
- Modify: `packages/shared/src/protocol.ts` — add `chanListResultSchema` (`chan:list:result`) + include in `serverMessageSchema`; bump `PROTOCOL_VERSION`.
- Modify: `packages/shared/src/protocol-commands.test.ts` — assert `chan:list:result` parses.

**Client (state, reducer, UI, sidebar refactor):**
- Modify: `packages/client/src/store/types.ts` — add `ChannelListEntry`, `channelList` state field, `channelListLoading`.
- Modify: `packages/client/src/store/chat-store.ts` — `chan:list:result` reducer; set `channelListLoading` in `listChannels()`.
- Modify: `packages/client/src/store/chat-store.test.ts` — reducer + action tests.
- Create: `packages/client/src/components/ChannelBrowser.tsx` + `ChannelBrowser.test.tsx`.
- Modify: `packages/client/src/components/Sidebar.tsx` — drop the "Server" group; add a "Browse channels" affordance and a small "server log" button in the network header.
- Modify: `packages/client/src/components/Sidebar.test.tsx` (create if absent) — assert no "Server" group; status log affordance present.
- Modify: `packages/client/src/components/AppShell.tsx` — mount `ChannelBrowser` in a `Dialog`, wire open/close + a `bool:open-channel-browser` event.
- Create: `design/channel-browser.html` — static Direction-A mock (Ralph target).

### Interfaces produced

- **Shared:** `chan:list:result` server message: `{ type: 'chan:list:result'; networkId: number; channels: Array<{ channel: string; members: number; topic: string }> }`.
- **Store state:** `ChannelListEntry = { channel: string; members: number; topic: string }`; `channelList: Record<number, ChannelListEntry[]>` (keyed by `networkId`); `channelListLoading: Record<number, boolean>`.
- **Store action (unchanged signature — already exists):** `listChannels(networkId: number, filter?: string): void`.
- **Component:** `ChannelBrowser({ networkId, onClose }: { networkId: number; onClose: () => void })`.

### Interfaces consumed

- **WS-0 primitives:** `EmptyState` from `packages/client/src/components/primitives/EmptyState.js` (no-results state) — `EmptyStateProps { title; description?; icon?; action? }`. `Field` from `.../primitives/Field.js` is available for the search box, but the browser's search input is a simple labeled `<input>` (see Task 6); use `Field` only if a validated field is wanted.
- **chat-store — EXACT signatures (verified in `store/types.ts` / `chat-store.ts`):**
  - `join(networkId: number, channel: string): void` — call as `join(networkId, entry.channel)` (channels from `/LIST` already include the `#` prefix).
  - `select(targetKey: string): void`; `targetKey(networkId, channel)` from `store/chat-store.js`.
  - `listChannels(networkId: number, filter?: string): void`.
- **Dialog:** `packages/client/src/components/Dialog.js` (`Dialog open onClose title` — provides `role="dialog"`, `aria-modal`, Esc, scrim, focus trap+restore). The browser renders **inside** a `Dialog`, so it does not re-implement focus trapping.
- **Seed harness:** `window.__bool.seedDemo()` + `useChat`/`useAppearance` (WS-0).

---

### Task 1: Shared `chan:list:result` message type

**Files:**
- Modify: `packages/shared/src/protocol.ts`
- Modify: `packages/shared/src/protocol-commands.test.ts`

**Interfaces:**
- Produces: `chanListResultSchema` + `chan:list:result` in `ServerMessage`.

- [ ] **Step 1: Write the failing test**

Add to `packages/shared/src/protocol-commands.test.ts` (inside the existing top-level `describe`):

```ts
  it('chan:list:result (server)', () => {
    const msg = parseServerMessage(
      JSON.stringify({
        type: 'chan:list:result',
        networkId: 1,
        channels: [{ channel: '#bool', members: 42, topic: 'the friendly IRC client' }],
      }),
    )
    expect(msg.type).toBe('chan:list:result')
    if (msg.type === 'chan:list:result') {
      expect(msg.channels[0]!.members).toBe(42)
      expect(msg.channels[0]!.channel).toBe('#bool')
    }
  })
```

Ensure the file imports `parseServerMessage` (it already imports `parseClientMessage`; add `parseServerMessage` to the import from `'./protocol.js'` if missing).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/shared test -- src/protocol-commands.test.ts`
Expected: FAIL — `chan:list:result` is not a member of the discriminated union (Zod throws `Invalid discriminator value`).

- [ ] **Step 3: Add the schema**

In `packages/shared/src/protocol.ts`, after `previewResultSchema` (~line 151), add:

```ts
export const chanListResultSchema = z.object({
  type: z.literal('chan:list:result'),
  networkId: z.number().int(),
  channels: z.array(
    z.object({
      channel: z.string(),
      members: z.number().int(),
      topic: z.string(),
    }),
  ),
})
```

Add `chanListResultSchema` to the `serverMessageSchema` discriminated union array (append after `previewResultSchema`):

```ts
export const serverMessageSchema = z.discriminatedUnion('type', [
  welcomeSchema, pongSchema, errorSchema,
  netStateSchema, netListSchema, netErrorSchema,
  chatMsgSchema, chanNamesSchema, chanJoinEvtSchema, chanPartEvtSchema, chanTopicSchema,
  presenceQuitSchema, presenceNickSchema,
  searchResultsSchema, historyBatchSchema,
  readUpdateSchema, readListSchema,
  typingUpdateSchema, reactUpdateSchema,
  previewResultSchema, chanListResultSchema,
])
```

Bump the protocol version (it is a new server message): change `export const PROTOCOL_VERSION = 7` to `export const PROTOCOL_VERSION = 8`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/shared test -- src/protocol-commands.test.ts && pnpm --filter @bool/shared typecheck`
Expected: PASS (new test green; typecheck clean).

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/protocol.ts packages/shared/src/protocol-commands.test.ts
git commit -m "feat(shared): chan:list:result server message + bump PROTOCOL_VERSION to 8"
```

---

### Task 2: Suppress LIST numerics from the status buffer

**Files:**
- Modify: `packages/server/src/irc/numerics.ts`
- Modify: `packages/server/src/irc/numerics.test.ts`

**Rationale:** Today `322` lines are formatted into readable status-buffer notices (see `connection.test.ts` "routes numeric replies into the * status buffer"). Once we collect them structurally (Task 3), they must **not** also spam the `*` buffer. Suppress `321` (RPL_LISTSTART), `322` (RPL_LIST), `323` (RPL_LISTEND).

- [ ] **Step 1: Write the failing test**

Add to `packages/server/src/irc/numerics.test.ts`:

```ts
  it('suppresses LIST numerics (321/322/323)', () => {
    expect(formatNumeric(':server 321 bool Channel :Users Name', 'bool')).toBeNull()
    expect(formatNumeric(':server 322 bool #chan 42 :a topic', 'bool')).toBeNull()
    expect(formatNumeric(':server 323 bool :End of /LIST', 'bool')).toBeNull()
  })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/server test -- src/irc/numerics.test.ts`
Expected: FAIL — `322` currently formats to `'#chan 42 a topic'` (see the existing "formats a LIST reply" test) instead of `null`.

- [ ] **Step 3: Update SUPPRESS and the existing test**

In `packages/server/src/irc/numerics.ts`, extend the set:

```ts
// Numerics already represented as structured events (NAMES / TOPIC / LIST); skip to avoid duplication.
const SUPPRESS = new Set(['353', '366', '332', '333', '321', '322', '323'])
```

The existing test at `numerics.test.ts:7-8` asserts `322` formats to `'#chan 42 a topic'` — that behavior is now intentionally removed. Update it to assert suppression:

```ts
  it('suppresses a LIST (322) reply — now collected structurally, not dumped to status', () =>
    expect(formatNumeric(':server 322 bool #chan 42 :a topic', 'bool')).toBeNull())
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/server test -- src/irc/numerics.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/irc/numerics.ts packages/server/src/irc/numerics.test.ts
git commit -m "feat(server): suppress LIST numerics (321/322/323) from status buffer"
```

---

### Task 3: Collect 322 rows and emit `chan:list:result` on 323

**Files:**
- Modify: `packages/server/src/irc/connection.ts`
- Modify: `packages/server/src/irc/connection.test.ts`

**Interfaces:**
- Produces: the `sink` now emits `{ type: 'chan:list:result', networkId, channels }` when a `323` line arrives, containing all `322` rows accumulated since the last `321`/flush.

**IRC numeric shapes (RFC 1459 / modern ircd):**
- `321` RPL_LISTSTART — `<client> Channel :Users Name` (marks start; reset accumulator).
- `322` RPL_LIST — `<client> <#channel> <visible-count> :<topic>`.
- `323` RPL_LISTEND — `<client> :End of /LIST` (flush accumulator).

The existing `raw` handler at `connection.ts:174` already receives every server line with `e.from_server && typeof e.line === 'string'`. We parse LIST numerics there **before** falling through to `formatNumeric`.

- [ ] **Step 1: Write the failing test**

Add to `packages/server/src/irc/connection.test.ts` (uses the existing `makeConn()` helper that returns `{ conn, client, out }` where `out` collects sink messages):

```ts
  it('collects 322 rows and emits chan:list:result on 323', () => {
    const { client, out } = makeConn()
    client.emit('raw', { line: ':server 321 bool Channel :Users Name', from_server: true })
    client.emit('raw', { line: ':server 322 bool #bool 42 :the friendly IRC client', from_server: true })
    client.emit('raw', { line: ':server 322 bool #general 7 :', from_server: true })
    // No result yet — still streaming
    expect(out.some((m) => m.type === 'chan:list:result')).toBe(false)
    client.emit('raw', { line: ':server 323 bool :End of /LIST', from_server: true })

    const result = out.find((m) => m.type === 'chan:list:result') as any
    expect(result).toBeDefined()
    expect(result.channels).toEqual([
      { channel: '#bool', members: 42, topic: 'the friendly IRC client' },
      { channel: '#general', members: 7, topic: '' },
    ])
  })

  it('does not leak 322 rows into the * status buffer', () => {
    const { client, out } = makeConn()
    client.emit('raw', { line: ':server 322 bool #bool 42 :hi', from_server: true })
    client.emit('raw', { line: ':server 323 bool :End of /LIST', from_server: true })
    const statusMsgs = out.filter((m) => m.type === 'chat:msg' && (m as any).target === '*')
    expect(statusMsgs.every((m) => !(m as any).text.includes('#bool'))).toBe(true)
  })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/server test -- src/irc/connection.test.ts`
Expected: FAIL — no `chan:list:result` is emitted (accumulator/flush not implemented). Note: the "does not leak" test passes only once Task 2 suppression + this collection both land; run both tasks' code before re-running.

- [ ] **Step 3: Implement 322 accumulation + 323 flush**

In `packages/server/src/irc/connection.ts`, add a private accumulator field to the class (near `private connected = false`):

```ts
  private listBuffer: Array<{ channel: string; members: number; topic: string }> = []
```

Add a parser helper (module scope, alongside `stripCrlf`):

```ts
/** Parse a raw LIST numeric line. Returns 'start'|'end' markers or a 322 row. */
function parseListLine(
  rawLine: string,
): { kind: 'start' } | { kind: 'end' } | { kind: 'row'; channel: string; members: number; topic: string } | null {
  let line = rawLine.trim()
  if (line.startsWith(':')) {
    const sp = line.indexOf(' ')
    if (sp === -1) return null
    line = line.slice(sp + 1)
  }
  const sp = line.indexOf(' ')
  const code = sp === -1 ? line : line.slice(0, sp)
  if (code === '321') return { kind: 'start' }
  if (code === '323') return { kind: 'end' }
  if (code !== '322') return null

  // 322: "<client> <#channel> <count> :<topic>"
  const rest = sp === -1 ? '' : line.slice(sp + 1)
  const ti = rest.indexOf(' :')
  const head = ti === -1 ? rest : rest.slice(0, ti)
  const topic = ti === -1 ? '' : rest.slice(ti + 2)
  const parts = head.split(' ').filter(Boolean)
  // parts: [client, #channel, count]  (some ircds omit the leading client token)
  const idx = parts.length >= 3 ? 1 : 0
  const channel = parts[idx]
  const members = Number(parts[idx + 1])
  if (!channel || Number.isNaN(members)) return null
  return { kind: 'row', channel, members, topic }
}
```

Then, in the `raw` handler (currently starting at `connection.ts:174`), intercept LIST numerics **before** `formatNumeric`:

```ts
    client.on('raw', (e: any) => {
      if (!e?.from_server || typeof e.line !== 'string') return

      const listEvt = parseListLine(e.line)
      if (listEvt) {
        if (listEvt.kind === 'start') {
          this.listBuffer = []
        } else if (listEvt.kind === 'row') {
          this.listBuffer.push({ channel: listEvt.channel, members: listEvt.members, topic: listEvt.topic })
        } else {
          // 'end' — flush
          this.sink({ type: 'chan:list:result', networkId: nid, channels: this.listBuffer })
          this.listBuffer = []
        }
        return
      }

      const text = formatNumeric(e.line, client.user.nick)
      if (text) {
        this.sink({ type: 'chat:msg', networkId: nid, target: '*', from: '*', kind: 'notice', text, self: false, time: Date.now() })
      }
    })
```

> Note: some servers send `322` without a preceding `321`. The accumulator starts empty at connection and is only cleared on `321`/`323`, so a bare `322 … 323` sequence still works (rows accumulate then flush).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/server test -- src/irc/connection.test.ts`
Expected: PASS (new tests green; existing "routes numeric replies into the * status buffer" test still passes because it uses a non-LIST numeric or the 322 case — verify: that test at `connection.test.ts:146` uses `322`; **update it** to a non-LIST numeric, e.g. `:server 251 bool :There are 42 users`, asserting `text: 'There are 42 users'`, since 322 no longer reaches the status buffer).

Concretely, change the existing `connection.test.ts:146-151` test to:

```ts
  it('routes non-LIST numeric replies into the * status buffer', () => {
    const { client, out } = makeConn()
    client.emit('raw', { line: ':server 251 bool :There are 42 users online', from_server: true })
    const msg = out.find((m) => m.type === 'chat:msg' && (m as any).target === '*') as any
    expect(msg).toMatchObject({ target: '*', from: '*', kind: 'notice', text: 'There are 42 users online' })
  })
```

Re-run: `pnpm --filter @bool/server test -- src/irc/connection.test.ts` → PASS.

- [ ] **Step 5: Full server suite + typecheck**

Run: `pnpm --filter @bool/server test && pnpm --filter @bool/server typecheck`
Expected: all green.

- [ ] **Step 6: Commit**

```bash
git add packages/server/src/irc/connection.ts packages/server/src/irc/connection.test.ts
git commit -m "feat(server): collect RPL_LIST (322) rows and stream chan:list:result on 323"
```

---

### Task 4: Client store state + `chan:list:result` reducer

**Files:**
- Modify: `packages/client/src/store/types.ts`
- Modify: `packages/client/src/store/chat-store.ts`
- Modify: `packages/client/src/store/chat-store.test.ts`

**Interfaces:**
- Produces: `ChannelListEntry`, `channelList: Record<number, ChannelListEntry[]>`, `channelListLoading: Record<number, boolean>`.
- Consumes: existing `listChannels(networkId, filter?)` action.

- [ ] **Step 1: Write the failing test**

Add to `packages/client/src/store/chat-store.test.ts`:

```ts
  it('listChannels() marks loading and sends chan:list', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().listChannels(1, '#ru*')
    expect(useChat.getState().channelListLoading[1]).toBe(true)
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'chan:list', networkId: 1, filter: '#ru*' }))
  })

  it('stores chan:list:result and clears loading', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().listChannels(1)
    emitServer({
      type: 'chan:list:result',
      networkId: 1,
      channels: [
        { channel: '#bool', members: 42, topic: 'friendly IRC' },
        { channel: '#general', members: 7, topic: '' },
      ],
    })
    const list = useChat.getState().channelList[1]!
    expect(list.map((c) => c.channel)).toEqual(['#bool', '#general'])
    expect(list[0]!.members).toBe(42)
    expect(useChat.getState().channelListLoading[1]).toBe(false)
  })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/store/chat-store.test.ts`
Expected: FAIL — `channelListLoading` / `channelList` are `undefined`; reducer has no `chan:list:result` case.

- [ ] **Step 3: Extend types**

In `packages/client/src/store/types.ts`, add the entry type and state fields:

```ts
export interface ChannelListEntry {
  channel: string
  members: number
  topic: string
}
```

In `interface ChatState`, add:

```ts
  /** networkId → channel directory from the last /LIST */
  channelList: Record<number, ChannelListEntry[]>
  /** networkId → true while a /LIST is in flight */
  channelListLoading: Record<number, boolean>
```

- [ ] **Step 4: Implement in the store**

In `packages/client/src/store/chat-store.ts`:

1. Add to `emptyState`:

```ts
  channelList: {},
  channelListLoading: {},
```

2. Add the reducer case in `reduceServerMessage` (before `default:`):

```ts
    case 'chan:list:result': {
      return {
        channelList: { ...state.channelList, [msg.networkId]: msg.channels },
        channelListLoading: { ...state.channelListLoading, [msg.networkId]: false },
      }
    }
```

3. Update the existing `listChannels` action to set the loading flag:

```ts
    listChannels(networkId: number, filter?: string) {
      set((state) => ({
        channelListLoading: { ...state.channelListLoading, [networkId]: true },
      }))
      _send?.({ type: 'chan:list', networkId, ...(filter ? { filter } : {}) })
    },
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/store/chat-store.test.ts && pnpm --filter @bool/client typecheck`
Expected: PASS (new tests green; typecheck clean — `emptyState` satisfies `ChatState`).

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/store/types.ts packages/client/src/store/chat-store.ts packages/client/src/store/chat-store.test.ts
git commit -m "feat(client): channelList state + chan:list:result reducer + loading flag"
```

---

### Task 5: Author the Direction-A mock (Ralph target)

**Files:**
- Create: `design/channel-browser.html`

**Interfaces:** none (static mock; the parity target for the Ralph loop). Must reuse `tokens.css` token *names* inline, default to dark, expose a light toggle, and render: search box, a sortable column control (Members / Name), a virtualized-looking list with **name + topic + member-count** columns, per-row **Join** button, a preview affordance (topic + count), plus **loading** and **empty** states.

- [ ] **Step 1: Create `design/channel-browser.html`**

A single self-contained HTML file. Inline CSS must use the same token names as `packages/client/src/styles/tokens.css` (`--bg-0…4`, `--ink-0…3`, `--line`, `--line-2`, `--green`, `--red`, `--blue`, `--on-accent`, `--radius`, `--radius-sm`, `--mono`, `--sans`), defined on `:root` for dark and overridden under `.light`. The light toggle is a button that toggles `document.documentElement.classList`.

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>bool — Channel Browser (Direction A)</title>
<style>
  :root {
    --bg-0:#0a0c0d; --bg-1:#0e1113; --bg-2:#101416; --bg-3:#151a1d; --bg-4:#1b2226;
    --line:#20282c; --line-2:#2a343a;
    --ink-0:#e6efe9; --ink-1:#9fb1ab; --ink-2:#63756f; --ink-3:#455049;
    --green:#39e08b; --red:#ff6b6b; --blue:#7aa2f7; --on-accent:#0a0c0d;
    --radius:6px; --radius-sm:4px;
    --mono:'JetBrains Mono',ui-monospace,monospace; --sans:'IBM Plex Sans',system-ui,sans-serif;
  }
  html.light {
    --bg-0:#f4f6f5; --bg-1:#eceeed; --bg-2:#ffffff; --bg-3:#f0f2f1; --bg-4:#e3e7e5;
    --line:#d5dbd8; --line-2:#c2cac6;
    --ink-0:#1a2420; --ink-1:#425049; --ink-2:#6b7a73; --ink-3:#94a29b;
    --on-accent:#0a0c0d;
  }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg-0); color:var(--ink-0); font-family:var(--sans);
         display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; }
  .panel { width:min(720px,100%); background:var(--bg-2); border:1px solid var(--line-2);
           border-radius:var(--radius); overflow:hidden; display:flex; flex-direction:column; max-height:86vh; }
  .hd { display:flex; align-items:center; gap:10px; padding:14px 16px; border-bottom:1px solid var(--line); }
  .hd h1 { margin:0; font-family:var(--mono); font-size:14px; letter-spacing:.04em; }
  .hd .spacer { margin-left:auto; }
  .toggle { font-family:var(--mono); font-size:11px; color:var(--ink-1); background:var(--bg-3);
            border:1px solid var(--line-2); border-radius:var(--radius-sm); padding:5px 9px; cursor:pointer; }
  .controls { display:flex; gap:8px; padding:12px 16px; border-bottom:1px solid var(--line); }
  .search { flex:1; font-family:var(--mono); font-size:13px; color:var(--ink-0); background:var(--bg-3);
            border:1px solid var(--line-2); border-radius:var(--radius-sm); padding:8px 10px; min-height:36px; }
  .sort { font-family:var(--mono); font-size:12px; color:var(--ink-1); background:var(--bg-3);
          border:1px solid var(--line-2); border-radius:var(--radius-sm); padding:0 10px; min-height:36px; cursor:pointer; }
  .rows { overflow-y:auto; }
  .row { display:grid; grid-template-columns: 1fr auto auto; align-items:center; gap:12px;
         padding:11px 16px; border-bottom:1px solid var(--line); }
  .row:hover { background:var(--bg-3); }
  .cname { font-family:var(--mono); font-size:13px; color:var(--ink-0); }
  .ctopic { font-family:var(--sans); font-size:12px; color:var(--ink-2); overflow:hidden;
            text-overflow:ellipsis; white-space:nowrap; max-width:360px; }
  .members { font-family:var(--mono); font-size:12px; color:var(--ink-1); min-width:56px; text-align:right; }
  .join { font-family:var(--mono); font-size:12px; font-weight:600; color:var(--on-accent);
          background:var(--green); border:1px solid var(--green); border-radius:var(--radius-sm);
          padding:6px 12px; min-height:28px; cursor:pointer; }
  .cell-main { display:flex; flex-direction:column; gap:2px; min-width:0; }
  .state { padding:48px 24px; text-align:center; color:var(--ink-2); font-family:var(--sans); }
  .state h2 { margin:0 0 6px; font-size:15px; color:var(--ink-0); }
  .spinner { display:inline-block; width:18px; height:18px; border:2px solid var(--line-2);
             border-top-color:var(--green); border-radius:50%; animation:spin .8s linear infinite; }
  @keyframes spin { to { transform:rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spinner { animation:none; } }
</style>
</head>
<body>
  <section class="panel" role="dialog" aria-label="Channel browser">
    <div class="hd">
      <h1>Browse channels — Libera.Chat</h1>
      <span class="spacer"></span>
      <button class="toggle" onclick="document.documentElement.classList.toggle('light')">◐ theme</button>
    </div>
    <div class="controls">
      <input class="search" aria-label="Search channels" placeholder="Filter by name or topic…" />
      <button class="sort" aria-label="Sort by members">Members ↓</button>
    </div>
    <div class="rows">
      <div class="row">
        <div class="cell-main"><span class="cname">#bool</span><span class="ctopic">the friendly, self-hosted IRC client — bringing IRC to everyone</span></div>
        <span class="members">1,204</span><button class="join">Join</button>
      </div>
      <div class="row">
        <div class="cell-main"><span class="cname">#linux</span><span class="ctopic">general Linux discussion · be nice · no distro wars</span></div>
        <span class="members">842</span><button class="join">Join</button>
      </div>
      <div class="row">
        <div class="cell-main"><span class="cname">#rust</span><span class="ctopic">the Rust programming language</span></div>
        <span class="members">517</span><button class="join">Join</button>
      </div>
      <div class="row">
        <div class="cell-main"><span class="cname">#general</span><span class="ctopic">(no topic set)</span></div>
        <span class="members">7</span><button class="join">Join</button>
      </div>
    </div>
    <!-- LOADING state (toggle by uncommenting):
    <div class="state"><span class="spinner" aria-hidden="true"></span><p>Fetching the channel directory…</p></div>
    -->
    <!-- EMPTY state (WS-0 EmptyState language):
    <div class="state"><h2>No channels match “zzz”</h2><p>Try a different search, or clear the filter.</p></div>
    -->
  </section>
</body>
</html>
```

- [ ] **Step 2: Eyeball it**

Run: `open design/channel-browser.html` (or view in the Ralph loop browser). Confirm dark default, light toggle works, name+topic+members columns, per-row Join, sort control, and the two commented state blocks read correctly.

- [ ] **Step 3: Commit**

```bash
git add design/channel-browser.html
git commit -m "design: Direction-A channel browser mock (Ralph target)"
```

---

### Task 6: `ChannelBrowser` component

**Files:**
- Create: `packages/client/src/components/ChannelBrowser.tsx`
- Create: `packages/client/src/components/ChannelBrowser.test.tsx`

**Interfaces:**
- Produces: `ChannelBrowser({ networkId, onClose }: { networkId: number; onClose: () => void })`.
- Consumes: `useChat` selectors `channelList[networkId]`, `channelListLoading[networkId]`, actions `listChannels(networkId)`, `join(networkId, channel)`, `select(targetKey(...))`; `EmptyState` (WS-0); `Virtuoso` from `react-virtuoso`.

**Behavior:**
- On mount, if no cached list for `networkId`, call `listChannels(networkId)`.
- Search box filters rows by `channel` **or** `topic` (case-insensitive substring).
- Sort control toggles Members-desc ↔ Name-asc.
- **Loading:** when `channelListLoading[networkId]` and no rows yet → spinner state.
- **Empty:** filtered result empty → `EmptyState` (title "No channels match …" / "No channels found", CTA re-runs `listChannels`).
- **Virtualized:** the rows list uses `<Virtuoso>` (matches `MessageList.tsx`) so 10k+ channels stay smooth.
- **Join from a result:** each row's "Join" button calls `join(networkId, entry.channel)` then `select(targetKey(networkId, entry.channel))` then `onClose()`. Keyboard-reachable (native `<button>`).
- **Preview:** each row shows topic + member count inline (the "preview before join"); the row is a labeled group.
- a11y: search input has `aria-label`; sort is a `<button aria-pressed>`; each Join button has an accessible name like `Join #bool`; list items reachable by Tab (Virtuoso renders real DOM buttons).

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/ChannelBrowser.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ChannelBrowser } from './ChannelBrowser.js'
import { useChat, targetKey } from '../store/chat-store.js'

beforeEach(() => useChat.setState(useChat.getInitialState?.() ?? {}, true) as any)

function seedList() {
  useChat.setState({
    channelList: {
      1: [
        { channel: '#bool', members: 1204, topic: 'friendly IRC client' },
        { channel: '#rust', members: 517, topic: 'the Rust language' },
        { channel: '#general', members: 7, topic: '' },
      ],
    },
    channelListLoading: { 1: false },
  })
}

describe('ChannelBrowser', () => {
  it('renders each channel with topic and member count', () => {
    seedList()
    render(<ChannelBrowser networkId={1} onClose={() => {}} />)
    expect(screen.getByText('#bool')).toBeInTheDocument()
    expect(screen.getByText('1,204')).toBeInTheDocument()
    expect(screen.getByText('friendly IRC client')).toBeInTheDocument()
  })

  it('filters by name or topic (case-insensitive)', () => {
    seedList()
    render(<ChannelBrowser networkId={1} onClose={() => {}} />)
    fireEvent.change(screen.getByLabelText(/search channels/i), { target: { value: 'RUST' } })
    expect(screen.getByText('#rust')).toBeInTheDocument()
    expect(screen.queryByText('#bool')).not.toBeInTheDocument()
  })

  it('sorts by name when the sort toggle is pressed', () => {
    seedList()
    render(<ChannelBrowser networkId={1} onClose={() => {}} />)
    // Default sort is members-desc → first row is #bool (1204)
    const sortBtn = screen.getByRole('button', { name: /sort/i })
    fireEvent.click(sortBtn) // → name-asc
    const names = screen.getAllByTestId('cb-name').map((n) => n.textContent)
    expect(names).toEqual(['#bool', '#general', '#rust'])
  })

  it('joins and selects the channel then closes on Join', () => {
    seedList()
    const join = vi.spyOn(useChat.getState(), 'join')
    const select = vi.spyOn(useChat.getState(), 'select')
    const onClose = vi.fn()
    render(<ChannelBrowser networkId={1} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Join #bool' }))
    expect(join).toHaveBeenCalledWith(1, '#bool')
    expect(select).toHaveBeenCalledWith(targetKey(1, '#bool'))
    expect(onClose).toHaveBeenCalled()
  })

  it('requests the list on mount when none is cached', () => {
    const listChannels = vi.fn()
    useChat.setState({ listChannels } as any)
    render(<ChannelBrowser networkId={2} onClose={() => {}} />)
    expect(listChannels).toHaveBeenCalledWith(2)
  })

  it('shows a loading state while fetching with no rows', () => {
    useChat.setState({ channelList: {}, channelListLoading: { 1: true } })
    render(<ChannelBrowser networkId={1} onClose={() => {}} />)
    expect(screen.getByText(/fetching the channel directory/i)).toBeInTheDocument()
  })

  it('shows an empty state when a filter matches nothing', () => {
    seedList()
    render(<ChannelBrowser networkId={1} onClose={() => {}} />)
    fireEvent.change(screen.getByLabelText(/search channels/i), { target: { value: 'zzz-nope' } })
    expect(screen.getByRole('heading', { name: /no channels/i })).toBeInTheDocument()
  })
})
```

> **Virtuoso in jsdom:** `react-virtuoso` measures scroll heights that jsdom reports as 0, so it may render zero items in tests. To keep the list assertions robust, the component renders rows through a small `RowsView` that maps directly over the filtered array **when `import.meta.env.MODE === 'test'` or when `initialItemCount` is provided**, and uses `<Virtuoso>` otherwise. Simpler and equally valid: pass `Virtuoso`'s `initialItemCount={filtered.length}` and `initialTopMostItemIndex={0}` so it renders all rows synchronously in jsdom. Prefer the `initialItemCount` approach (no test-only branch). If rows still don't render under jsdom, fall back to the `MODE === 'test'` plain-map branch — document whichever is used in the component comment.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/ChannelBrowser.test.tsx`
Expected: FAIL — cannot resolve `./ChannelBrowser.js`.

- [ ] **Step 3: Write the implementation**

```tsx
// packages/client/src/components/ChannelBrowser.tsx
import { useEffect, useMemo, useState } from 'react'
import { Virtuoso } from 'react-virtuoso'
import { useChat, targetKey } from '../store/chat-store.js'
import type { ChannelListEntry } from '../store/types.js'
import { EmptyState } from './primitives/EmptyState.js'

type SortMode = 'members' | 'name'

export interface ChannelBrowserProps {
  networkId: number
  onClose: () => void
}

export function ChannelBrowser({ networkId, onClose }: ChannelBrowserProps) {
  const channelList = useChat((s) => s.channelList[networkId])
  const loading = useChat((s) => s.channelListLoading[networkId] ?? false)
  const listChannels = useChat((s) => s.listChannels)
  const join = useChat((s) => s.join)
  const select = useChat((s) => s.select)

  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortMode>('members')

  // Fetch on mount if we have no cached directory for this network.
  useEffect(() => {
    if (!channelList) listChannels(networkId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [networkId])

  const rows = channelList ?? []

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matched = q
      ? rows.filter(
          (c) => c.channel.toLowerCase().includes(q) || c.topic.toLowerCase().includes(q),
        )
      : rows.slice()
    matched.sort((a, b) =>
      sort === 'members' ? b.members - a.members : a.channel.localeCompare(b.channel),
    )
    return matched
  }, [rows, query, sort])

  function handleJoin(entry: ChannelListEntry) {
    join(networkId, entry.channel)
    select(targetKey(networkId, entry.channel))
    onClose()
  }

  const renderRow = (_i: number, entry: ChannelListEntry) => (
    <div className="cb-row" role="group" aria-label={entry.channel}>
      <div className="cb-main">
        <span className="cb-name" data-testid="cb-name">{entry.channel}</span>
        <span className="cb-topic">{entry.topic || '(no topic set)'}</span>
      </div>
      <span className="cb-members" aria-label={`${entry.members} members`}>
        {entry.members.toLocaleString()}
      </span>
      <button type="button" className="cb-join" aria-label={`Join ${entry.channel}`}
              onClick={() => handleJoin(entry)}>
        Join
      </button>
    </div>
  )

  return (
    <div className="cb" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '70vh', maxHeight: 560 }}>
      <div className="cb-controls" style={{ display: 'flex', gap: 8, padding: '4px 0 12px' }}>
        <input
          className="cb-search"
          aria-label="Search channels"
          placeholder="Filter by name or topic…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ flex: 1, fontFamily: 'var(--mono)', fontSize: 13, color: 'var(--ink-0)',
                   background: 'var(--bg-3)', border: '1px solid var(--line-2)',
                   borderRadius: 'var(--radius-sm)', padding: '8px 10px', minHeight: 36 }}
        />
        <button
          type="button"
          className="cb-sort"
          aria-pressed={sort === 'name'}
          aria-label={`Sort by ${sort === 'members' ? 'members' : 'name'}`}
          onClick={() => setSort((s) => (s === 'members' ? 'name' : 'members'))}
          style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-1)',
                   background: 'var(--bg-3)', border: '1px solid var(--line-2)',
                   borderRadius: 'var(--radius-sm)', padding: '0 12px', minHeight: 36, cursor: 'pointer' }}
        >
          {sort === 'members' ? 'Members ↓' : 'Name ↑'}
        </button>
      </div>

      {loading && rows.length === 0 ? (
        <div className="cb-state" role="status" style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--ink-2)', fontFamily: 'var(--sans)' }}>
          <span className="cb-spinner" aria-hidden="true" /> Fetching the channel directory…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={query ? `No channels match “${query}”` : 'No channels found'}
          description={query ? 'Try a different search, or clear the filter.' : 'This network returned no channels.'}
          action={{ label: 'Refresh', onClick: () => listChannels(networkId) }}
        />
      ) : (
        <Virtuoso
          style={{ flex: 1 }}
          data={filtered}
          initialItemCount={filtered.length}
          itemContent={renderRow}
        />
      )}
    </div>
  )
}
```

Add matching token-driven styles to `packages/client/src/styles/app.css` (no hardcoded colors) — the `.cb-row` grid (`1fr auto auto`), `.cb-main`, `.cb-name` (mono), `.cb-topic` (ellipsis, `--ink-2`), `.cb-members` (right-aligned, `--ink-1`), `.cb-join` (accent bg `--green`, `--on-accent` text, `min-height:28px`), and a `.cb-spinner` keyframe gated behind `@media (prefers-reduced-motion: reduce)`. Mirror the mock in `design/channel-browser.html`. Inline styles above cover the controls; the row styles live in CSS so the grid + hover match the mock.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/ChannelBrowser.test.tsx`
Expected: PASS (7 tests). If Virtuoso renders 0 rows under jsdom, apply the `MODE === 'test'` plain-map fallback noted in Step 1 and re-run.

- [ ] **Step 5: Typecheck**

Run: `pnpm --filter @bool/client typecheck`
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/components/ChannelBrowser.tsx packages/client/src/components/ChannelBrowser.test.tsx packages/client/src/styles/app.css
git commit -m "feat(client): ChannelBrowser — searchable/sortable /LIST directory with virtualized rows, preview + join"
```

---

### Task 7: Refactor `Sidebar.tsx` — drop the "Server" group, add browse + server-log affordances

**Files:**
- Modify: `packages/client/src/components/Sidebar.tsx`
- Create: `packages/client/src/components/Sidebar.test.tsx`

**Behavior changes:**
1. **Remove** the `statusTargets` "Server" group block (`Sidebar.tsx:153-172`) from the channel list entirely.
2. Relocate the status buffer to a small **"server log"** button in the network header (`.side-head`), next to `network.host`. It has `aria-label="Server log"`, and on click calls `onSelect(targetKey(network.id, '*'))` (the status target key) so the status buffer is still reachable — just out of the channel list.
3. Add a **"Browse channels"** affordance in the Channels group header (next to the existing `+` join input toggle) that dispatches `window.dispatchEvent(new CustomEvent('bool:open-channel-browser', { detail: { networkId: network.id } }))` — AppShell listens (Task 8).

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/Sidebar.test.tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Sidebar } from './Sidebar.js'
import { useChat, targetKey } from '../store/chat-store.js'

beforeEach(() => useChat.setState(useChat.getInitialState?.() ?? {}, true) as any)

function seed() {
  useChat.setState({
    networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'me', connected: true } },
    targets: {
      [targetKey(1, '#bool')]: { networkId: 1, target: '#bool', kind: 'channel', unread: 0 },
      [targetKey(1, '*')]: { networkId: 1, target: '*', kind: 'status', unread: 0 },
    },
    selected: targetKey(1, '#bool'),
  })
}

describe('Sidebar', () => {
  it('does not render a "Server" status group in the channel list', () => {
    seed()
    render(<Sidebar />)
    expect(screen.queryByText('Server')).not.toBeInTheDocument()
  })

  it('exposes a server-log affordance in the network header', () => {
    seed()
    render(<Sidebar />)
    expect(screen.getByRole('button', { name: /server log/i })).toBeInTheDocument()
  })

  it('exposes a browse-channels affordance', () => {
    seed()
    render(<Sidebar />)
    expect(screen.getByRole('button', { name: /browse channels/i })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/Sidebar.test.tsx`
Expected: FAIL — "Server" text still present; no server-log / browse buttons.

- [ ] **Step 3: Edit `Sidebar.tsx`**

In `NetworkGroup`:
- Delete the entire `statusTargets` block (the `{statusTargets.length > 0 && ( … )}` JSX). Keep the `statusTargets` filter line only if used for the header button count; otherwise remove it too.
- In `.side-head`, after `<div className="net-sub">{network.host}</div>`, add a server-log button:

```tsx
        <button
          type="button"
          className="net-log"
          aria-label="Server log"
          title="Server log"
          onClick={() => onSelect(targetKey(network.id, '*'))}
          style={{ marginLeft: 'auto', background: 'none', border: 'none',
                   color: 'var(--ink-3)', cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 12 }}
        >
          ⧉ log
        </button>
```

  (Wrap the `.net-title`/`.net-sub`/button in a flex row so the button sits at the end of the header. `NetworkGroup` already receives `onSelect` and `network`.)

- In the Channels `grp-h`, next to the existing `+` button, add a browse button:

```tsx
              <button
                type="button"
                className="grp-add"
                aria-label="Browse channels"
                title="Browse channels"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent('bool:open-channel-browser', { detail: { networkId: network.id } }),
                  )
                }
                style={{ background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer' }}
              >
                ⌕
              </button>
```

  Place it before or after the existing `+` toggle inside the same `grp-h` (adjust `marginLeft: 'auto'` so the two buttons group at the right).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/Sidebar.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Typecheck + full client suite**

Run: `pnpm --filter @bool/client typecheck && pnpm --filter @bool/client test`
Expected: all green (no other test depended on the "Server" group text).

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/components/Sidebar.tsx packages/client/src/components/Sidebar.test.tsx
git commit -m "refactor(client): drop Sidebar Server-group cram; add server-log + browse-channels affordances"
```

---

### Task 8: Mount `ChannelBrowser` in `AppShell` and wire the open event

**Files:**
- Modify: `packages/client/src/components/AppShell.tsx`

**Behavior:** AppShell listens for `bool:open-channel-browser` (dispatched by the Sidebar browse button and, later, WS-6 `/list`), stores the `networkId` from `event.detail`, and renders `<ChannelBrowser>` inside a `Dialog` titled "Browse channels". Close resets state.

- [ ] **Step 1: Add state + listener + dialog**

Mirror the existing `networkSettings` pattern (`AppShell.tsx:96-115`). Add:

```tsx
  const [browserNetId, setBrowserNetId] = useState<number | null>(null)
  const closeBrowser = useCallback(() => setBrowserNetId(null), [])

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent).detail as { networkId?: number } | undefined
      if (typeof detail?.networkId === 'number') setBrowserNetId(detail.networkId)
    }
    window.addEventListener('bool:open-channel-browser', onOpen)
    return () => window.removeEventListener('bool:open-channel-browser', onOpen)
  }, [])
```

Render, alongside the existing Network Settings `Dialog`:

```tsx
      <Dialog open={browserNetId !== null} onClose={closeBrowser} title="Browse channels">
        {browserNetId !== null && (
          <ChannelBrowser networkId={browserNetId} onClose={closeBrowser} />
        )}
      </Dialog>
```

Add the import: `import { ChannelBrowser } from './ChannelBrowser.js'`.

- [ ] **Step 2: Typecheck + full client suite**

Run: `pnpm --filter @bool/client typecheck && pnpm --filter @bool/client test`
Expected: all green.

- [ ] **Step 3: Commit**

```bash
git add packages/client/src/components/AppShell.tsx
git commit -m "feat(client): mount ChannelBrowser in a Dialog via bool:open-channel-browser"
```

---

### Task 9: Full-suite green + protocol version sanity

**Files:** none (verification).

- [ ] **Step 1: Run the whole workspace suite**

Run: `pnpm -r test`
Expected: all packages green (shared, server, client). In particular the `hello`/`welcome` handshake still works with `PROTOCOL_VERSION = 8` — check `packages/server` and `packages/client` don't hardcode `7` anywhere:

Run: `grep -rn "PROTOCOL_VERSION\|clientVersion" packages/server/src packages/client/src`
Expected: all references import the constant (no literal `7`). If any test asserts the literal `7`, update it to `8`.

- [ ] **Step 2: Typecheck all**

Run: `pnpm -r typecheck`
Expected: clean.

- [ ] **Step 3: Commit any fixes**

```bash
git add -A
git commit -m "test: keep full suite green after chan:list:result protocol bump"
```

---

### Task 10: Ralph loop gate (visual + a11y + interaction)

**REQUIRED SUB-SKILL:** use the `chrome-devtools` and `a11y-debugging` skills. This is the closing gate defined in `2026-07-12-bool-ux-overhaul-INDEX.md` → "The Ralph Loop". **Exit only when visual ≈ mock AND a11y ✓ AND interaction ✓.** Parity target: `design/channel-browser.html`.

- [ ] **Step 1: Start the client dev server and open a page**

Run: `pnpm --filter @bool/client dev` (Vite, port 5173).
Then, via chrome-devtools MCP: `new_page` → `navigate_page` to `http://localhost:5173`.

- [ ] **Step 2: Seed deterministic state (no IRC stack)**

`evaluate_script`:

```js
const { useChat, useAppearance } = window.__bool
useAppearance.getState().setTheme('a')
useAppearance.getState().setDensity('compact')
window.__bool.seedDemo()   // one connected network + channels + a selection (WS-0)
```

Then seed a **fixture LIST result** directly (simulating a `chan:list:result` arrival) so the browser has a large, virtualization-worthy directory:

```js
const { useChat } = window.__bool
const netId = Number(Object.keys(useChat.getState().networks)[0])
const channels = Array.from({ length: 2500 }, (_, i) => ({
  channel: '#' + ['bool','linux','rust','general','music','games','ops','dev'][i % 8] + (i > 7 ? '-' + i : ''),
  members: Math.max(1, 5000 - i * 2),
  topic: i % 5 === 0 ? '' : 'topic for channel ' + i,
}))
useChat.setState({
  channelList: { ...useChat.getState().channelList, [netId]: channels },
  channelListLoading: { ...useChat.getState().channelListLoading, [netId]: false },
})
window.dispatchEvent(new CustomEvent('bool:open-channel-browser', { detail: { networkId: netId } }))
```

- [ ] **Step 3: Visual parity (desktop + mobile)**

- `resize_page` 1440×900 → `take_screenshot` → compare against `design/channel-browser.html` (open the mock in a second page). Reconcile: header title, search + sort controls row, row grid (name+topic+members+Join), spacing, accent Join button, dark theme.
- `resize_page` 390×844 → `take_screenshot` → confirm the panel is usable on mobile: controls stack/fit, rows remain legible, Join reachable (44px touch target on mobile).
- Save evidence: `/design/shots/impl-ws5-desktop.png` and `/design/shots/impl-ws5-mobile.png`.

- [ ] **Step 4: A11y audit (`a11y-debugging` skill)**

- Keyboard-only: Tab into the Dialog → search input → sort button → first Join button → subsequent rows; confirm focus is visible and never obscured; Esc closes the Dialog and **restores focus** to the browse trigger (Dialog provides trap+restore).
- ARIA: search input has an accessible name ("Search channels"); sort is `aria-pressed`; each Join has a unique accessible name ("Join #bool"); the panel is a `role="dialog"` (from `Dialog`) with a title.
- Contrast: verify 4.5:1 for `--ink-1`/`--ink-2` on row backgrounds across a couple of themes (switch `setTheme('a')` then a light theme via `useAppearance`).
- Targets: Join buttons ≥24px (≥44px at mobile viewport). Reduced motion: with `prefers-reduced-motion`, the loading spinner does not animate.
- Optionally `lighthouse_audit` (a11y category) on the page.

- [ ] **Step 5: Interaction (drive the real flow)**

- **Search:** `fill` the search box with `rust` → assert only `#rust*` rows show (`take_snapshot` or `evaluate_script` reading the DOM).
- **Sort:** `click` the sort toggle → assert order flips to name-asc (first visible row name changes).
- **Preview:** confirm each row shows topic + member count inline before joining (visible in snapshot).
- **Loading state:** `evaluate_script` set `channelList` empty + `channelListLoading[netId]=true`, re-open → assert the "Fetching the channel directory…" status shows.
- **Empty state:** restore rows, type `zzz-nope` → assert the `EmptyState` heading ("No channels match …") + Refresh CTA render.
- **Join updates sidebar:** clear the filter, `click` "Join #bool" → assert (a) the Dialog closes, (b) the store now has `#bool` selected and a target for it (`evaluate_script`: `useChat.getState().selected === netId + ':#bool'`), and (c) the sidebar Channels group shows `#bool`.
- **Large-list virtualization:** with 2500 rows, confirm the DOM contains only a windowed subset of `.cb-row` nodes (`evaluate_script`: `document.querySelectorAll('.cb-row').length` is far less than 2500), proving virtualization.
- **Keyboard-complete:** repeat the join flow using only Tab/Enter.
- **Desktop + mobile parity:** re-run the join at 390×844 to confirm it works on mobile.

- [ ] **Step 6: Reconcile any deltas, then commit evidence**

Any visual/a11y/interaction failure → fix in code → repeat from Step 1. On exit:

```bash
git add design/shots/impl-ws5-desktop.png design/shots/impl-ws5-mobile.png
git commit -m "test(ws5): Ralph loop evidence — channel browser visual + a11y + interaction pass"
```

---

## Self-Review

- **Prior-art honesty:** the plan explicitly states the request path (`chan:list` → server `LIST`) **already exists**, and the **result path (322/323 → structured `chan:list:result` → client state) does NOT and is added** (Tasks 1–4), based on reading `commands.ts`, `chat-store.ts`, `protocol.ts`, `ws.ts`, `manager.ts`, `connection.ts`, `numerics.ts`. ✓
- **Spec coverage:** delivers spec §1.5 (rank by member count, filter, preview topic+count before joining, join from results), §1.6 (EmptyState), §4 WS-5 (browser + server `/LIST` plumbing + drop the "Server" group + relocate status buffer), §6 (tokens, a11y baseline, virtualized large lists, live fetch resolving §8 Q3). ✓
- **Exact signatures:** consumes chat-store `join(networkId, channel)`, `select(targetKey(...))`, `listChannels(networkId, filter?)` verbatim from `store/types.ts`; consumes WS-0 `EmptyState`; renders inside the existing `Dialog` (focus trap+restore reused, not re-implemented). ✓
- **Conventions:** `.js` relative imports; tokens only (no hardcoded colors); Vitest + RTL client tests mirror `Dialog.test.tsx`/`chat-store.test.ts` style; server tests mirror `connection.test.ts`/`numerics.test.ts`; real code + exact commands + expected output + commit per task; no placeholders. ✓
- **First task = mock** (`design/channel-browser.html`, Direction A, dark default + light toggle, name/topic/members columns, sort, Join, loading + empty states) as the Ralph target; **final task = Ralph gate** with concrete chrome-devtools MCP steps, `window.__bool.seedDemo()` + an `evaluate_script` LIST fixture, and acceptance covering open→search/sort→preview→join-updates-sidebar, loading + empty states, virtualization, keyboard-completeness, and desktop+mobile parity. ✓
- **Risk noted:** `react-virtuoso` reports 0-height in jsdom; the component uses `initialItemCount={filtered.length}` (with a documented `MODE==='test'` plain-map fallback) so unit tests render rows deterministically while production stays virtualized. ✓
