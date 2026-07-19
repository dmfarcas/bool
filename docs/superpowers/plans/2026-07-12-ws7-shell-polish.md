# WS-7 Chat View + Shell Polish — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the running shell — `MainPane` / `MessageList` / `MessageRow` / `Sidebar` / `MemberList` — to Direction-A mock parity (message grouping, left timestamp gutter, density-token-driven spacing), wrap the message list in the WS-0 `role="log"` announcer, make the layout responsive (collapsible rail + member list, mobile sidebar drawer, 44px touch targets), and add first-class **empty / loading / error** states throughout.

**Architecture:** The three-pane grid already exists (`.app` in `styles/base.css`: `56px 232px 1fr 200px`; `.members` hides `<1180px` in `styles/app.css`). Message grouping and the timestamp gutter already exist in `MessageList.renderRow` (5-min same-sender threshold → `grouped`) and `MessageRow` (`.msg` full-header rows vs `.cont` continuation rows whose `.gutter` reveals on hover). This workstream **hardens and completes** that foundation rather than rebuilding it: it swaps the ad-hoc empty/loading/error markup for the WS-0 `EmptyState` primitive, wraps the Virtuoso list in the WS-0 `LiveLog` so new messages are announced (`role="log"`, `aria-live="polite"`), extends the responsive CSS with a network-rail toggle + a mobile sidebar drawer + 44px touch targets, and adds explicit loading (history skeleton) and connection-error states. All spacing stays driven by the existing density tokens (`--row-py`, `--group-gap`, `--msg-fs`, `--msg-lh`, `--meta-fs`, `--side-row-h`) in `styles/tokens.css`.

**Tech Stack:** React 19 + TypeScript, Zustand store (`store/chat-store.ts`), `react-virtuoso`, Vitest + React Testing Library + jsdom. Ralph loop via chrome-devtools MCP.

## Global Constraints

See `2026-07-12-bool-ux-overhaul-INDEX.md` → Global Constraints. Key for this workstream: `.js` import extensions on all relative imports; **no hardcoded colors** — spacing driven by density tokens, color/geometry from `styles/tokens.css`; a11y baseline (`role="log"` message list, visible focus, 24px min / 44px touch targets, `prefers-reduced-motion` honored — the `@media (prefers-reduced-motion: reduce)` block already exists at `styles/app.css:1582`); tests via `pnpm --filter @bool/client test`; typecheck via `pnpm --filter @bool/client typecheck`; TDD (failing test → minimal impl → green → commit); commit per task; keep the full client suite green.

**Depends on:** WS-0 (`LiveLog`, `EmptyState`, `seedDemo`). This plan **consumes** those by name; do not re-implement them.

**Files created by this workstream:**
- `packages/client/src/components/ConnectionBanner.tsx` + test — connection-error / reconnecting banner using icon+text (extracted & upgraded from the inline `ErrorBanner` in `AppShell.tsx`).
- `packages/client/src/components/MessageList.test.tsx` — role=log + empty-state + grouping coverage (no test exists today).
- `packages/client/src/components/HistorySkeleton.tsx` + test — reduced-motion-aware loading skeleton for history fetches.

**Files modified by this workstream:**
- `packages/client/src/components/MessageList.tsx` — wrap Virtuoso in `LiveLog`; replace the inline "No messages yet" block with `EmptyState`; add a `loadingHistory` skeleton path.
- `packages/client/src/components/MainPane.tsx` — replace the `.msgs-empty` "Select a channel" block with `EmptyState`; add a mobile "open channels" drawer toggle button + rail/member toggles.
- `packages/client/src/components/MessageRow.tsx` — grouping parity polish (ensure continuation rows omit the nick header; keep density-token spacing).
- `packages/client/src/components/Sidebar.tsx` — mobile drawer semantics (`aria-hidden`/`inert` when closed at narrow widths) + collapsible network rail.
- `packages/client/src/components/MemberList.tsx` — collapsible; `EmptyState` for "no members".
- `packages/client/src/components/AppShell.tsx` — mount `ConnectionBanner`; wire the mobile drawer open/close state and a member-list toggle.
- `packages/client/src/styles/app.css` + `packages/client/src/styles/base.css` — responsive breakpoints (rail collapse, member-list collapse, mobile sidebar drawer), 44px touch targets under `@media (pointer: coarse)`, skeleton styles.

**Interfaces produced (for WS-8 sweep):**
- `ConnectionBanner()` — self-contained; reads `useChat` `connection` + `lastError`; renders nothing when healthy.
- `HistorySkeleton({ rows?: number })` — placeholder shimmer rows; static under reduced-motion.
- CSS: `.drawer-open` on `.app` (mobile sidebar visible), `.rail-collapsed`, `.members-collapsed` state classes.

**Interfaces consumed (from WS-0):**
- `LiveLog({ label, children })` from `./primitives/LiveLog.js` — `role="log"`, `aria-live="polite"`, `aria-label={label}`.
- `EmptyState({ title, description?, icon?, action? })` from `./primitives/EmptyState.js`.
- `seedDemo()` / `DEMO_FIXTURE` from `../dev-seed.js` (Ralph loop seeding).

**Mock parity targets (PNG screenshots — do NOT author new HTML for this workstream):**
- `design/shots/app-a-dark-compact.png` — Direction-A, dark, **compact** density (primary target).
- `design/shots/app-a-dark-comfortable.png` — Direction-A, dark, **comfortable** density.
- `design/shots/app-media.png` — inline media / rich message rows.
- `design/shots/app-rich-features.png` — reactions / replies / join-quit / rich chrome.

**Store shape (verified — use these exact fields in fixtures/tests):**
- `NetworkState { id: number; name: string; host: string; nick: string; connected: boolean }`
- `TargetState { networkId: number; target: string; kind: 'channel'|'pm'|'status'; unread: number; names?: NameEntry[]; topic?: string }`
- `ChatState.connection: 'connecting'|'open'|'closed'`; `ChatState.messages: Record<string, StoredMsg[]>`; `ChatState.selected: string | null`; `ChatState.lastError: { networkId: number; message: string } | null`.
- `targetKey(networkId, target)` from `../store/chat-store.js` builds the `"1:#chan"` key.
- Reset a store between tests with `useChat.setState(useChat.getInitialState?.() ?? {}, true)` (see existing `Sidebar.test.tsx` / `MainPane.test.tsx`).

---

### Task 1: Record the exact mock filenames to diff against

**Files:** none (discovery only — the mocks already exist; do not author new HTML).

- [ ] **Step 1: List the shots directory and record the exact filenames**

Run: `ls design/shots/`
Expected output includes (record these — they are the Ralph parity targets for the final task):
```
app-a-dark-comfortable.png
app-a-dark-compact.png
app-media.png
app-rich-features.png
```
> If any filename differs from the above, use the actual name from `ls` output verbatim in Task 9. Do NOT create or edit any HTML mock — WS-7's targets are these PNG screenshots.

- [ ] **Step 2: Open the two primary shots to fix the visual target in mind**

Read (as images): `design/shots/app-a-dark-compact.png` and `design/shots/app-a-dark-comfortable.png`. Note: left timestamp gutter on every row; consecutive same-author messages grouped (full nick header on the first row only, continuation rows share the gutter and reveal the timestamp on hover); density difference between compact and comfortable is spacing only (row padding, group gap, line-height), never a layout change.

No commit (discovery task).

---

### Task 2: Message list is a `role="log"` live region (wrap Virtuoso in WS-0 `LiveLog`)

**Files:**
- Create: `packages/client/src/components/MessageList.test.tsx`
- Modify: `packages/client/src/components/MessageList.tsx`

**Interfaces:**
- Consumes: `LiveLog` from `./primitives/LiveLog.js`.

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/MessageList.test.tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useChat, targetKey } from '../store/chat-store.js'
import type { StoredMsg } from '@bool/shared'
import { MessageList } from './MessageList.js'

function msg(over: Partial<StoredMsg> & Pick<StoredMsg, 'id' | 'sender' | 'body' | 'ts'>): StoredMsg {
  return { kind: 'privmsg', target: '#bool', ...over } as StoredMsg
}

function seedChannel(msgs: StoredMsg[]) {
  const key = targetKey(1, '#bool')
  useChat.setState({
    networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true } },
    targets: { [key]: { networkId: 1, target: '#bool', kind: 'channel', unread: 0, names: [] } },
    messages: { [key]: msgs },
    selected: key,
    connection: 'open',
  })
}

beforeEach(() => {
  useChat.setState(useChat.getInitialState?.() ?? {}, true)
})

describe('MessageList — role=log announcer', () => {
  it('wraps messages in a role=log live region with an accessible name', () => {
    seedChannel([msg({ id: 'a1', sender: 'ada', body: 'hello', ts: 1_700_000_000_000 })])
    render(<MessageList />)
    const log = screen.getByRole('log', { name: /messages/i })
    expect(log).toBeInTheDocument()
    expect(log).toHaveAttribute('aria-live', 'polite')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/MessageList.test.tsx`
Expected: FAIL — no element with `role="log"` (Virtuoso currently renders a plain scroll container).

- [ ] **Step 3: Wrap the Virtuoso output in `LiveLog`**

In `MessageList.tsx`, import the primitive and wrap the returned `<Virtuoso>` so the scroll region is the live region. `LiveLog` renders a `<div role="log" aria-live="polite" aria-label={label}>`; make it fill the pane and host the virtualized list:

```tsx
import { LiveLog } from './primitives/LiveLog.js'
// ...
return (
  <LiveLog label="Messages">
    <Virtuoso
      key={selected}
      ref={virtuosoRef}
      style={{ flex: 1, overflowY: 'auto' }}
      className="msgs"
      /* ...existing props unchanged... */
    />
  </LiveLog>
)
```

> `LiveLog`'s root div must stretch. Add to `styles/app.css` (token/geometry only, no color):
> ```css
> [role="log"] { flex: 1; display: flex; flex-direction: column; min-height: 0; }
> ```
> This keeps Virtuoso's `flex: 1` height behavior intact inside the log wrapper.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/MessageList.test.tsx`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/components/MessageList.tsx packages/client/src/components/MessageList.test.tsx packages/client/src/styles/app.css
git commit -m "feat(client): message list is a role=log live region via WS-0 LiveLog"
```

---

### Task 3: Message grouping parity — continuation rows omit the repeated nick header

**Files:**
- Modify: `packages/client/src/components/MessageList.test.tsx` (add cases)
- Modify: `packages/client/src/components/MessageRow.tsx` (only if the test exposes a gap)

**Interfaces:** none new.

- [ ] **Step 1: Add the failing grouping tests**

Append to `MessageList.test.tsx`:

```tsx
describe('MessageList — grouping', () => {
  it('shows the nick header on the first message of a run but omits it on the continuation', () => {
    const t = 1_700_000_000_000
    seedChannel([
      msg({ id: 'a1', sender: 'ada', body: 'first', ts: t }),
      msg({ id: 'a2', sender: 'ada', body: 'second', ts: t + 1000 }),
    ])
    const { container } = render(<MessageList />)
    // The nick "ada" appears exactly once — the continuation row has no header.
    const nicks = Array.from(container.querySelectorAll('.msg-head .nick'))
      .filter((el) => el.textContent === 'ada')
    expect(nicks).toHaveLength(1)
    // There is exactly one full row (.msg) and one continuation row (.cont).
    expect(container.querySelectorAll('.msg').length).toBe(1)
    expect(container.querySelectorAll('.cont').length).toBe(1)
  })

  it('does NOT group when a different sender interleaves', () => {
    const t = 1_700_000_000_000
    seedChannel([
      msg({ id: 'a1', sender: 'ada', body: 'hi', ts: t }),
      msg({ id: 'b1', sender: 'kai', body: 'yo', ts: t + 1000 }),
    ])
    const { container } = render(<MessageList />)
    expect(container.querySelectorAll('.msg').length).toBe(2)
    expect(container.querySelectorAll('.cont').length).toBe(0)
  })

  it('does NOT group when messages are more than 5 minutes apart', () => {
    const t = 1_700_000_000_000
    seedChannel([
      msg({ id: 'a1', sender: 'ada', body: 'early', ts: t }),
      msg({ id: 'a2', sender: 'ada', body: 'later', ts: t + 6 * 60 * 1000 }),
    ])
    const { container } = render(<MessageList />)
    expect(container.querySelectorAll('.msg').length).toBe(2)
  })
})
```

> Note: `react-virtuoso` renders all items in jsdom (no real viewport), so both rows are queryable. If Virtuoso's jsdom stub renders zero rows in this environment, fall back to unit-testing `MessageRow` directly — render `<MessageRow msg={...} grouped />` and assert `container.querySelector('.msg-head')` is null and the root has class `cont`. Keep whichever variant makes the assertion real.

- [ ] **Step 2: Run tests to verify status**

Run: `pnpm --filter @bool/client test -- src/components/MessageList.test.tsx`
Expected: The grouping logic already exists (`MessageList.renderRow` sets `grouped` for same-sender, same-kind, `<5min`; `MessageRow` renders `.cont` without `.msg-head` when `grouped`). These tests should PASS as written. **If any FAIL**, the parity gap is real — fix it:

- [ ] **Step 3: Fix `MessageRow` only if a test fails**

If a continuation row still emits a `.msg-head`/`.nick`, ensure the `grouped` privmsg/action branches render `<div className="cont">` with **no** `.msg-head` block (the `action` and `privmsg` grouped branches in `MessageRow.tsx` already do this — verify the `notice` branch and any new branch match). Keep all spacing driven by `.msg`/`.cont` density-token padding in `styles/app.css` (`--row-py`, `--row-gap`); do not hardcode pixels in the component.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @bool/client test -- src/components/MessageList.test.tsx`
Expected: PASS (all grouping cases + the role=log case from Task 2).

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/components/MessageList.test.tsx packages/client/src/components/MessageRow.tsx
git commit -m "test(client): lock message-grouping parity (first row keeps nick, continuations omit it)"
```

---

### Task 4: "No messages yet" empty state via WS-0 `EmptyState`

**Files:**
- Modify: `packages/client/src/components/MessageList.tsx`
- Modify: `packages/client/src/components/MessageList.test.tsx` (add case)

**Interfaces:**
- Consumes: `EmptyState` from `./primitives/EmptyState.js`.

- [ ] **Step 1: Write the failing test**

Append to `MessageList.test.tsx`:

```tsx
describe('MessageList — empty state', () => {
  it('shows a "no messages yet" EmptyState for a selected channel with zero messages', () => {
    const key = targetKey(1, '#bool')
    useChat.setState({
      networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true } },
      targets: { [key]: { networkId: 1, target: '#bool', kind: 'channel', unread: 0, names: [] } },
      messages: { [key]: [] },
      selected: key,
      connection: 'open',
    })
    render(<MessageList />)
    expect(screen.getByRole('heading', { name: /no messages yet/i })).toBeInTheDocument()
    expect(screen.getByText(/be the first to say something/i)).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/MessageList.test.tsx`
Expected: FAIL — the current empty block is a plain `<div>` with text "No messages yet" and no `role="heading"`.

- [ ] **Step 3: Replace the inline empty block with `EmptyState`**

In `MessageList.tsx`, replace the `if (msgs.length === 0) { return (<div ...>No messages yet</div>) }` block with:

```tsx
import { EmptyState } from './primitives/EmptyState.js'
// ...
if (msgs.length === 0) {
  return (
    <div className="msgs-empty-wrap">
      <EmptyState
        title="No messages yet"
        description="Be the first to say something — messages you send appear here instantly."
      />
    </div>
  )
}
```

Add to `styles/app.css` (layout only):
```css
.msgs-empty-wrap { flex: 1; display: flex; align-items: center; justify-content: center; }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/MessageList.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/components/MessageList.tsx packages/client/src/components/MessageList.test.tsx packages/client/src/styles/app.css
git commit -m "feat(client): 'no messages yet' empty state via WS-0 EmptyState"
```

---

### Task 5: "No network selected" empty state in `MainPane`

**Files:**
- Modify: `packages/client/src/components/MainPane.tsx`
- Create: `packages/client/src/components/MainPane.emptystate.test.tsx`

**Interfaces:**
- Consumes: `EmptyState` from `./primitives/EmptyState.js`.

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/MainPane.emptystate.test.tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useChat } from '../store/chat-store.js'
import { MainPane } from './MainPane.js'

beforeEach(() => {
  useChat.setState(useChat.getInitialState?.() ?? {}, true)
})

describe('MainPane — no target selected', () => {
  it('renders an EmptyState heading prompting the user to pick a channel', () => {
    // selected is null in initial state
    render(<MainPane />)
    expect(screen.getByRole('heading', { name: /pick a channel/i })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/MainPane.emptystate.test.tsx`
Expected: FAIL — the current no-target branch renders `.msgs-empty` with a `#` symbol and "Select a channel" text, no heading role.

- [ ] **Step 3: Replace the `.msgs-empty` branch with `EmptyState`**

In `MainPane.tsx`, replace the `else` branch (`<div className="msgs-empty">…Select a channel…</div>`) with:

```tsx
import { EmptyState } from './primitives/EmptyState.js'
// ...
) : (
  <div className="msgs-empty-wrap">
    <EmptyState
      title="Pick a channel to start chatting"
      description="Choose a channel or direct message from the sidebar, or press ⌘K to jump anywhere."
    />
  </div>
)}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/MainPane.emptystate.test.tsx`
Expected: PASS.

- [ ] **Step 5: Confirm the existing MainPane test still passes**

Run: `pnpm --filter @bool/client test -- src/components/MainPane.test.tsx`
Expected: PASS (the ConnDot aria-label test is unaffected).

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/components/MainPane.tsx packages/client/src/components/MainPane.emptystate.test.tsx
git commit -m "feat(client): 'pick a channel' empty state in MainPane via WS-0 EmptyState"
```

---

### Task 6: History-loading skeleton (loading state)

**Files:**
- Create: `packages/client/src/components/HistorySkeleton.tsx`
- Create: `packages/client/src/components/HistorySkeleton.test.tsx`
- Modify: `packages/client/src/components/MessageList.tsx` (render skeleton while first history page is loading)
- Modify: `packages/client/src/styles/app.css` (skeleton styles + reduced-motion)

**Interfaces:**
- Produces: `HistorySkeleton({ rows?: number })`.

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/HistorySkeleton.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HistorySkeleton } from './HistorySkeleton.js'

describe('HistorySkeleton', () => {
  it('is a busy status region announcing that history is loading', () => {
    render(<HistorySkeleton />)
    const status = screen.getByRole('status', { name: /loading/i })
    expect(status).toHaveAttribute('aria-busy', 'true')
  })

  it('renders the requested number of placeholder rows', () => {
    const { container } = render(<HistorySkeleton rows={5} />)
    expect(container.querySelectorAll('.skel-row').length).toBe(5)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/HistorySkeleton.test.tsx`
Expected: FAIL — cannot resolve `./HistorySkeleton.js`.

- [ ] **Step 3: Implement the skeleton (token-styled, reduced-motion aware)**

```tsx
// packages/client/src/components/HistorySkeleton.tsx
export function HistorySkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="skel" role="status" aria-busy="true" aria-label="Loading history">
      {Array.from({ length: rows }).map((_, i) => (
        <div className="skel-row" key={i} aria-hidden="true">
          <span className="skel-gutter" />
          <span className="skel-line" style={{ width: `${45 + ((i * 13) % 40)}%` }} />
        </div>
      ))}
    </div>
  )
}
```

Add to `styles/app.css` (colors from tokens; shimmer honored by the existing reduced-motion block at line ~1582, but add an explicit static fallback):
```css
.skel { display: flex; flex-direction: column; gap: var(--group-gap); padding: 10px 16px; }
.skel-row { display: grid; grid-template-columns: 52px 1fr; gap: 0 10px; align-items: center; }
.skel-gutter, .skel-line {
  height: var(--msg-fs);
  border-radius: var(--radius-sm);
  background: linear-gradient(90deg, var(--bg-3), var(--bg-4), var(--bg-3));
  background-size: 200% 100%;
  animation: skel-shimmer 1.4s ease-in-out infinite;
}
.skel-gutter { width: 34px; justify-self: end; }
@keyframes skel-shimmer { 0% { background-position: 200% 0 } 100% { background-position: -200% 0 } }
@media (prefers-reduced-motion: reduce) {
  .skel-gutter, .skel-line { animation: none; background: var(--bg-3); }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/HistorySkeleton.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Show the skeleton on first history load in `MessageList`**

Gate the skeleton on "a target is selected, we have zero messages for it, and a history request is in flight." The store loads history in `loadHistory`; there is no `loadingHistory` flag today, so derive it locally: when `selected` changes and `msgs.length === 0`, show the skeleton until either messages arrive or a short settle timeout elapses.

```tsx
import { HistorySkeleton } from './HistorySkeleton.js'
// inside MessageList, after computing `msgs`:
const [loadingHistory, setLoadingHistory] = useState(false)
useEffect(() => {
  if (!selected) return
  if (msgs.length === 0) {
    setLoadingHistory(true)
    const id = setTimeout(() => setLoadingHistory(false), 4000) // settle: empty channel, not loading
    return () => clearTimeout(id)
  }
  setLoadingHistory(false)
  return
}, [selected, msgs.length])
// render order: skeleton (loading) → EmptyState (settled + empty) → Virtuoso (has messages)
if (msgs.length === 0 && loadingHistory) {
  return <div className="msgs-empty-wrap"><HistorySkeleton /></div>
}
```

> If WS-0 or a later store change adds an explicit `loadingHistory: Record<string, boolean>` to `ChatState`, prefer reading that over the timeout heuristic — swap the `loadingHistory` local for `useChat((s) => s.loadingHistory[selected] ?? false)` and delete the timeout effect. Keep the render order identical.

- [ ] **Step 6: Typecheck + run the MessageList suite**

Run: `pnpm --filter @bool/client typecheck && pnpm --filter @bool/client test -- src/components/MessageList.test.tsx`
Expected: PASS. (The empty-state test from Task 4 must still pass — it seeds messages `[]` and, because the settle timeout resolves synchronously under `vi` fake timers only when advanced, verify the test does not spuriously hit the skeleton path. If it does, seed a non-empty message array in the empty-state test's setup and instead assert the settled empty state after `act(() => vi.advanceTimersByTime(4000))`, or keep Task 4's test on the "settled" branch by not enabling fake timers — the timeout runs in a real 4s window that the synchronous render never reaches, so the settled `EmptyState` renders first. Confirm by running the suite.)

- [ ] **Step 7: Commit**

```bash
git add packages/client/src/components/HistorySkeleton.tsx packages/client/src/components/HistorySkeleton.test.tsx packages/client/src/components/MessageList.tsx packages/client/src/styles/app.css
git commit -m "feat(client): history-loading skeleton (reduced-motion aware) in MessageList"
```

---

### Task 7: Connection-error / reconnecting banner (error state + recovery)

**Files:**
- Create: `packages/client/src/components/ConnectionBanner.tsx`
- Create: `packages/client/src/components/ConnectionBanner.test.tsx`
- Modify: `packages/client/src/components/AppShell.tsx` (mount `ConnectionBanner`; remove the inline `ErrorBanner` in favor of it)

**Interfaces:**
- Produces: `ConnectionBanner()`.

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/ConnectionBanner.test.tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useChat } from '../store/chat-store.js'
import { ConnectionBanner } from './ConnectionBanner.js'

beforeEach(() => {
  useChat.setState(useChat.getInitialState?.() ?? {}, true)
})

describe('ConnectionBanner', () => {
  it('renders nothing when the connection is open and there is no error', () => {
    useChat.setState({ connection: 'open', lastError: null })
    const { container } = render(<ConnectionBanner />)
    expect(container.firstChild).toBeNull()
  })

  it('shows a reconnecting alert with icon+text when the connection is closed', () => {
    useChat.setState({ connection: 'closed', lastError: null })
    render(<ConnectionBanner />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(/reconnect/i)
    // icon is decorative; the status is also conveyed by text (not color alone)
    expect(alert.querySelector('[aria-hidden="true"]')).toBeInTheDocument()
  })

  it('shows the network error message and is dismissible', () => {
    useChat.setState({ connection: 'open', lastError: { networkId: 1, message: 'Nick in use' } })
    render(<ConnectionBanner />)
    expect(screen.getByRole('alert')).toHaveTextContent(/nick in use/i)
    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/ConnectionBanner.test.tsx`
Expected: FAIL — cannot resolve `./ConnectionBanner.js`.

- [ ] **Step 3: Implement `ConnectionBanner` (icon+text, dismissible, token-styled)**

Extract and upgrade the inline `ErrorBanner` from `AppShell.tsx`: cover both `connection === 'closed'` (reconnecting) and `lastError` (network error), always pairing an `aria-hidden` icon with text so status is never color-only.

```tsx
// packages/client/src/components/ConnectionBanner.tsx
import { useState } from 'react'
import { useChat } from '../store/chat-store.js'

export function ConnectionBanner() {
  const connection = useChat((s) => s.connection)
  const lastError = useChat((s) => s.lastError)
  const [dismissed, setDismissed] = useState<typeof lastError>(null)

  const showError = lastError && lastError !== dismissed
  const showReconnecting = connection === 'closed' && !showError
  if (!showError && !showReconnecting) return null

  const kind = showError ? 'error' : 'warn'
  const icon = showError ? '⚠' : '⟳'
  const text = showError ? `Network error: ${lastError!.message}` : 'Connection lost — reconnecting…'

  return (
    <div role="alert" className={`conn-banner ${kind}`}>
      <span aria-hidden="true" className="conn-banner-icon">{icon}</span>
      <span className="conn-banner-text">{text}</span>
      {showError && (
        <button
          type="button"
          className="conn-banner-dismiss"
          aria-label="Dismiss error"
          onClick={() => setDismissed(lastError)}
        >
          ✕
        </button>
      )}
    </div>
  )
}
```

Add token-styled CSS to `styles/app.css` (no hardcoded colors; 24px min target on the dismiss button):
```css
.conn-banner {
  position: fixed; top: 8px; left: 50%; transform: translateX(-50%); z-index: 1000;
  display: flex; align-items: center; gap: 10px; max-width: min(600px, 90vw);
  padding: 8px 14px; border-radius: var(--radius);
  background: var(--bg-3); font-family: var(--mono); font-size: 12px;
  box-shadow: 0 4px 20px -4px var(--shadow-overlay, rgba(0,0,0,0.5));
}
.conn-banner.error { border: 1px solid var(--red); color: var(--red); }
.conn-banner.warn { border: 1px solid var(--amber); color: var(--amber); }
.conn-banner-text { flex: 1; }
.conn-banner-dismiss {
  min-width: 24px; min-height: 24px; background: none; border: none;
  color: var(--ink-2); cursor: pointer; font-family: var(--mono); font-size: 13px; line-height: 1;
}
.conn-banner-icon { font-size: 13px; }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/ConnectionBanner.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Swap the inline `ErrorBanner` for `ConnectionBanner` in `AppShell`**

In `AppShell.tsx`, delete the local `ErrorBanner` function and its `<ErrorBanner />` usage; import and mount `<ConnectionBanner />` in its place.

- [ ] **Step 6: Typecheck + full client suite**

Run: `pnpm --filter @bool/client typecheck && pnpm --filter @bool/client test`
Expected: PASS (all green; no orphaned `ErrorBanner` reference).

- [ ] **Step 7: Commit**

```bash
git add packages/client/src/components/ConnectionBanner.tsx packages/client/src/components/ConnectionBanner.test.tsx packages/client/src/components/AppShell.tsx packages/client/src/styles/app.css
git commit -m "feat(client): connection-error + reconnecting banner (icon+text, dismissible)"
```

---

### Task 8: Responsive shell — rail/member collapse, mobile sidebar drawer, 44px touch targets

**Files:**
- Modify: `packages/client/src/components/MainPane.tsx` (drawer + member toggle buttons in the topbar)
- Modify: `packages/client/src/components/AppShell.tsx` (drawer + member-visible state)
- Modify: `packages/client/src/components/MemberList.tsx` (`EmptyState` for no members; collapsible)
- Modify: `packages/client/src/components/Sidebar.tsx` (drawer semantics when closed)
- Modify: `packages/client/src/styles/base.css` + `packages/client/src/styles/app.css` (breakpoints, drawer, touch targets)
- Create: `packages/client/src/components/Responsive.test.tsx`

**Interfaces:**
- Consumes: `EmptyState` from `./primitives/EmptyState.js`.
- Produces CSS state classes: `.drawer-open`, `.members-collapsed`.

- [ ] **Step 1: Write the failing tests**

```tsx
// packages/client/src/components/Responsive.test.tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useChat, targetKey } from '../store/chat-store.js'
import { AppShell } from './AppShell.js'
import { MemberList } from './MemberList.js'

beforeEach(() => {
  useChat.setState(useChat.getInitialState?.() ?? {}, true)
})

function seedChannel() {
  const key = targetKey(1, '#bool')
  useChat.setState({
    networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true } },
    targets: { [key]: { networkId: 1, target: '#bool', kind: 'channel', unread: 0, names: [] } },
    messages: { [key]: [] },
    selected: key,
    connection: 'open',
  })
}

describe('Responsive shell', () => {
  it('exposes a mobile "channels" drawer toggle that opens the sidebar drawer', () => {
    seedChannel()
    const { container } = render(<AppShell />)
    const toggle = screen.getByRole('button', { name: /channels/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(container.querySelector('.app.drawer-open')).toBeInTheDocument()
  })

  it('member list shows an EmptyState when the channel has no members', () => {
    seedChannel()
    render(<MemberList />)
    expect(screen.getByRole('heading', { name: /no one here yet/i })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @bool/client test -- src/components/Responsive.test.tsx`
Expected: FAIL — no "channels" drawer toggle; `MemberList` renders bare "No members" text (no heading role).

- [ ] **Step 3: Add the drawer state + toggle**

In `AppShell.tsx`, add `const [drawerOpen, setDrawerOpen] = useState(false)`; apply the class on the frame: `<div className={`app${drawerOpen ? ' drawer-open' : ''}`}>`; pass `drawerOpen` / `onToggleDrawer` down to `MainPane` (topbar toggle) and `Sidebar` (for `aria-hidden`/`inert` when closed at narrow widths). Close the drawer whenever `selected` changes (picking a channel dismisses it on mobile).

In `MainPane.tsx`, add a leading topbar button (before the `.ch` title) that is only visible at narrow widths via CSS:
```tsx
<button
  type="button"
  className="tb-btn drawer-toggle"
  aria-label="Channels"
  aria-expanded={drawerOpen}
  onClick={onToggleDrawer}
>
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M4 6h16M4 12h16M4 18h16" />
  </svg>
</button>
```

- [ ] **Step 4: `MemberList` empty state + collapsible**

Replace the bare `selected == null ? null : 'No members'` block with `EmptyState` when a channel is selected but has zero names:
```tsx
import { EmptyState } from './primitives/EmptyState.js'
// ...
{names.length === 0 ? (
  selected == null ? null : (
    <EmptyState title="No one here yet" description="Members appear as they join this channel." />
  )
) : ( /* existing MemberGroup rendering */ )}
```

- [ ] **Step 5: Responsive CSS (breakpoints + drawer + touch targets)**

In `styles/base.css`, extend the `.app` grid rules. Keep the existing desktop grid (`56px 232px 1fr 200px`) and the existing `<1180px` rule (drop the member column). Add a narrow tier where the sidebar becomes an off-canvas drawer:
```css
/* Tablet: member list already hidden at <1180px (styles/app.css). */

/* Narrow / mobile: sidebar + rail collapse into a drawer overlay. */
@media (max-width: 760px) {
  .app { grid-template-columns: 1fr; }
  .app > .rail,
  .app > .side {
    position: fixed; top: 0; bottom: 0; left: 0; z-index: 900;
    transform: translateX(-100%);
    transition: transform 0.2s cubic-bezier(.4,.9,.3,1.2);
  }
  .app > .rail { width: 56px; }
  .app > .side { left: 56px; width: 232px; }
  .app.drawer-open > .rail,
  .app.drawer-open > .side { transform: none; box-shadow: 0 0 40px -4px var(--shadow-overlay, rgba(0,0,0,.6)); }
  .app.drawer-open::after {
    content: ""; position: fixed; inset: 0; z-index: 850; background: rgba(0,0,0,.45);
  }
  .drawer-toggle { display: inline-flex; }
}
/* Drawer toggle hidden on wide screens (sidebar always present). */
.drawer-toggle { display: none; }

/* Touch: bump interactive targets to 44px on coarse pointers. */
@media (pointer: coarse) {
  .net-btn { width: 44px; height: 44px; }
  .chan { min-height: 44px; }
  .tb-btn, .drawer-toggle, .conn-banner-dismiss, .grp-add { min-width: 44px; min-height: 44px; }
  .mem { min-height: 44px; }
}
```

> `Sidebar.tsx` renders `.rail` and `.side` as siblings via `display: contents` — the `.app > .rail` / `.app > .side` selectors above target them directly since `display: contents` promotes children to grid items. Verify with the Ralph loop; if the direct-child selectors miss, switch to `.app .rail` / `.app .side`.

- [ ] **Step 6: Reduced-motion**

The global `@media (prefers-reduced-motion: reduce)` block (`styles/app.css:1582`) already neutralizes `transition-duration` for `*`, so the drawer slide is instant under reduced motion automatically. No extra rule needed — note this in the commit.

- [ ] **Step 7: Run tests to verify they pass**

Run: `pnpm --filter @bool/client test -- src/components/Responsive.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 8: Typecheck + full client suite**

Run: `pnpm --filter @bool/client typecheck && pnpm --filter @bool/client test`
Expected: PASS (all green — existing Sidebar/MemberList/MainPane tests unaffected).

- [ ] **Step 9: Commit**

```bash
git add packages/client/src/components/MainPane.tsx packages/client/src/components/AppShell.tsx packages/client/src/components/MemberList.tsx packages/client/src/components/Sidebar.tsx packages/client/src/components/Responsive.test.tsx packages/client/src/styles/base.css packages/client/src/styles/app.css
git commit -m "feat(client): responsive shell — mobile sidebar drawer, rail/member collapse, 44px touch targets"
```

---

### Task 9: Ralph loop gate (visual parity + a11y + interaction)

> See `2026-07-12-bool-ux-overhaul-INDEX.md` → **The Ralph Loop**. This is the strict closing gate: **exit only when visual ≈ mock AND a11y ✓ AND interaction ✓.** Use the `chrome-devtools` and `a11y-debugging` skills. Seed via `window.__bool.seedDemo()` (WS-0). Do not author new HTML mocks — diff against the PNG shots recorded in Task 1.

**Files:** evidence screenshots only → `design/shots/impl-ws7-{desktop-compact,desktop-comfortable,mobile}.png`.

- [ ] **Step 1: Start the dev server and open the app**

Run (background): `pnpm --filter @bool/client dev` (Vite, port 5173).
Then `new_page` → `navigate_page` → `http://localhost:5173`.

- [ ] **Step 2: Seed deterministic state**

`mcp__…__evaluate_script`:
```js
const { useAppearance } = window.__bool
useAppearance.getState().setTheme('a')       // Direction A
useAppearance.getState().setDensity('compact')
window.__bool.seedDemo()                       // WS-0 fixture: networks + channels/DM + messages, one selected
```

- [ ] **Step 3: Visual parity — desktop, compact**

`resize_page` 1440×900 → `take_screenshot`. Compare against `design/shots/app-a-dark-compact.png`. **Reconcile:** left timestamp gutter present on every row; consecutive same-author messages grouped (full nick header on first row only; continuation rows share the gutter, timestamp revealed on hover); three-pane layout (rail · sidebar · messages · member list) matches; spacing reads "compact". Save → `design/shots/impl-ws7-desktop-compact.png`.

- [ ] **Step 4: Visual parity — desktop, comfortable**

`evaluate_script`: `window.__bool.useAppearance.getState().setDensity('comfortable')`. `take_screenshot`. Compare against `design/shots/app-a-dark-comfortable.png`. **Assert the difference is spacing only** — row padding, group gap, and line-height grow (density tokens), layout unchanged. Save → `design/shots/impl-ws7-desktop-comfortable.png`. Optionally cross-check rich rows (reactions/replies/media) against `design/shots/app-rich-features.png` and `design/shots/app-media.png`.

- [ ] **Step 5: Visual parity — narrow / mobile drawer**

`resize_page` 390×844 → `take_screenshot`. **Assert:** member list is gone; the messages pane is full-width; the "Channels" drawer toggle is visible in the topbar. Click it (`click` the button labeled "Channels") → screenshot → **assert the sidebar drawer slides in over a scrim** and channel rows are reachable; picking a channel dismisses the drawer. Save → `design/shots/impl-ws7-mobile.png`.

- [ ] **Step 6: Empty / loading / error states present**

- Empty (no selection): `evaluate_script` `window.__bool.useChat.setState({ selected: null })` → screenshot → assert the "Pick a channel to start chatting" `EmptyState` renders.
- Empty (channel, no messages): select a channel whose `messages` array is empty → assert "No messages yet".
- Loading: not required to reproduce live if the skeleton path is timeout-gated; confirm the `HistorySkeleton` renders by temporarily setting a selected channel with zero messages immediately after seed (the skeleton shows before settle) — screenshot the shimmer.
- Error: `evaluate_script` `window.__bool.useChat.setState({ lastError: { networkId: 1, message: 'Nick in use' } })` → assert the `ConnectionBanner` alert appears with icon+text and a dismiss button; `setState({ connection: 'closed' })` → assert the "reconnecting" warn banner.

- [ ] **Step 7: `role=log` announces new messages**

After the initial render (with a channel selected), push a message onto the store via `evaluate_script`:
```js
const { useChat } = window.__bool
const key = useChat.getState().selected
const prev = useChat.getState().messages[key] ?? []
useChat.setState({
  messages: {
    ...useChat.getState().messages,
    [key]: [...prev, { id: 'live-1', kind: 'privmsg', target: key.split(':')[1], sender: 'ada', body: 'live announcement test', ts: Date.now() }],
  },
})
```
`take_snapshot` and assert the new row is inside the `role="log"` region (its `aria-live="polite"` means AT announces the addition). Confirm the log region has an accessible name ("Messages").

- [ ] **Step 8: A11y audit (`a11y-debugging` skill)**

Run keyboard-only traversal (Tab reaches rail buttons, channel rows, composer, topbar toggles; visible focus never obscured); confirm ARIA roles/names (`role="log"` on messages, `role="alert"` on the banner, `EmptyState` headings, drawer toggle `aria-expanded`); check 4.5:1 contrast on message text/nicks/gutter across theme A dark **and** light; verify 24px/44px targets (rail buttons, channel rows, dismiss, drawer toggle under `pointer: coarse`); toggle `prefers-reduced-motion` (`emulate` reduced motion) → confirm the drawer slide and skeleton shimmer are static. Optionally `lighthouse_audit` (a11y category) and record the score.

- [ ] **Step 9: Interaction end-to-end**

Drive the real flow: click a network in the rail → sidebar updates; click a channel → messages load and the member list populates; type in the composer and send → the new row appears in the `role="log"`; on mobile, open the drawer, pick a channel, confirm it dismisses. Assert each via `take_snapshot` or `evaluate_script` reading `useChat.getState()`.

- [ ] **Step 10: Reconcile any deltas, then commit evidence**

Any visual/a11y/interaction failure → fix in code (respecting tokens + `.js` imports + tests) → re-run the full client suite (`pnpm --filter @bool/client test`) → repeat from Step 1. Exit only when all three pass. Then:
```bash
git add design/shots/impl-ws7-desktop-compact.png design/shots/impl-ws7-desktop-comfortable.png design/shots/impl-ws7-mobile.png
git commit -m "test(client): WS-7 Ralph loop evidence — desktop compact+comfortable parity, mobile drawer, empty/loading/error, role=log announce, a11y"
```

---

## Self-Review

- **Spec coverage:** Delivers spec §4 WS-7 and the §2 "Shell polish" gap in full — Direction-A mock parity (grouping via first-row-header/continuation-row rules, left timestamp gutter, density-token-driven spacing), `role="log"` message list (WS-0 `LiveLog`, §6 + §1.7 verified claim), responsive collapsible rail + member list + mobile sidebar drawer + 44px touch targets, and first-class empty (no selection / no messages) / loading (history skeleton) / error (connection banner) states via WS-0 `EmptyState`. ✓
- **Grounded in reality:** Grouping and the timestamp gutter already exist in `MessageList.renderRow` + `MessageRow` (`.msg`/`.cont`), so Task 3 **locks** parity with tests rather than rebuilding; the responsive grid extends the existing `.app` grid (`base.css`) and the existing `<1180px` member-hide rule (`app.css`); reduced-motion reuses the existing `@media (prefers-reduced-motion: reduce)` block (`app.css:1582`). ✓
- **WS-0 consumption by name:** `LiveLog` (Task 2), `EmptyState` (Tasks 4, 5, 8), `seedDemo` (Task 9) — imported from `./primitives/*.js` / `../dev-seed.js`, not re-implemented. ✓
- **Required tests present, no placeholders:** role=log (Task 2), grouping continuation-omits-header (Task 3), "no messages yet" empty state (Task 4) — plus MainPane empty, skeleton, connection banner, responsive drawer, member empty. Each is real Vitest + `@testing-library/react` in the repo's `beforeEach(() => useChat.setState(getInitialState, true))` style, with exact commands and expected FAIL→PASS transitions. ✓
- **Conventions:** `.js` relative imports throughout; spacing from density tokens (`--row-py`, `--group-gap`, `--msg-fs`, `--msg-lh`, `--meta-fs`, `--side-row-h`), color/geometry from `tokens.css`, no hardcoded colors; a11y baseline (icon+text status, 24/44px targets, reduced-motion); store fields (`connection`, `lastError`, `NetworkState`/`TargetState`) verified against `store/types.ts`. ✓
- **First task** records the exact mock filenames via `ls design/shots/` (no HTML authored). **Final task** is the Ralph loop gate referencing INDEX, seeding via `window.__bool.seedDemo()`, pushing a live message via `evaluate_script` to prove `role=log` announcement, checking compact+comfortable parity against the `app-a-dark-*` shots, mobile drawer, empty/loading/error, and reduced motion — saving evidence to `design/shots/impl-ws7-*.png`. ✓
