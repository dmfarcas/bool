# WS-6 Cmd-K Overhaul — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the command palette into the keyboard home for everything: scope chips that **actually filter** the result set, a proper **ARIA combobox** (focus stays in the input, `aria-activedescendant` tracks a virtual highlight), the **full IRC command set** as runnable palette commands with inline argument hints, **inline shortcut teaching** on action rows, and a **`?` cheatsheet overlay** listing every shortcut and command.

**Architecture:** The current palette (`CommandPalette.tsx`) is built on [`cmdk`](https://github.com/pacocoursey/cmdk). cmdk already does two things the APG combobox needs — it keeps DOM focus in the input while Arrow keys move a virtual highlight, and it fuzzy-filters items — **but it does NOT emit the APG ARIA attributes**: cmdk's `CommandInput` renders a bare `<input cmdk-input>` (no `role="combobox"`, no `aria-expanded`, no `aria-controls`, no `aria-activedescendant`), and `CommandList`/`CommandItem` carry `cmdk-*` data-attributes rather than `role="listbox"`/`role="option"`. **So this workstream keeps cmdk's filtering/keyboard engine and layers the missing ARIA on top**: wire `role`s and the `aria-*` attributes explicitly, driving `aria-activedescendant` off cmdk's selected-value (`[cmdk-item][data-selected="true"]`). Scope filtering is done by narrowing which `CommandGroup`s/`CommandItem`s render for the active chip. The full IRC command set is added as `CommandItem`s that reuse the existing `parseCommand` → `chat-store` dispatch path (extended in `commands.ts` where a command is missing). A new `ShortcutCheatsheet.tsx` overlay is opened by a global `?` handler.

**Tech Stack:** React 19 + TypeScript, `cmdk`, Zustand store (`chat-store.ts`), Vitest + React Testing Library + jsdom. Consumes the WS-0 `Kbd` primitive.

## Global Constraints

See `2026-07-12-bool-ux-overhaul-INDEX.md` → Global Constraints. Key for this workstream: `.js` import extensions; **no hardcoded colors** (tokens from `styles/tokens.css`; the palette's existing `cp-*` classes already resolve to tokens — keep using them, and reuse the `Kbd` primitive rather than the ad-hoc inline `.cp-kbd`); a11y baseline (keyboard-operable, focus trap + restore, icon+text status, 24px targets, 4.5:1 contrast, `prefers-reduced-motion`); TDD (failing test → minimal impl → green → commit); tests via `pnpm --filter @bool/client test`; keep the full suite green (`pnpm -r test`); work on branch `feat/ux-overhaul`.

**Depends on:** WS-0 (consumes `Kbd`). **Parallelizable with:** WS-2, WS-4, WS-7. **Mock target:** `design/overlay-command-palette.html` (already exists — do **not** author a new one).

**Files created:**
- `packages/client/src/components/ShortcutCheatsheet.tsx` + `ShortcutCheatsheet.test.tsx` — the `?` overlay listing every shortcut and command.
- `packages/client/src/palette-commands.ts` + `palette-commands.test.ts` — the single source of truth for the IRC command catalog (name, syntax/arg hint, scope, keywords, and how it maps to a `chat-store` action). Consumed by both the palette and the cheatsheet.

**Files modified:**
- `packages/client/src/components/CommandPalette.tsx` — scope chips filter; ARIA combobox wiring; render the IRC command catalog with inline `Kbd` hints; open the cheatsheet on `?`.
- `packages/client/src/components/CommandPalette.test.tsx` — extend with scope-filter, ARIA, and command-dispatch tests (keep existing tests green).
- `packages/client/src/commands.ts` + `commands.test.ts` — extend the parser with the missing commands (`/ban /unban /op /deop /voice /devoice /query /notice /away /back /invite /names`).
- `packages/client/src/store/chat-store.ts` + a store test — add the small store actions the new commands need (`notice`, `setAway`, `invite`, `names`; ban/unban/op/deop/voice/devoice reuse the existing `setMode`; `query` reuses `messageUser`/`select`).

**Interfaces produced (consumed within this workstream + by WS-8 a11y sweep):**
- `PALETTE_COMMANDS: PaletteCommand[]` and `type PaletteCommand = { id: string; name: string; syntax: string; scope: 'Commands'; keywords: string[]; run: (ctx: PaletteRunContext) => void }` from `palette-commands.ts`.
- `type PaletteRunContext = { networkId: number | null; target: string | null; isChannel: boolean; store: ReturnType<typeof useChat.getState>; prefill: (text: string) => void; close: () => void }`.
- `ShortcutCheatsheet(props: { open: boolean; onClose: () => void })`.

**Interfaces consumed:**
- **WS-0 `Kbd`** — `Kbd({ keys: string[] })` from `components/primitives/Kbd.js`. Used for every inline shortcut hint on action rows and throughout the cheatsheet. **Replaces** the ad-hoc local `Kbd`/`.cp-kbd` currently defined inside `CommandPalette.tsx`.
- `parseCommand`, `normalizeChannel`, `ParsedCommand` from `commands.js`.
- `useChat` (store actions) from `store/chat-store.js`; `useAppearance` from `theme.js`.
- `seedDemo` from `dev-seed.js` (WS-0) — for the Ralph loop.

**Verified current-state facts this plan relies on:**
- `CommandPalette.tsx` uses cmdk (`CommandRoot`/`CommandInput`/`CommandList`/`CommandGroup`/`CommandItem`/`CommandEmpty`) with a controlled `query`/`onValueChange`; scope chips are a static `['All','Channels','People','Actions']` `role="group"` with the first hard-coded `active` — **decorative only**.
- The palette defines its own local `Kbd` (renders `.cp-kbd`); this is replaced by the WS-0 primitive.
- `commands.ts` `parseCommand` handles: `/me /join /part /msg /query(→msg) /nick /topic /whois /kick /mode /list`; `ParsedCommand` union covers those. `normalizeChannel` prefixes `#`.
- `chat-store.ts` actions that exist: `join(networkId, channel)`, `part(networkId, channel)`, `messageUser(networkId, nick, text)`, `setNick(networkId, nick)`, `setTopic(networkId, channel, topic)`, `whois(networkId, nick)`, `kick(networkId, channel, nick, reason?)`, `setMode(networkId, target, modes, args?)`, `listChannels(networkId, filter?)`, `connectNetwork(id)`, `select(key)`. Each `_send`s a `chat:...`/`user:...`/`chan:...` WS message via the shared protocol.
- Composer already dispatches parsed commands through those actions (`Composer.tsx` `dispatchInput`) — the palette will reuse the **same** mapping so command behavior stays consistent.
- The mock (`design/overlay-command-palette.html`) shows scope chips (`All / Channels / People / Actions / Recent`), section headers, rows with `.kbd` hints, an inline "Join a channel… /join #channel" action row, and a footer with `↑↓ navigate · ↵ select · Tab filter scope`.

**Design decision — cmdk vs. APG combobox (resolves the spec §1.4 requirement):**
cmdk gives us the *behavior* (focus-stays-in-input + virtual highlight + fuzzy filter) but **not the ARIA**. We therefore **keep cmdk and add the ARIA** (Task 4): set `role="combobox"` + `aria-expanded`/`aria-controls`/`aria-activedescendant` on the input, `role="listbox"` on the list, `role="option"` + stable `id`s on items, and derive `aria-activedescendant` from cmdk's `[data-selected="true"]` item. This is less risk than reimplementing the listbox by hand and satisfies the APG pattern.

---

### Task 1: Extend the slash-command parser with the missing IRC commands

**Files:**
- Modify: `packages/client/src/commands.ts`
- Modify: `packages/client/src/commands.test.ts`

**Interfaces:**
- Produces: new `ParsedCommand` variants — `notice`, `away`, `back`, `invite`, `names`, and mode-shortcut variants (`ban`/`unban`/`op`/`deop`/`voice`/`devoice`) surfaced as `{ kind: 'mode', modes, args }` so they reuse the existing `setMode` dispatch. `/query` already parses to `msg`.
- Consumes: nothing new.

- [ ] **Step 1: Write the failing test**

Append to `packages/client/src/commands.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { parseCommand } from './commands.js'

const chan = { activeTarget: '#dev', isChannel: true }
const pm = { activeTarget: 'ada', isChannel: false }

describe('parseCommand — extended IRC command set (WS-6)', () => {
  it('/notice needs a target and text', () => {
    expect(parseCommand('/notice ada hi there', chan)).toEqual({
      kind: 'notice', target: 'ada', text: 'hi there',
    })
    expect(parseCommand('/notice ada', chan)).toEqual({
      kind: 'error', message: expect.stringContaining('/notice'),
    })
  })

  it('/away sets a message; /back clears it', () => {
    expect(parseCommand('/away brb lunch', chan)).toEqual({ kind: 'away', message: 'brb lunch' })
    expect(parseCommand('/away', chan)).toEqual({ kind: 'away' })
    expect(parseCommand('/back', chan)).toEqual({ kind: 'back' })
  })

  it('/invite needs a nick (channel defaults to the active channel)', () => {
    expect(parseCommand('/invite ada', chan)).toEqual({ kind: 'invite', nick: 'ada', channel: '#dev' })
    expect(parseCommand('/invite ada #other', chan)).toEqual({ kind: 'invite', nick: 'ada', channel: '#other' })
    expect(parseCommand('/invite', chan)).toEqual({ kind: 'error', message: expect.stringContaining('/invite') })
  })

  it('/names lists members (channel-only)', () => {
    expect(parseCommand('/names', chan)).toEqual({ kind: 'names', channel: '#dev' })
    expect(parseCommand('/names #other', chan)).toEqual({ kind: 'names', channel: '#other' })
    expect(parseCommand('/names', pm)).toEqual({ kind: 'error', message: expect.stringContaining('/names') })
  })

  it('mode-shortcut commands compile to a /mode dispatch', () => {
    expect(parseCommand('/op ada', chan)).toEqual({ kind: 'mode', modes: '+o', args: 'ada' })
    expect(parseCommand('/deop ada', chan)).toEqual({ kind: 'mode', modes: '-o', args: 'ada' })
    expect(parseCommand('/voice ada', chan)).toEqual({ kind: 'mode', modes: '+v', args: 'ada' })
    expect(parseCommand('/devoice ada', chan)).toEqual({ kind: 'mode', modes: '-v', args: 'ada' })
    expect(parseCommand('/ban ada!*@*', chan)).toEqual({ kind: 'mode', modes: '+b', args: 'ada!*@*' })
    expect(parseCommand('/unban ada!*@*', chan)).toEqual({ kind: 'mode', modes: '-b', args: 'ada!*@*' })
  })

  it('mode-shortcut commands require a channel and an argument', () => {
    expect(parseCommand('/op', chan)).toEqual({ kind: 'error', message: expect.stringContaining('/op') })
    expect(parseCommand('/op ada', pm)).toEqual({ kind: 'error', message: expect.stringContaining('channel') })
  })

  it('/query still parses to a msg (existing behavior preserved)', () => {
    expect(parseCommand('/query ada hello', chan)).toEqual({ kind: 'msg', nick: 'ada', text: 'hello' })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/commands.test.ts`
Expected: FAIL — the new `notice`/`away`/`back`/`invite`/`names`/mode-shortcut cases are not handled (they hit the `default` → `Unknown command`).

- [ ] **Step 3: Write minimal implementation**

In `packages/client/src/commands.ts`, extend the `ParsedCommand` union:

```ts
export type ParsedCommand =
  | { kind: 'text'; text: string }
  | { kind: 'action'; text: string }
  | { kind: 'join'; channel: string }
  | { kind: 'part'; reason?: string }
  | { kind: 'msg'; nick: string; text: string }
  | { kind: 'nick'; nick: string }
  | { kind: 'topic'; topic: string }
  | { kind: 'whois'; nick: string }
  | { kind: 'kick'; nick: string; reason?: string }
  | { kind: 'mode'; modes: string; args?: string }
  | { kind: 'list'; filter?: string }
  | { kind: 'notice'; target: string; text: string }
  | { kind: 'away'; message?: string }
  | { kind: 'back' }
  | { kind: 'invite'; nick: string; channel: string }
  | { kind: 'names'; channel: string }
  | { kind: 'error'; message: string }
```

Add these `case`s to the `switch` (before `default`). Note `needChannel(name)` and the active channel come from `ctx`; the active channel target is `ctx.activeTarget` when `ctx.isChannel`:

```ts
    case '/notice': {
      const idx = rest.indexOf(' ')
      if (idx === -1) return { kind: 'error', message: '/notice needs a target and a message' }
      return { kind: 'notice', target: rest.slice(0, idx), text: rest.slice(idx + 1).trim() }
    }
    case '/away':
      return rest ? { kind: 'away', message: rest } : { kind: 'away' }
    case '/back':
      return { kind: 'back' }
    case '/invite': {
      const parts = rest.split(/\s+/).filter(Boolean)
      const nick = parts[0]
      if (!nick) return { kind: 'error', message: '/invite needs a nick' }
      const channel = parts[1]
        ? normalizeChannel(parts[1])
        : ctx.isChannel && ctx.activeTarget
          ? ctx.activeTarget
          : null
      if (!channel) return { kind: 'error', message: '/invite needs a channel' }
      return { kind: 'invite', nick, channel }
    }
    case '/names': {
      const channelErr = needChannel('/names')
      const channel = rest ? normalizeChannel(rest.split(' ')[0]!) : ctx.activeTarget
      if (!channel) return channelErr ?? { kind: 'error', message: '/names needs a channel' }
      return { kind: 'names', channel }
    }
    case '/op':
    case '/deop':
    case '/voice':
    case '/devoice':
    case '/ban':
    case '/unban': {
      const channelErr = needChannel(cmd)
      if (channelErr) return channelErr
      const arg = rest.split(' ')[0]
      if (!arg) return { kind: 'error', message: `${cmd} needs a target` }
      const flag = {
        '/op': '+o', '/deop': '-o', '/voice': '+v',
        '/devoice': '-v', '/ban': '+b', '/unban': '-b',
      }[cmd]!
      return { kind: 'mode', modes: flag, args: arg }
    }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/commands.test.ts`
Expected: PASS (existing command tests + the 7 new WS-6 cases).

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/commands.ts packages/client/src/commands.test.ts
git commit -m "feat(client): parse the full IRC command set (/notice /away /back /invite /names /op /deop /voice /devoice /ban /unban)"
```

---

### Task 2: Add the small store actions the new commands dispatch

**Files:**
- Modify: `packages/client/src/store/chat-store.ts`
- Test: add cases to `packages/client/src/store/chat-store.test.ts` (create if absent — check `ls packages/client/src/store/` first)

**Interfaces:**
- Produces store actions: `notice(networkId, target, text)`, `setAway(networkId, message?)`, `invite(networkId, nick, channel)`, `names(networkId, channel)`. `ban/unban/op/deop/voice/devoice` reuse `setMode`; `query` reuses `messageUser` + `select`.
- Consumes: the internal `_send` transport already used by every other action.

- [ ] **Step 0: Confirm the store test file + `_send` capture pattern**

Run: `ls packages/client/src/store/ && grep -n "notice\|setAway\|invite\|names\|_send\|bindSend\|setSend" packages/client/src/store/chat-store.ts | head`
Expected: shows whether a `chat-store.test.ts` exists and how tests inject/capture `_send` (there is an internal `_send?.(...)` transport). Mirror the existing test's `_send`-capture pattern; if no store test exists, capture sends via the same mechanism the store exposes (e.g. a `setSend`/bind function) — **use the exact hook the store already provides; do not invent one.**

- [ ] **Step 1: Write the failing test**

Add (matching the existing `_send`-capture style confirmed in Step 0). Illustrative shape:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useChat } from './chat-store.js'

// Capture outgoing WS messages via the store's send hook (name confirmed in Step 0).
let sent: any[]
beforeEach(() => {
  sent = []
  // e.g. useChat.getState().__setSend((m) => sent.push(m)) — use the real binder.
})

describe('chat-store — WS-6 command actions', () => {
  it('notice() sends a chat:send with notice=true', () => {
    useChat.getState().notice(1, 'ada', 'heads up')
    expect(sent).toContainEqual({ type: 'chat:send', networkId: 1, target: 'ada', text: 'heads up', notice: true })
  })
  it('setAway() sends user:away with the message; empty clears it', () => {
    useChat.getState().setAway(1, 'brb')
    expect(sent).toContainEqual({ type: 'user:away', networkId: 1, message: 'brb' })
    useChat.getState().setAway(1)
    expect(sent).toContainEqual({ type: 'user:away', networkId: 1 })
  })
  it('invite() sends user:invite', () => {
    useChat.getState().invite(1, 'ada', '#dev')
    expect(sent).toContainEqual({ type: 'user:invite', networkId: 1, nick: 'ada', channel: '#dev' })
  })
  it('names() requests the member list', () => {
    useChat.getState().names(1, '#dev')
    expect(sent).toContainEqual({ type: 'chan:names', networkId: 1, channel: '#dev' })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/store/chat-store.test.ts`
Expected: FAIL — `notice`/`setAway`/`invite`/`names` are not functions on the store.

- [ ] **Step 3: Write minimal implementation**

In `packages/client/src/store/chat-store.ts`, next to the existing `whois`/`kick`/`setMode` actions:

```ts
    notice(networkId: number, target: string, text: string) {
      _send?.({ type: 'chat:send', networkId, target, text, notice: true })
    },

    setAway(networkId: number, message?: string) {
      _send?.({ type: 'user:away', networkId, ...(message ? { message } : {}) })
    },

    invite(networkId: number, nick: string, channel: string) {
      _send?.({ type: 'user:invite', networkId, nick, channel })
    },

    names(networkId: number, channel: string) {
      _send?.({ type: 'chan:names', networkId, channel })
    },
```

> **Protocol note (do this in the same task):** `chat:send` already exists but its schema has no `notice` flag, and `user:away` / `user:invite` are net-new client→server messages; the client-side `chan:names` request also needs a schema. Extend `packages/shared/src/protocol.ts`: add `notice: z.boolean().optional()` to `chatSendSchema`; add `userAwaySchema` (`{ type: 'user:away', networkId, message?: string }`), `userInviteSchema` (`{ type: 'user:invite', networkId, nick, channel }`), and a client-request `chanNamesReqSchema` (`{ type: 'chan:names:req', networkId, channel }` — use `chan:names:req` if `chan:names` is already taken as a server→client event; adjust the store action's `type` string to match). Add each to `clientMessageSchema`'s `discriminatedUnion`. Server handling of these can be a thin passthrough (a follow-up; not required for the palette to be runnable and tested at the store boundary). **Confirm the exact server→client `chan:names` direction before choosing the request type string.**

Add the four new methods to the store's TypeScript interface/type as well so `typecheck` passes.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/store/chat-store.test.ts && pnpm --filter @bool/shared test`
Expected: PASS (store actions + protocol schemas parse).

- [ ] **Step 5: Typecheck + commit**

Run: `pnpm --filter @bool/client typecheck && pnpm --filter @bool/shared typecheck`
Expected: green.

```bash
git add packages/client/src/store/chat-store.ts packages/client/src/store/chat-store.test.ts packages/shared/src/protocol.ts
git commit -m "feat(client): store actions + protocol for notice/away/invite/names (WS-6 commands)"
```

---

### Task 3: The IRC command catalog (`palette-commands.ts`)

**Files:**
- Create: `packages/client/src/palette-commands.ts`
- Test: `packages/client/src/palette-commands.test.ts`

**Interfaces:**
- Produces: `PALETTE_COMMANDS`, `PaletteCommand`, `PaletteRunContext` (see header). This is the single source of truth consumed by both the palette (Task 5) and the cheatsheet (Task 6), so the two can never drift.
- Consumes: `parseCommand` from `commands.js`; store action names.

- [ ] **Step 1: Write the failing test**

```ts
// packages/client/src/palette-commands.test.ts
import { describe, it, expect, vi } from 'vitest'
import { PALETTE_COMMANDS } from './palette-commands.js'
import type { PaletteRunContext } from './palette-commands.js'

const CMDS = [
  '/join', '/part', '/msg', '/me', '/nick', '/topic', '/whois', '/kick',
  '/ban', '/unban', '/mode', '/query', '/notice', '/away', '/back',
  '/invite', '/list', '/names', '/op', '/deop', '/voice', '/devoice',
]

function makeCtx(store: Record<string, any>): PaletteRunContext {
  return {
    networkId: 1, target: '#dev', isChannel: true,
    store: store as any, prefill: vi.fn(), close: vi.fn(),
  }
}

describe('PALETTE_COMMANDS', () => {
  it('includes every required IRC command exactly once', () => {
    const names = PALETTE_COMMANDS.map((c) => c.name)
    for (const c of CMDS) expect(names).toContain(c)
    // no duplicates
    expect(new Set(names).size).toBe(names.length)
  })

  it('every command has a syntax/arg hint and is scoped to Commands', () => {
    for (const c of PALETTE_COMMANDS) {
      expect(c.syntax.length).toBeGreaterThan(0)
      expect(c.scope).toBe('Commands')
      expect(typeof c.run).toBe('function')
    }
  })

  it('/topic runs store.setTopic with the active channel and prefilled text', () => {
    // Commands that take free-form args prefill the composer/input; ones that are
    // directly runnable dispatch. /topic with no arg should prefill "/topic ".
    const setTopic = vi.fn()
    const prefill = vi.fn()
    const cmd = PALETTE_COMMANDS.find((c) => c.name === '/topic')!
    cmd.run({ networkId: 1, target: '#dev', isChannel: true,
      store: { setTopic } as any, prefill, close: vi.fn() })
    // With no argument captured in the palette, /topic teaches by prefilling the input.
    expect(prefill).toHaveBeenCalledWith('/topic ')
  })

  it('/names is directly runnable and calls store.names', () => {
    const names = vi.fn()
    const close = vi.fn()
    const cmd = PALETTE_COMMANDS.find((c) => c.name === '/names')!
    cmd.run({ networkId: 1, target: '#dev', isChannel: true,
      store: { names } as any, prefill: vi.fn(), close })
    expect(names).toHaveBeenCalledWith(1, '#dev')
    expect(close).toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/palette-commands.test.ts`
Expected: FAIL — cannot resolve `./palette-commands.js`.

- [ ] **Step 3: Write minimal implementation**

```ts
// packages/client/src/palette-commands.ts
import type { useChat } from './store/chat-store.js'

export interface PaletteRunContext {
  networkId: number | null
  target: string | null
  isChannel: boolean
  store: ReturnType<typeof useChat.getState>
  prefill: (text: string) => void // put "/cmd " into the input so the user completes args
  close: () => void
}

export interface PaletteCommand {
  id: string
  name: string          // "/topic"
  syntax: string        // "/topic <text>"  (inline arg hint, shown as the row subtitle)
  scope: 'Commands'
  keywords: string[]
  run: (ctx: PaletteRunContext) => void
}

// Commands that need free-form arguments prefill the input (teaching the syntax);
// argument-free / channel-context commands dispatch immediately and close.
const prefill = (text: string) => (c: PaletteRunContext) => c.prefill(text)

export const PALETTE_COMMANDS: PaletteCommand[] = [
  { id: 'cmd-join', name: '/join', syntax: '/join <#channel>', scope: 'Commands',
    keywords: ['join', 'channel', 'enter'], run: prefill('/join #') },
  { id: 'cmd-part', name: '/part', syntax: '/part [reason]', scope: 'Commands',
    keywords: ['part', 'leave', 'close'],
    run: (c) => { if (c.networkId && c.target) c.store.part(c.networkId, c.target); c.close() } },
  { id: 'cmd-msg', name: '/msg', syntax: '/msg <nick> <text>', scope: 'Commands',
    keywords: ['msg', 'message', 'dm', 'pm'], run: prefill('/msg ') },
  { id: 'cmd-me', name: '/me', syntax: '/me <action>', scope: 'Commands',
    keywords: ['me', 'action', 'emote'], run: prefill('/me ') },
  { id: 'cmd-nick', name: '/nick', syntax: '/nick <newnick>', scope: 'Commands',
    keywords: ['nick', 'rename', 'name'], run: prefill('/nick ') },
  { id: 'cmd-topic', name: '/topic', syntax: '/topic <text>', scope: 'Commands',
    keywords: ['topic', 'subject'], run: prefill('/topic ') },
  { id: 'cmd-whois', name: '/whois', syntax: '/whois <nick>', scope: 'Commands',
    keywords: ['whois', 'info', 'user'], run: prefill('/whois ') },
  { id: 'cmd-kick', name: '/kick', syntax: '/kick <nick> [reason]', scope: 'Commands',
    keywords: ['kick', 'remove'], run: prefill('/kick ') },
  { id: 'cmd-ban', name: '/ban', syntax: '/ban <mask>', scope: 'Commands',
    keywords: ['ban', 'block'], run: prefill('/ban ') },
  { id: 'cmd-unban', name: '/unban', syntax: '/unban <mask>', scope: 'Commands',
    keywords: ['unban', 'allow'], run: prefill('/unban ') },
  { id: 'cmd-mode', name: '/mode', syntax: '/mode <target> <flags>', scope: 'Commands',
    keywords: ['mode', 'flags'], run: prefill('/mode ') },
  { id: 'cmd-query', name: '/query', syntax: '/query <nick> <text>', scope: 'Commands',
    keywords: ['query', 'dm', 'pm', 'message'], run: prefill('/query ') },
  { id: 'cmd-notice', name: '/notice', syntax: '/notice <target> <text>', scope: 'Commands',
    keywords: ['notice'], run: prefill('/notice ') },
  { id: 'cmd-away', name: '/away', syntax: '/away [message]', scope: 'Commands',
    keywords: ['away', 'afk'], run: prefill('/away ') },
  { id: 'cmd-back', name: '/back', syntax: '/back', scope: 'Commands',
    keywords: ['back', 'here', 'return'],
    run: (c) => { if (c.networkId) c.store.setAway(c.networkId); c.close() } },
  { id: 'cmd-invite', name: '/invite', syntax: '/invite <nick> [#channel]', scope: 'Commands',
    keywords: ['invite'], run: prefill('/invite ') },
  { id: 'cmd-list', name: '/list', syntax: '/list [filter]', scope: 'Commands',
    keywords: ['list', 'channels', 'browse'],
    run: (c) => { if (c.networkId) c.store.listChannels(c.networkId); c.close() } },
  { id: 'cmd-names', name: '/names', syntax: '/names [#channel]', scope: 'Commands',
    keywords: ['names', 'members', 'users'],
    run: (c) => { if (c.networkId && c.target) c.store.names(c.networkId, c.target); c.close() } },
  { id: 'cmd-op', name: '/op', syntax: '/op <nick>', scope: 'Commands',
    keywords: ['op', 'operator'], run: prefill('/op ') },
  { id: 'cmd-deop', name: '/deop', syntax: '/deop <nick>', scope: 'Commands',
    keywords: ['deop'], run: prefill('/deop ') },
  { id: 'cmd-voice', name: '/voice', syntax: '/voice <nick>', scope: 'Commands',
    keywords: ['voice'], run: prefill('/voice ') },
  { id: 'cmd-devoice', name: '/devoice', syntax: '/devoice <nick>', scope: 'Commands',
    keywords: ['devoice'], run: prefill('/devoice ') },
]
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/palette-commands.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/palette-commands.ts packages/client/src/palette-commands.test.ts
git commit -m "feat(client): IRC command catalog (single source for palette + cheatsheet)"
```

---

### Task 4: Make scope chips filter + wire the APG combobox ARIA

**Files:**
- Modify: `packages/client/src/components/CommandPalette.tsx`
- Modify: `packages/client/src/components/CommandPalette.test.tsx`

**Interfaces:**
- Consumes: WS-0 `Kbd` (`components/primitives/Kbd.js`) — replace the local `Kbd`.

- [ ] **Step 1: Write the failing tests** (append to `CommandPalette.test.tsx`)

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { CommandPalette } from './CommandPalette.js'
// (reuse the existing seedStore()/beforeEach in this file)

describe('CommandPalette — scope chips filter (WS-6)', () => {
  it('chips are tabs/buttons and default to All', () => {
    seedStore()
    render(<CommandPalette open onClose={() => {}} />)
    const chips = screen.getByRole('group', { name: /filter scope/i })
    expect(within(chips).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
    // the five scopes exist
    for (const s of ['All', 'Channels', 'People', 'Actions', 'Commands']) {
      expect(within(chips).getByRole('button', { name: s })).toBeInTheDocument()
    }
  })

  it('selecting the Channels chip hides People (DMs) and Commands', () => {
    seedStore()
    render(<CommandPalette open onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Channels' }))
    expect(screen.getByText('#python')).toBeInTheDocument()      // channel kept
    expect(screen.queryByText('alice')).not.toBeInTheDocument()  // DM hidden
    expect(screen.queryByText('/topic')).not.toBeInTheDocument() // command hidden
  })

  it('selecting the People chip shows DMs and hides channels', () => {
    seedStore()
    render(<CommandPalette open onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'People' }))
    expect(screen.getByText('alice')).toBeInTheDocument()
    expect(screen.queryByText('#python')).not.toBeInTheDocument()
  })

  it('selecting the Commands chip shows every IRC command and hides channels/DMs', () => {
    seedStore()
    render(<CommandPalette open onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Commands' }))
    expect(screen.getByText('/topic')).toBeInTheDocument()
    expect(screen.getByText('/kick')).toBeInTheDocument()
    expect(screen.queryByText('#python')).not.toBeInTheDocument()
    expect(screen.queryByText('alice')).not.toBeInTheDocument()
  })
})

describe('CommandPalette — ARIA combobox (WS-6, W3C APG)', () => {
  it('input is a combobox wired to the listbox', () => {
    seedStore()
    render(<CommandPalette open onClose={() => {}} />)
    const input = screen.getByRole('combobox')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    const listId = input.getAttribute('aria-controls')
    expect(listId).toBeTruthy()
    const list = document.getElementById(listId!)
    expect(list).toHaveAttribute('role', 'listbox')
  })

  it('result rows are options with ids, and arrows move aria-activedescendant while focus stays in the input', () => {
    seedStore()
    render(<CommandPalette open onClose={() => {}} />)
    const input = screen.getByRole('combobox') as HTMLInputElement
    expect(document.activeElement).toBe(input)
    const options = screen.getAllByRole('option')
    expect(options.length).toBeGreaterThan(0)
    options.forEach((o) => expect(o.id).toBeTruthy())
    // ArrowDown moves the virtual highlight; DOM focus must NOT leave the input.
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(input)
    const active = input.getAttribute('aria-activedescendant')
    expect(active).toBeTruthy()
    expect(document.getElementById(active!)).toHaveAttribute('role', 'option')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @bool/client test -- src/components/CommandPalette.test.tsx`
Expected: FAIL — chips are static `<span>`s (no `role="button"`/`aria-pressed`), no `role="combobox"`/`listbox"`/`option"`, no `aria-activedescendant`.

- [ ] **Step 3: Implement — scope state + chip buttons + ARIA wiring**

In `CommandPalette.tsx`:

1. **Remove the local `Kbd`** and import the WS-0 primitive:
   ```ts
   import { Kbd } from './primitives/Kbd.js'
   ```
2. **Scope state:**
   ```ts
   type Scope = 'All' | 'Channels' | 'People' | 'Actions' | 'Commands'
   const [scope, setScope] = useState<Scope>('All')
   // reset scope on open, alongside the existing query reset:
   if (open && !wasOpen.current) { setQuery(''); setScope('All') }
   const showChannels = scope === 'All' || scope === 'Channels'
   const showPeople   = scope === 'All' || scope === 'People'
   const showActions  = scope === 'All' || scope === 'Actions'
   const showCommands = scope === 'All' || scope === 'Commands'
   ```
3. **Chip row → buttons** (replace the decorative `<span>`s):
   ```tsx
   <div className="cp-scope" role="group" aria-label="Filter scope">
     {(['All','Channels','People','Actions','Commands'] as const).map((chip) => (
       <button
         key={chip}
         type="button"
         className={`cp-chip${scope === chip ? ' active' : ''}`}
         aria-pressed={scope === chip}
         onClick={() => setScope(chip)}
       >
         {chip}
       </button>
     ))}
   </div>
   ```
4. **Gate each group** on the scope flag: wrap the Channels `CommandGroup` in `{showChannels && (…)}`, People in `{showPeople && (…)}`, the density/theme/search/sign-out group in `{showActions && (…)}`, and (Task 5) the Commands group in `{showCommands && (…)}`. The inline "Join" group counts as an action → gate on `showActions || showCommands` as appropriate (keep visible under All).
5. **APG ARIA on the input** (cmdk's `CommandInput` forwards arbitrary props to the underlying `<input>`), and give the list a stable id:
   ```tsx
   const listId = useId()
   const [activeId, setActiveId] = useState<string | null>(null)
   // …
   <CommandInput
     className="cp-input"
     role="combobox"
     aria-expanded={true}
     aria-controls={listId}
     aria-activedescendant={activeId ?? undefined}
     aria-autocomplete="list"
     placeholder="Jump to or join a channel, DM, or run a command…"
     value={query}
     onValueChange={setQuery}
     autoFocus
   />
   // …
   <CommandList id={listId} role="listbox" className="cp-list">
   ```
6. **`role="option"` + stable ids on items + track activedescendant.** cmdk marks the current item with `data-selected="true"`; mirror that into `aria-activedescendant`. Give every `CommandItem` `role="option"` and an `id`, and after each render/keystroke read the selected item's id:
   ```tsx
   const rootRef = useRef<HTMLDivElement>(null)
   useEffect(() => {
     const el = rootRef.current?.querySelector<HTMLElement>('[cmdk-item][data-selected="true"]')
     setActiveId(el?.id ?? null)
   })
   // on <CommandRoot ref={rootRef} …>; on each <CommandItem role="option" id={optionId(key)} …>
   ```
   Use a deterministic `optionId(value)` helper (e.g. `` `cp-opt-${value.replace(/[^a-z0-9]+/gi,'-')}` ``) so tests can resolve `getElementById(activeId)`.

> If cmdk's typings reject `role`/`aria-*` on `CommandItem`/`CommandInput`, spread them via a typed `{...({ role: 'option', id } as any)}` shim **only where the DOM attribute is correct** — the attributes land on the real elements. Keep the `as any` local and commented.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @bool/client test -- src/components/CommandPalette.test.tsx`
Expected: PASS — including the pre-existing tests (channels/DMs render, ESC closes, inline join, theme drift guard) **and** the new scope-filter + ARIA tests.

- [ ] **Step 5: Typecheck + commit**

Run: `pnpm --filter @bool/client typecheck`
Expected: green.

```bash
git add packages/client/src/components/CommandPalette.tsx packages/client/src/components/CommandPalette.test.tsx
git commit -m "feat(client): scope chips filter results + APG combobox ARIA (aria-activedescendant, focus stays in input)"
```

---

### Task 5: Render the IRC command catalog with inline shortcut hints; dispatch verified

**Files:**
- Modify: `packages/client/src/components/CommandPalette.tsx`
- Modify: `packages/client/src/components/CommandPalette.test.tsx`

**Interfaces:**
- Consumes: `PALETTE_COMMANDS`/`PaletteRunContext` (Task 3); WS-0 `Kbd`.

- [ ] **Step 1: Write the failing tests** (append)

```tsx
describe('CommandPalette — IRC commands are runnable (WS-6)', () => {
  it('renders a Commands group listing every catalog command with its syntax hint', () => {
    seedStore()
    render(<CommandPalette open onClose={() => {}} />)
    expect(screen.getByText('/topic')).toBeInTheDocument()
    expect(screen.getByText('/topic <text>')).toBeInTheDocument() // inline arg hint
    expect(screen.getByText('/whois')).toBeInTheDocument()
  })

  it('running /names dispatches store.names for the active channel and closes', () => {
    seedStore()
    // make #python the active channel
    useChat.getState().select(targetKey(1, '#python'))
    const namesSpy = vi.spyOn(useChat.getState(), 'names').mockImplementation(() => {})
    const onClose = vi.fn()
    render(<CommandPalette open onClose={onClose} />)
    fireEvent.click(screen.getByText('/names'))
    expect(namesSpy).toHaveBeenCalledWith(1, '#python')
    expect(onClose).toHaveBeenCalled()
    namesSpy.mockRestore()
  })

  it('running /topic (needs an argument) prefills the input rather than dispatching', () => {
    seedStore()
    useChat.getState().select(targetKey(1, '#python'))
    render(<CommandPalette open onClose={() => {}} />)
    fireEvent.click(screen.getByText('/topic'))
    const input = screen.getByRole('combobox') as HTMLInputElement
    expect(input.value).toBe('/topic ')
  })

  it('teaches the palette shortcut inline on an action row via Kbd', () => {
    seedStore()
    render(<CommandPalette open onClose={() => {}} />)
    // Search row carries the ⌘⇧F hint rendered inside <kbd> elements (WS-0 Kbd)
    const kbds = screen.getAllByText((_t, el) => el?.tagName.toLowerCase() === 'kbd')
    expect(kbds.length).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 2: Run to verify fail**

Run: `pnpm --filter @bool/client test -- src/components/CommandPalette.test.tsx`
Expected: FAIL — no Commands group yet; `/topic` etc. absent.

- [ ] **Step 3: Implement — Commands group**

In `CommandPalette.tsx`, build a run context and render the catalog inside a scope-gated group:

```tsx
import { PALETTE_COMMANDS } from '../palette-commands.js'

// derive network/target/isChannel from `selected` (same logic Composer uses)
const nid = selected ? Number(selected.slice(0, selected.indexOf(':'))) : null
const curTarget = selected ? selected.slice(selected.indexOf(':') + 1) : null
const isChannel = selected != null && targets[selected]?.kind === 'channel'

function runCommand(cmd: (typeof PALETTE_COMMANDS)[number]) {
  cmd.run({
    networkId: nid, target: curTarget, isChannel,
    store: useChat.getState(),
    prefill: (text) => setQuery(text),  // teaches syntax; user completes args + Enter re-dispatches via Composer parity
    close: onClose,
  })
}
```

```tsx
{showCommands && (
  <CommandGroup heading="Commands" className="cp-group">
    {PALETTE_COMMANDS.map((cmd) => (
      <CommandItem
        key={cmd.id}
        id={optionId(cmd.id)}
        role="option"
        value={`command:${cmd.name}`}
        keywords={[cmd.name, ...cmd.keywords]}
        onSelect={() => runCommand(cmd)}
        className="cp-item"
      >
        <span className="cp-icon cp-icon-act" aria-hidden>/</span>
        <span className="cp-main">
          <span className="cp-name">{cmd.name}</span>
          <span className="cp-sub">{cmd.syntax}</span>
        </span>
      </CommandItem>
    ))}
  </CommandGroup>
)}
```

Also convert the existing action-row shortcut hints to the WS-0 `Kbd` (already imported in Task 4): the Search row keeps `<Kbd keys={['⌘','⇧','F']} />`, density keeps `<Kbd keys={['⌘','D']} />`, and add `<Kbd keys={['?']} />` to a new "Keyboard shortcuts" action row (Task 6) so shortcuts are taught inline.

> **Prefill semantics:** when a command needs free-form args, `prefill` writes `"/cmd "` into the palette input (teaching the syntax). Pressing Enter on a slash-prefixed input runs it through the same `parseCommand` path the Composer uses. If wiring Enter-to-dispatch inside the palette is out of scope for this pass, `prefill` may instead push the text into the composer and close — **pick one and keep it consistent; the test asserts `input.value === '/topic '`, i.e. the palette-input prefill variant.**

- [ ] **Step 4: Run to verify pass**

Run: `pnpm --filter @bool/client test -- src/components/CommandPalette.test.tsx`
Expected: PASS (commands render with hints; `/names` dispatches; `/topic` prefills; inline `Kbd` present).

- [ ] **Step 5: Full client suite + typecheck + commit**

Run: `pnpm --filter @bool/client typecheck && pnpm --filter @bool/client test`
Expected: all green (existing + new).

```bash
git add packages/client/src/components/CommandPalette.tsx packages/client/src/components/CommandPalette.test.tsx
git commit -m "feat(client): full IRC command set in Cmd-K with inline arg hints + Kbd shortcut teaching"
```

---

### Task 6: `ShortcutCheatsheet` overlay, opened by `?`

**Files:**
- Create: `packages/client/src/components/ShortcutCheatsheet.tsx`
- Test: `packages/client/src/components/ShortcutCheatsheet.test.tsx`
- Modify: `packages/client/src/components/CommandPalette.tsx` (add a global `?` handler + a "Keyboard shortcuts" action row that opens it)

**Interfaces:**
- Produces: `ShortcutCheatsheet({ open, onClose })`.
- Consumes: WS-0 `Kbd`; `PALETTE_COMMANDS` (so the command list can't drift); `useFocusRestore` from `Dialog.js`.

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/ShortcutCheatsheet.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, renderHook, act } from '@testing-library/react'
import { ShortcutCheatsheet, useCheatsheetShortcut } from './ShortcutCheatsheet.js'
import { PALETTE_COMMANDS } from '../palette-commands.js'

describe('ShortcutCheatsheet', () => {
  it('is a labelled modal dialog listing keyboard shortcuts', () => {
    render(<ShortcutCheatsheet open onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: /keyboard shortcuts|cheatsheet/i })
    expect(dialog).toHaveAttribute('aria-modal')
    // The palette shortcut is documented, rendered inside <kbd>.
    expect(screen.getAllByText((_t, el) => el?.tagName.toLowerCase() === 'kbd').length).toBeGreaterThan(0)
  })

  it('lists every command from the catalog (no drift)', () => {
    render(<ShortcutCheatsheet open onClose={() => {}} />)
    for (const c of PALETTE_COMMANDS) {
      expect(screen.getByText(c.name)).toBeInTheDocument()
    }
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    render(<ShortcutCheatsheet open onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })

  it('renders nothing when closed', () => {
    render(<ShortcutCheatsheet open={false} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('useCheatsheetShortcut', () => {
  it('opens on "?" when not typing in an input/textarea', () => {
    const { result } = renderHook(() => useCheatsheetShortcut())
    expect(result.current[0]).toBe(false)
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' })) })
    expect(result.current[0]).toBe(true)
  })

  it('does NOT open when the event target is an input', () => {
    const { result } = renderHook(() => useCheatsheetShortcut())
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }))
    })
    expect(result.current[0]).toBe(false)
    input.remove()
  })
})
```

- [ ] **Step 2: Run to verify fail**

Run: `pnpm --filter @bool/client test -- src/components/ShortcutCheatsheet.test.tsx`
Expected: FAIL — cannot resolve `./ShortcutCheatsheet.js`.

- [ ] **Step 3: Implement**

```tsx
// packages/client/src/components/ShortcutCheatsheet.tsx
import { useState, useEffect, useCallback } from 'react'
import { Kbd } from './primitives/Kbd.js'
import { useFocusRestore } from './Dialog.js'
import { PALETTE_COMMANDS } from '../palette-commands.js'

// Global "?" opener (ignored while typing in a field).
export function useCheatsheetShortcut(): [boolean, () => void, () => void] {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== '?') return
      const t = e.target as HTMLElement | null
      const tag = t?.tagName.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || t?.isContentEditable) return
      e.preventDefault()
      setOpen(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
  return [open, () => setOpen(true), () => setOpen(false)]
}

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['⌘', 'K'], label: 'Open the command palette' },
  { keys: ['⌘', '⇧', 'F'], label: 'Search all message history' },
  { keys: ['⌘', 'D'], label: 'Toggle density (compact ⇄ comfortable)' },
  { keys: ['?'], label: 'Open this cheatsheet' },
  { keys: ['Esc'], label: 'Close the palette / overlay' },
  { keys: ['↑', '↓'], label: 'Move the highlighted result' },
  { keys: ['↵'], label: 'Run the highlighted result' },
]

export function ShortcutCheatsheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  useFocusRestore(open)
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } },
    [onClose],
  )
  if (!open) return null
  return (
    <>
      <div className="cp-scrim" aria-hidden onClick={onClose} />
      <div
        className="cheat-panel"
        role="dialog"
        aria-modal
        aria-label="Keyboard shortcuts"
        onKeyDown={onKeyDown}
      >
        <h2 className="cheat-title">Keyboard shortcuts</h2>
        <ul className="cheat-list">
          {SHORTCUTS.map((s) => (
            <li key={s.label} className="cheat-row">
              <span className="cheat-desc">{s.label}</span>
              <Kbd keys={s.keys} />
            </li>
          ))}
        </ul>
        <h2 className="cheat-title">Commands</h2>
        <ul className="cheat-list">
          {PALETTE_COMMANDS.map((c) => (
            <li key={c.id} className="cheat-row">
              <span className="cheat-cmd">{c.name}</span>
              <span className="cheat-syntax">{c.syntax}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
```

Add token-driven styles for `.cheat-*` to the palette's stylesheet (reuse `--bg-*`/`--ink-*`/`--line`/`--radius`/`--mono` — **no hardcoded colors**; min 24px row targets). Locate the existing `.cp-*` rules (grep `cp-palette` under `packages/client/src`) and add the `.cheat-*` block alongside them.

- [ ] **Step 4: Wire into the palette / app**

- In `CommandPalette.tsx`, add a "Keyboard shortcuts" action row (under `showActions`) that calls a passed-in `onOpenCheatsheet` prop (or dispatches `new CustomEvent('bool:open-cheatsheet')`, mirroring the existing `bool:open-search` pattern), with an inline `<Kbd keys={['?']} />`.
- Mount `useCheatsheetShortcut()` + `<ShortcutCheatsheet>` in the same place `usePaletteShortcut()`/`<CommandPalette>` are mounted (grep for `usePaletteShortcut(` to find the host — likely `AppShell.tsx`/`App.tsx`). Confirm the host before editing.

- [ ] **Step 5: Run to verify pass**

Run: `pnpm --filter @bool/client test -- src/components/ShortcutCheatsheet.test.tsx`
Expected: PASS (6 tests).

- [ ] **Step 6: Full client suite + typecheck + commit**

Run: `pnpm --filter @bool/client typecheck && pnpm --filter @bool/client test`
Expected: all green.

```bash
git add packages/client/src/components/ShortcutCheatsheet.tsx packages/client/src/components/ShortcutCheatsheet.test.tsx packages/client/src/components/CommandPalette.tsx
git commit -m "feat(client): ? cheatsheet overlay listing every shortcut + command"
```

---

### Task 7: Ralph loop — parity + a11y + interaction gate

**Files:** none (verification only); save evidence screenshots.

> **Prerequisite — mock exists:** the parity target is `design/overlay-command-palette.html` (already present — do **not** author a new one). Read it once to re-confirm the target: scope chips (`All / Channels / People / Actions / …`), section headers, rows with inline `.kbd` hints, an inline join action row, and the footer.

Follow **The Ralph Loop** in `2026-07-12-bool-ux-overhaul-INDEX.md`. Use the `chrome-devtools` and `a11y-debugging` skills.

- [ ] **Step 1: Start dev server + open**

Run: `pnpm --filter @bool/client dev` (Vite, port 5173).
Then `new_page` → `navigate_page` to `http://localhost:5173`.

- [ ] **Step 2: Seed deterministic state**

`evaluate_script`:
```js
const { useChat, useAppearance } = window.__bool
useAppearance.getState().setTheme('a')
useAppearance.getState().setDensity('compact')
window.__bool.seedDemo()  // WS-0 fixture: Libera.Chat + channels + a DM, one selected
```

- [ ] **Step 3: Open the palette + Visual parity**

Open with `press_key` Cmd/Ctrl-K (or `evaluate_script` toggling `usePaletteShortcut`).
`resize_page` to desktop (1440×900) then mobile (390×844); `take_screenshot` at each.
Compare against `design/overlay-command-palette.html`: chips row present and styled, section headers, rows with inline `Kbd` hints, footer. Reconcile spacing/grouping deltas. Confirm the palette is usable at 390px (no horizontal scroll; 44px touch targets on chips/rows).

- [ ] **Step 4: A11y audit** (`a11y-debugging` skill)

- Input has `role="combobox"`, `aria-expanded`, `aria-controls` → the `role="listbox"`; rows are `role="option"` with ids.
- **Focus stays in the input** while ArrowUp/Down move the highlight; `aria-activedescendant` updates to the highlighted option's id (verify via `evaluate_script` reading `document.activeElement` + the input's `aria-activedescendant`).
- Focus trap while open; focus **restores** to the prior element on close (Esc).
- 4.5:1 contrast across themes; 24px/44px targets; `prefers-reduced-motion` disables the pop/fade animations.
- Optionally `lighthouse_audit` (a11y category) → no critical violations.

- [ ] **Step 5: Interaction — chips filter, commands run, `?` opens cheatsheet**

- Click **Channels** chip → only channels remain (no DMs/commands). Click **People** → only DMs. Click **Commands** → every `/command` shows with its syntax hint; channels/DMs gone. Assert via `take_snapshot`/`evaluate_script`.
- Type `arch` → results narrow to `#archlinux`; focus never leaves the input.
- Run a representative command: click `/names` (with a channel selected) → assert `chan:names` was dispatched (spy on `window.__bool.useChat.getState()._send` if exposed, or assert via observable store/UI effect); click `/topic` → the input prefills `"/topic "`.
- Close the palette; press `?` (with nothing focused) → the cheatsheet dialog opens, lists shortcuts + every command; Esc closes it and restores focus.

- [ ] **Step 6: Save evidence + commit**

Save final screenshots to `design/shots/impl-ws6-desktop.png` and `design/shots/impl-ws6-mobile.png`.

```bash
git add design/shots/impl-ws6-desktop.png design/shots/impl-ws6-mobile.png
git commit -m "test(client): WS-6 Ralph evidence — chips filter, combobox a11y, commands, cheatsheet (desktop+mobile)"
```

**Exit only when:** visual ≈ mock **AND** a11y ✓ (focus stays in input, `aria-activedescendant` tracks, trap+restore, contrast, targets) **AND** interaction ✓ (chips filter; every command runnable; `?` opens the cheatsheet; shortcuts shown inline; desktop + mobile parity).

- [ ] **Step 7: Final full suite**

Run: `pnpm -r test`
Expected: client + server + shared all green.

---

## Self-Review

- **Spec coverage (§1.4 / §4 WS-6 / §6):** scope chips actually filter (Task 4) ✓; ARIA combobox with `aria-activedescendant` and focus-stays-in-input (Task 4) ✓; full IRC command set with inline arg hints — `/join /part /msg /me /nick /topic /whois /kick /ban /unban /mode /query /notice /away /back /invite /list /names /op /deop /voice /devoice` (Tasks 1–3, 5) ✓; inline shortcut teaching via WS-0 `Kbd` (Tasks 4–5) ✓; `?` cheatsheet overlay in new `ShortcutCheatsheet.tsx` (Task 6) ✓; Ralph loop against the existing mock (Task 7) ✓.
- **cmdk decision, grounded in the real file:** cmdk gives focus-in-input + virtual highlight + fuzzy filter but emits **none** of the APG ARIA (`CommandInput` is a bare `<input cmdk-input>`; items carry `cmdk-*` data-attrs, not `role`s). The plan therefore **keeps cmdk and adds** `role="combobox"`/`aria-expanded`/`aria-controls`/`aria-activedescendant` + `role="listbox"`/`role="option"`, deriving `aria-activedescendant` from cmdk's `[data-selected="true"]`. ✓
- **Interfaces:** consumes WS-0 `Kbd` by name (replacing the ad-hoc local `Kbd`/`.cp-kbd`); produces `PALETTE_COMMANDS`/`PaletteCommand`/`PaletteRunContext` (shared by palette + cheatsheet so they can't drift) and `ShortcutCheatsheet`. ✓
- **Grounded in reality:** every store action mapped to one that exists (`join/part/setTopic/whois/kick/setMode/listChannels/messageUser/select`) or a small new one (`notice/setAway/invite/names`) with the protocol extension called out; mode-shortcut commands compile to the existing `setMode` path; `/query` reuses the existing `msg` parse. ✓
- **Format parity with WS-0/WS-1:** exact header block; Global Constraints → INDEX; Files created/modified + Interfaces produced/consumed; right-sized TDD tasks with real Vitest + @testing-library/react code, exact commands, expected output, commit steps; includes the required scope-filter test, combobox-ARIA test, and a representative command-dispatch test (`/names`, plus `/topic` in commands.test.ts); `.js` imports; tokens only; a11y baseline; final Ralph gate referencing INDEX. ✓
- **Placeholders:** none — the only conditionals are gated behind explicit confirmation steps (store `_send` capture in Task 2 Step 0; cmdk typing shim in Task 4 Step 3; palette host lookup in Task 6 Step 4), each with a concrete `grep`/`ls` to resolve. ✓
- **Risks noted:** (1) cmdk may need an `as any` shim to accept DOM `role`/`aria-*` — kept local and commented. (2) `notice`/`away`/`invite`/`names` need shared-protocol schemas + eventual server passthrough; the client is tested at the store/dispatch boundary now, server wiring is a small follow-up that does not block the palette being runnable and verified.
