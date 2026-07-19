# WS-4 Network Directory / Join-a-Server — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make joining a network obvious and self-completing. A curated, searchable **network directory** is the front door (Libera.Chat, OFTC, EFNet, Undernet, Rizon, QuakeNet, DALnet, Snoonet). Selecting a network captures a nick and **auto-connects** — no separate "Connect" click. The existing raw host/port/TLS/SASL form is relocated behind an **"Advanced / custom server"** path, no longer the entrance. The directory becomes the primary "add network" entry point from the rail "+" and from onboarding.

**Architecture:** Add a deterministic catalog module `packages/client/src/network-catalog.ts` (pure data, no `Date`/random). Add a `NetworkDirectory.tsx` component that renders the searchable catalog list, consumes the WS-0 `EmptyState` and `Field` primitives, and — on selection — captures a nick, calls `useChat.getState().addNetwork(...)` with the catalog's host/port/tls, then **auto-connects** the resulting network. Because `addNetwork` sends a WS `net:add` message and does **not** return the new network id (the server later emits `net:list`/`net:state`, reduced into `state.networks`), auto-connect is implemented as a one-shot store subscription that fires `connectNetwork(id)` when a network matching the just-added host appears. `NetworkSettings.tsx` is refactored to be the "Advanced" leaf, reachable from the directory rather than opened directly. `AppShell.tsx` swaps the dialog contents from `NetworkSettings` to `NetworkDirectory`; the rail "+" in `Sidebar.tsx` keeps its existing `onOpenNetworkSettings` callback wiring (renamed intent, same prop) so the directory is what opens.

**Tech Stack:** React 19 + TypeScript, Zustand store (`chat-store.ts`), Vitest + React Testing Library + jsdom, chrome-devtools MCP (Ralph loop).

## Global Constraints

See `2026-07-12-bool-ux-overhaul-INDEX.md` → Global Constraints. Key for this workstream: `.js` import extensions on all relative imports; **no hardcoded colors** — use tokens from `styles/tokens.css` (`--bg-*`, `--ink-*`, `--green`, `--line`, `--line-2`, `--radius`, `--radius-sm`, `--mono`, `--sans`, `--on-accent`, `--red`); a11y baseline (keyboard-operable, focus trap/restore via the surrounding `Dialog`, `aria-describedby` errors, 24px min targets, 4.5:1 contrast, honor `prefers-reduced-motion`); tests via `pnpm --filter @bool/client test`; typecheck via `pnpm --filter @bool/client typecheck`; TDD (failing test → minimal impl → green → commit); all work on branch `feat/ux-overhaul`.

**Files created by this workstream:**
- `design/network-directory.html` — static Direction-A mock (Ralph parity target). Inline CSS, dark default + light toggle; shows the searchable directory, nick capture, and the advanced link.
- `packages/client/src/network-catalog.ts` — curated `NETWORK_CATALOG` array (deterministic).
- `packages/client/src/network-catalog.test.ts` — catalog invariants.
- `packages/client/src/components/NetworkDirectory.tsx` — searchable directory + nick capture + auto-connect + advanced path.
- `packages/client/src/components/NetworkDirectory.test.tsx` — behaviour + auto-connect test.

**Files modified by this workstream:**
- `packages/client/src/components/AppShell.tsx` — the "Network Settings" dialog now renders `NetworkDirectory` (title "Add a network"); `NetworkSettings` import dropped from AppShell (it is imported by `NetworkDirectory` instead).
- `packages/client/src/components/NetworkSettings.tsx` — add an optional `onBack` prop so it can render a "← Back to directory" affordance when used as the advanced leaf (no behavioural change to the form itself).

**Interfaces produced (consumed by WS-5 and onboarding/WS-2):**
- `NETWORK_CATALOG: CatalogNetwork[]` and `interface CatalogNetwork { id: string; name: string; description: string; host: string; port: number; tls: true; tag: string }` from `network-catalog.ts`.
- `NetworkDirectory(props: { onClose: () => void })` from `NetworkDirectory.tsx` — the primary add-network surface; drop-in child of `Dialog` (mirrors `NetworkSettingsProps`). WS-2 onboarding and any future "add network" caller render `<Dialog title="Add a network"><NetworkDirectory onClose={…} /></Dialog>`.

**Interfaces consumed (from WS-0 and the existing store — exact signatures verified against source):**
- WS-0 `EmptyState` from `./primitives/EmptyState.js` — `EmptyState({ title, description?, icon?, action?: { label, onClick } })`. Used for the "No networks yet" case.
- WS-0 `Field` from `./primitives/Field.js` — `Field({ label, value, onChange, type?, validate?, required?, autoComplete?, placeholder?, passwordToggle?, id? })`. Used for the nick input.
- `useChat` from `../store/chat-store.js`. Verified action signatures (from `store/types.ts` + `store/chat-store.ts`):
  - `addNetwork(input: { name: string; host: string; port: number; tls: boolean; nick: string; username?: string; realname?: string; saslAccount?: string; saslPassword?: string }): void` — **returns `void`; sends `net:add`; the new network id is not known synchronously.**
  - `connectNetwork(id: number): void` — sends `net:connect`.
  - Store shape: `networks: Record<number, NetworkState>` where `NetworkState = { id, name, host, nick, connected }`.
- `NetworkSettings` from `./NetworkSettings.js` — `NetworkSettings({ onClose, onBack? })` (advanced leaf).
- `Dialog` (surrounding, from `AppShell`) provides focus trap + restore + Esc, so `NetworkDirectory` does not re-implement them.

**Critical design note — auto-connect without a returned id.** `addNetwork` does not return the created network. After calling it, we subscribe once to `useChat` and, when a network whose `host` equals the catalog `host` appears in `state.networks` (and we have not yet connected it), call `connectNetwork(net.id)` and unsubscribe. If such a network already exists at selection time (re-adding a known host), connect it immediately. This is the honest, source-accurate way to satisfy "the user should not have to click a separate connect." All tasks below encode this exact mechanism and it is covered by a dedicated test asserting `connectNetwork` is called after `addNetwork`.

---

### Task 1: Author the static Direction-A mock (Ralph parity target)

**Files:**
- Create: `design/network-directory.html`

**Interfaces:** none (static mock). This is the parity target the final Ralph loop diffs against.

- [ ] **Step 1: Create the mock**

Author a single self-contained HTML file matching the existing `design/overlay-command-palette.html` language: `data-theme="dark"` default with a **light toggle** button, JetBrains Mono + IBM Plex Sans, the same token variables inlined under `:root` (and a `[data-theme="light"]` override block), a blurred Direction-A backdrop, and a centered card. The card shows three states side-by-side is unnecessary — show the primary directory state with the advanced link, and include the nick-capture sub-state as a second stacked panel below (labelled) so the loop can diff both.

```html
<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>bool — Network Directory</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{
  --bg-0:#0a0c0d;--bg-1:#0e1113;--bg-2:#101416;--bg-3:#151a1d;--bg-4:#1b2226;
  --line:#20282c;--line-2:#2a343a;--ink-0:#e6efe9;--ink-1:#9fb1ab;--ink-2:#63756f;--ink-3:#455049;
  --green:#39e08b;--green-dim:#1f7a4c;--amber:#ffb454;--cyan:#4fd6e0;--blue:#7aa2f7;--violet:#b48ead;--red:#ff6b6b;
  --on-accent:#06110b;--scrim:rgba(4,6,7,.68);
  --radius:12px;--radius-sm:8px;
  --mono:'JetBrains Mono',ui-monospace,monospace;--sans:'IBM Plex Sans',system-ui,sans-serif;
}
[data-theme="light"]{
  --bg-0:#f4f6f5;--bg-1:#ffffff;--bg-2:#ffffff;--bg-3:#eef1f0;--bg-4:#e4e9e7;
  --line:#dde3e1;--line-2:#c9d2cf;--ink-0:#0f1a16;--ink-1:#33433d;--ink-2:#5c6b64;--ink-3:#8a978f;
  --green:#12915a;--green-dim:#9fe0c0;--on-accent:#ffffff;--scrim:rgba(20,30,26,.35);
}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:var(--sans);background:var(--bg-0);color:var(--ink-0);min-height:100vh;-webkit-font-smoothing:antialiased;padding:40px 16px}
.toggle{position:fixed;top:14px;right:14px;font-family:var(--mono);font-size:11px;color:var(--ink-1);background:var(--bg-3);border:1px solid var(--line-2);border-radius:6px;padding:6px 10px;cursor:pointer;z-index:10}
.stack{display:flex;flex-direction:column;gap:28px;align-items:center}
.panel-label{font-family:var(--mono);font-size:10px;letter-spacing:1.4px;text-transform:uppercase;color:var(--ink-3);width:min(560px,92vw)}

.card{width:min(560px,92vw);background:var(--bg-2);border:1px solid var(--line-2);border-radius:var(--radius);
  box-shadow:0 40px 120px -20px rgba(0,0,0,.6);overflow:hidden}
.card-head{display:flex;align-items:center;justify-content:space-between;padding:14px 18px 12px;border-bottom:1px solid var(--line)}
.card-title{font-family:var(--mono);font-size:13px;font-weight:600;letter-spacing:.02em}
.card-x{background:none;border:none;color:var(--ink-2);font-family:var(--mono);font-size:16px;cursor:pointer}
.card-body{padding:16px 18px}

.search{display:flex;align-items:center;gap:10px;background:var(--bg-3);border:1px solid var(--line-2);border-radius:var(--radius-sm);padding:9px 12px;margin-bottom:14px}
.search .pmt{font-family:var(--mono);color:var(--green);font-weight:700}
.search input{flex:1;background:none;border:none;outline:none;color:var(--ink-0);font-family:var(--sans);font-size:14px}
.search input::placeholder{color:var(--ink-3)}

.net{display:flex;align-items:center;gap:12px;padding:11px 12px;border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--bg-3);margin-bottom:8px;cursor:pointer;text-align:left;width:100%;font:inherit;color:inherit}
.net:hover,.net:focus-visible{border-color:var(--green-dim);outline:none;box-shadow:0 0 0 1px var(--green-dim)}
.net .mark{width:34px;height:34px;border-radius:8px;display:grid;place-items:center;flex:none;font-family:var(--mono);font-weight:700;font-size:12px;background:var(--bg-4);color:var(--green);border:1px solid var(--line)}
.net .main{min-width:0;flex:1}
.net .name{font-size:14px;font-weight:600}
.net .desc{font-family:var(--sans);font-size:12px;color:var(--ink-2);margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.net .tag{font-family:var(--mono);font-size:10px;color:var(--ink-2);background:var(--bg-4);border:1px solid var(--line);border-radius:4px;padding:2px 7px;flex:none}

.advanced{margin-top:6px;text-align:center}
.advanced button{background:none;border:none;color:var(--ink-1);font-family:var(--mono);font-size:12px;cursor:pointer;text-decoration:underline;text-underline-offset:3px}

/* Empty state */
.empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:40px 24px;text-align:center}
.empty h2{font-family:var(--sans);font-size:15px}
.empty p{font-family:var(--sans);font-size:13px;color:var(--ink-2);max-width:320px}
.empty .cta{margin-top:8px;font-family:var(--mono);font-size:13px;font-weight:600;padding:8px 16px;border-radius:var(--radius-sm);border:1px solid var(--green);background:var(--green);color:var(--on-accent);cursor:pointer}

/* Nick capture sub-state */
.nickcap label{display:block;font-family:var(--mono);font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-1);margin-bottom:4px}
.nickcap input{width:100%;font-family:var(--mono);font-size:13px;color:var(--ink-0);background:var(--bg-3);border:1px solid var(--line-2);border-radius:var(--radius-sm);padding:8px 9px;outline:none}
.nickcap .chosen{font-family:var(--mono);font-size:12px;color:var(--ink-2);margin-bottom:12px}
.nickcap .chosen b{color:var(--green)}
.nickcap .row{display:flex;gap:8px;margin-top:14px}
.btn{font-family:var(--mono);font-size:13px;font-weight:600;padding:8px 16px;border-radius:var(--radius-sm);cursor:pointer}
.btn-go{border:1px solid var(--green);background:var(--green);color:var(--on-accent)}
.btn-back{border:1px solid var(--line-2);background:none;color:var(--ink-1)}
</style>
</head>
<body>
<button class="toggle" onclick="document.documentElement.dataset.theme = document.documentElement.dataset.theme==='light'?'dark':'light'">theme</button>
<div class="stack">

  <div class="panel-label">Directory — searchable list, advanced link</div>
  <div class="card">
    <div class="card-head"><span class="card-title">Add a network</span><button class="card-x" aria-label="Close">✕</button></div>
    <div class="card-body">
      <div class="search"><span class="pmt">/</span><input placeholder="Search networks — name or description" value=""></div>
      <button class="net"><span class="mark">LC</span><div class="main"><div class="name">Libera.Chat</div><div class="desc">Home of free/open-source software projects</div></div><span class="tag">FOSS</span></button>
      <button class="net"><span class="mark">OF</span><div class="main"><div class="name">OFTC</div><div class="desc">Open and Free Technology Community</div></div><span class="tag">FOSS</span></button>
      <button class="net"><span class="mark">RZ</span><div class="main"><div class="name">Rizon</div><div class="desc">General chat, anime and gaming communities</div></div><span class="tag">Community</span></button>
      <button class="net"><span class="mark">SN</span><div class="main"><div class="name">Snoonet</div><div class="desc">Reddit-affiliated general network</div></div><span class="tag">Community</span></button>
      <div class="advanced"><button>Advanced / custom server →</button></div>
    </div>
  </div>

  <div class="panel-label">Nick capture — after selecting a network</div>
  <div class="card">
    <div class="card-head"><span class="card-title">Join Libera.Chat</span><button class="card-x" aria-label="Close">✕</button></div>
    <div class="card-body nickcap">
      <div class="chosen">Connecting to <b>irc.libera.chat:6697</b> over TLS</div>
      <label for="m-nick">Choose a nick</label>
      <input id="m-nick" placeholder="yournick" value="">
      <div class="row">
        <button class="btn btn-go">Connect</button>
        <button class="btn btn-back">← Back</button>
      </div>
    </div>
  </div>

  <div class="panel-label">Empty state — no networks configured yet</div>
  <div class="card">
    <div class="card-head"><span class="card-title">Add a network</span><button class="card-x" aria-label="Close">✕</button></div>
    <div class="card-body">
      <div class="empty">
        <h2>No networks yet</h2>
        <p>Pick a network from the directory and choose a nick — bool connects you automatically.</p>
        <button class="cta">Browse the directory</button>
      </div>
    </div>
  </div>

</div>
</body>
</html>
```

- [ ] **Step 2: Sanity-check it opens**

Run: `test -f design/network-directory.html && grep -c 'data-theme' design/network-directory.html`
Expected: prints a number `>= 2` (dark default + light override + toggle), confirming the file exists with both themes.

- [ ] **Step 3: Commit**

```bash
git add design/network-directory.html
git commit -m "design(ws4): Direction-A network directory mock (dark+light, search/nick/advanced/empty)"
```

---

### Task 2: Curated network catalog module

**Files:**
- Create: `packages/client/src/network-catalog.ts`
- Test: `packages/client/src/network-catalog.test.ts`

**Interfaces:**
- Produces: `NETWORK_CATALOG`, `CatalogNetwork` (see header). Deterministic — no `Date`, no `Math.random`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/client/src/network-catalog.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/network-catalog.test.ts`
Expected: FAIL — cannot resolve `./network-catalog.js`.

- [ ] **Step 3: Write minimal implementation**

Hosts and TLS ports below are the standard public endpoints for each network (all TLS `6697`, which is the well-known convention). Marks are two-letter abbreviations matching `netAbbr` behaviour in `Sidebar.tsx`.

```ts
// packages/client/src/network-catalog.ts

/** A curated, well-known IRC network the directory can one-click connect to. */
export interface CatalogNetwork {
  /** Stable slug used as a React key and for lookups. */
  id: string
  /** Display name (also passed as the network `name` to addNetwork). */
  name: string
  /** One-line description shown under the name. */
  description: string
  /** TLS hostname. */
  host: string
  /** TLS port (6697 by convention). */
  port: number
  /** Always TLS for curated entries. */
  tls: true
  /** Short tag/mark shown as a pill. */
  tag: string
}

/**
 * Curated directory of well-known IRC networks. Deterministic pure data —
 * no Date/random, safe to snapshot. All entries use TLS on 6697.
 */
export const NETWORK_CATALOG: readonly CatalogNetwork[] = [
  {
    id: 'libera',
    name: 'Libera.Chat',
    description: 'Home of free/open-source software projects',
    host: 'irc.libera.chat',
    port: 6697,
    tls: true,
    tag: 'FOSS',
  },
  {
    id: 'oftc',
    name: 'OFTC',
    description: 'Open and Free Technology Community',
    host: 'irc.oftc.net',
    port: 6697,
    tls: true,
    tag: 'FOSS',
  },
  {
    id: 'efnet',
    name: 'EFNet',
    description: 'One of the oldest original IRC networks',
    host: 'irc.efnet.org',
    port: 6697,
    tls: true,
    tag: 'Classic',
  },
  {
    id: 'undernet',
    name: 'Undernet',
    description: 'Large long-running general-purpose network',
    host: 'irc.undernet.org',
    port: 6697,
    tls: true,
    tag: 'General',
  },
  {
    id: 'rizon',
    name: 'Rizon',
    description: 'General chat, anime and gaming communities',
    host: 'irc.rizon.net',
    port: 6697,
    tls: true,
    tag: 'Community',
  },
  {
    id: 'quakenet',
    name: 'QuakeNet',
    description: 'Gaming-focused network from the Quake community',
    host: 'irc.quakenet.org',
    port: 6697,
    tls: true,
    tag: 'Gaming',
  },
  {
    id: 'dalnet',
    name: 'DALnet',
    description: 'Established network known for its services',
    host: 'irc.dal.net',
    port: 6697,
    tls: true,
    tag: 'General',
  },
  {
    id: 'snoonet',
    name: 'Snoonet',
    description: 'Reddit-affiliated general-purpose network',
    host: 'irc.snoonet.org',
    port: 6697,
    tls: true,
    tag: 'Community',
  },
] as const
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/network-catalog.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/network-catalog.ts packages/client/src/network-catalog.test.ts
git commit -m "feat(ws4): curated deterministic IRC network catalog (8 well-known networks)"
```

---

### Task 3: Refactor `NetworkSettings` into the advanced leaf (add `onBack`)

**Files:**
- Modify: `packages/client/src/components/NetworkSettings.tsx`

**Interfaces:**
- Produces: `NetworkSettings({ onClose, onBack? })`. When `onBack` is provided, a "← Back to directory" button renders above the form. No change to `addNetwork`/`connectNetwork`/`removeNetwork` behaviour, so the existing `NetworkSettings.test.tsx` stays green.

- [ ] **Step 1: Add a failing test for the back affordance**

Append to `packages/client/src/components/NetworkSettings.test.tsx`:

```tsx
  it('renders a Back button that calls onBack when provided', () => {
    const onBack = vi.fn()
    render(<NetworkSettings onClose={() => {}} onBack={onBack} />)
    fireEvent.click(screen.getByRole('button', { name: /back to directory/i }))
    expect(onBack).toHaveBeenCalledOnce()
  })

  it('renders no Back button when onBack is absent', () => {
    render(<NetworkSettings onClose={() => {}} />)
    expect(screen.queryByRole('button', { name: /back to directory/i })).not.toBeInTheDocument()
  })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/NetworkSettings.test.tsx`
Expected: FAIL — no button named "Back to directory".

- [ ] **Step 3: Implement**

Edit the props interface and render. Change:

```tsx
export interface NetworkSettingsProps {
  onClose: () => void
}
```
to:
```tsx
export interface NetworkSettingsProps {
  onClose: () => void
  /** When provided, render a "Back to directory" affordance (advanced-leaf mode). */
  onBack?: () => void
}
```

Change the function signature `export function NetworkSettings({ onClose }: NetworkSettingsProps)` to `export function NetworkSettings({ onClose, onBack }: NetworkSettingsProps)`, and insert this as the first child inside the top-level `return (<div>` (before the `{/* Add Network Form */}` comment):

```tsx
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to directory"
          style={{
            background: 'none', border: 'none', color: 'var(--ink-1)',
            fontFamily: 'var(--mono)', fontSize: 12, cursor: 'pointer',
            padding: '4px 2px', marginBottom: 10, minHeight: 24,
          }}
        >
          ← Back to directory
        </button>
      )}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/NetworkSettings.test.tsx`
Expected: PASS — all prior tests plus the two new ones.

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/components/NetworkSettings.tsx packages/client/src/components/NetworkSettings.test.tsx
git commit -m "feat(ws4): NetworkSettings gains optional onBack for advanced-leaf mode"
```

---

### Task 4: `NetworkDirectory` — search + nick capture + auto-connect + advanced path

**Files:**
- Create: `packages/client/src/components/NetworkDirectory.tsx`
- Test: `packages/client/src/components/NetworkDirectory.test.tsx`

**Interfaces:**
- Consumes: WS-0 `EmptyState` (`./primitives/EmptyState.js`), WS-0 `Field` (`./primitives/Field.js`), `NETWORK_CATALOG` (`../network-catalog.js`), `useChat` (`../store/chat-store.js`), `NetworkSettings` (`./NetworkSettings.js`).
- Produces: `NetworkDirectory({ onClose })`.

- [ ] **Step 1: Write the failing test**

This test mocks the store the same way `NetworkSettings.test.tsx` does (reset via `getInitialState`, spy on actions via `vi.spyOn(useChat.getState(), …)`). The auto-connect test drives the honest mechanism: submit the nick → assert `addNetwork` is called → simulate the server reply by pushing the network into the store (`useChat.setState`) → assert `connectNetwork` is called with that id.

```tsx
// packages/client/src/components/NetworkDirectory.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { useChat } from '../store/chat-store.js'
import { NetworkDirectory } from './NetworkDirectory.js'

beforeEach(() => {
  useChat.setState((useChat as any).getInitialState?.() ?? {}, true)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('NetworkDirectory', () => {
  it('lists curated networks from the catalog', () => {
    render(<NetworkDirectory onClose={() => {}} />)
    expect(screen.getByRole('button', { name: /libera\.chat/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /oftc/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /snoonet/i })).toBeInTheDocument()
  })

  it('filters the list by name/description as the user types', () => {
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.change(screen.getByRole('searchbox', { name: /search networks/i }), {
      target: { value: 'anime' }, // matches Rizon's description
    })
    expect(screen.getByRole('button', { name: /rizon/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /libera\.chat/i })).not.toBeInTheDocument()
  })

  it('shows an EmptyState with a single CTA when the search matches nothing', () => {
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.change(screen.getByRole('searchbox', { name: /search networks/i }), {
      target: { value: 'zzzzzz-no-match' },
    })
    expect(screen.getByRole('heading', { name: /no networks/i })).toBeInTheDocument()
    // exactly one CTA in the empty state
    expect(screen.getByRole('button', { name: /clear search|browse/i })).toBeInTheDocument()
  })

  it('selecting a network reveals the nick capture step for that network', () => {
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /libera\.chat/i }))
    expect(screen.getByText(/irc\.libera\.chat:6697/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/nick/i)).toBeInTheDocument()
  })

  it('calls addNetwork with the catalog host/port/tls and the chosen nick', () => {
    const addNetwork = vi.spyOn(useChat.getState(), 'addNetwork').mockImplementation(() => {})
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /libera\.chat/i }))
    fireEvent.change(screen.getByLabelText(/nick/i), { target: { value: 'ada' } })
    fireEvent.click(screen.getByRole('button', { name: /^connect$/i }))
    expect(addNetwork).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Libera.Chat',
        host: 'irc.libera.chat',
        port: 6697,
        tls: true,
        nick: 'ada',
      }),
    )
  })

  it('AUTO-CONNECTS: calls connectNetwork once the added network appears in the store', async () => {
    const addNetwork = vi.spyOn(useChat.getState(), 'addNetwork').mockImplementation(() => {})
    const connectNetwork = vi.spyOn(useChat.getState(), 'connectNetwork').mockImplementation(() => {})
    render(<NetworkDirectory onClose={() => {}} />)

    fireEvent.click(screen.getByRole('button', { name: /libera\.chat/i }))
    fireEvent.change(screen.getByLabelText(/nick/i), { target: { value: 'ada' } })
    fireEvent.click(screen.getByRole('button', { name: /^connect$/i }))

    expect(addNetwork).toHaveBeenCalled()
    // connect has NOT fired yet — the network id is unknown until the server replies
    expect(connectNetwork).not.toHaveBeenCalled()

    // Simulate the server's net:list reply landing the network in the store
    act(() => {
      useChat.setState({
        networks: {
          7: { id: 7, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'ada', connected: false },
        },
      })
    })

    await waitFor(() => expect(connectNetwork).toHaveBeenCalledWith(7))
  })

  it('connects immediately if the host already exists in the store when selected', async () => {
    // Pre-existing (previously added, disconnected) Libera network
    useChat.setState({
      networks: {
        3: { id: 3, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'ada', connected: false },
      },
    })
    const connectNetwork = vi.spyOn(useChat.getState(), 'connectNetwork').mockImplementation(() => {})
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /libera\.chat/i }))
    fireEvent.change(screen.getByLabelText(/nick/i), { target: { value: 'ada' } })
    fireEvent.click(screen.getByRole('button', { name: /^connect$/i }))
    await waitFor(() => expect(connectNetwork).toHaveBeenCalledWith(3))
  })

  it('reveals the advanced NetworkSettings form and can return to the directory', () => {
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }))
    // The advanced form has a Host field the directory does not
    expect(screen.getByLabelText(/^host$/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /back to directory/i }))
    // Back in the directory
    expect(screen.getByRole('button', { name: /libera\.chat/i })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/NetworkDirectory.test.tsx`
Expected: FAIL — cannot resolve `./NetworkDirectory.js`.

- [ ] **Step 3: Write minimal implementation**

Three view modes: `'list'` (directory + advanced link), `'nick'` (capture + auto-connect), `'advanced'` (renders `NetworkSettings` with `onBack`). Auto-connect is a one-shot `useChat.subscribe` set up when `handleConnect` runs; if a matching host already exists we connect synchronously.

```tsx
// packages/client/src/components/NetworkDirectory.tsx
import { useState, useMemo, useRef, useEffect } from 'react'
import { useChat } from '../store/chat-store.js'
import { NETWORK_CATALOG, type CatalogNetwork } from '../network-catalog.js'
import { EmptyState } from './primitives/EmptyState.js'
import { Field } from './primitives/Field.js'
import { NetworkSettings } from './NetworkSettings.js'

export interface NetworkDirectoryProps {
  onClose: () => void
}

/** Two-letter mark, mirroring Sidebar's netAbbr. */
function mark(name: string): string {
  const words = name.split(/[\s.-]+/).filter(Boolean)
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

type Mode = 'list' | 'nick' | 'advanced'

export function NetworkDirectory({ onClose }: NetworkDirectoryProps) {
  const [mode, setMode] = useState<Mode>('list')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<CatalogNetwork | null>(null)
  const [nick, setNick] = useState('')
  // Track a pending auto-connect subscription so we can clean it up on unmount.
  const unsubRef = useRef<(() => void) | null>(null)
  useEffect(() => () => unsubRef.current?.(), [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return NETWORK_CATALOG
    return NETWORK_CATALOG.filter(
      (n) => n.name.toLowerCase().includes(q) || n.description.toLowerCase().includes(q),
    )
  }, [query])

  function pick(net: CatalogNetwork) {
    setSelected(net)
    setMode('nick')
  }

  /** Fire connectNetwork for the network whose host matches `host`, once it exists. */
  function autoConnect(host: string) {
    const findId = (nets: Record<number, { id: number; host: string }>) =>
      Object.values(nets).find((n) => n.host === host)?.id ?? null

    // Already present (re-adding a known host)? Connect immediately.
    const existing = findId(useChat.getState().networks)
    if (existing != null) {
      useChat.getState().connectNetwork(existing)
      return
    }
    // Otherwise wait for the server's net:list/net:state to land it in the store.
    unsubRef.current = useChat.subscribe((state) => {
      const id = findId(state.networks)
      if (id != null) {
        unsubRef.current?.()
        unsubRef.current = null
        useChat.getState().connectNetwork(id)
      }
    })
  }

  function handleConnect() {
    if (!selected) return
    const n = nick.trim()
    if (!n) return
    useChat.getState().addNetwork({
      name: selected.name,
      host: selected.host,
      port: selected.port,
      tls: selected.tls,
      nick: n,
    })
    autoConnect(selected.host)
    onClose()
  }

  // ---- Advanced (custom server) leaf ----
  if (mode === 'advanced') {
    return <NetworkSettings onClose={onClose} onBack={() => setMode('list')} />
  }

  // ---- Nick capture ----
  if (mode === 'nick' && selected) {
    return (
      <div>
        <p style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-2)', marginBottom: 14 }}>
          Connecting to{' '}
          <b style={{ color: 'var(--green)' }}>{selected.host}:{selected.port}</b> over TLS
        </p>
        <Field
          label="Nick"
          value={nick}
          onChange={setNick}
          required
          autoComplete="off"
          placeholder="yournick"
          validate={(v) => (v.trim().length === 0 ? 'Pick a nick to continue' : null)}
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
          <button
            type="button"
            onClick={handleConnect}
            disabled={nick.trim().length === 0}
            style={{
              fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 600, padding: '8px 16px',
              minHeight: 24, borderRadius: 'var(--radius-sm)', border: '1px solid var(--green)',
              background: 'var(--green)', color: 'var(--on-accent)',
              cursor: nick.trim().length === 0 ? 'default' : 'pointer',
              opacity: nick.trim().length === 0 ? 0.6 : 1,
            }}
          >
            Connect
          </button>
          <button
            type="button"
            onClick={() => { setMode('list'); setSelected(null); setNick('') }}
            aria-label="Back to directory"
            style={{
              fontFamily: 'var(--mono)', fontSize: 13, padding: '8px 16px', minHeight: 24,
              borderRadius: 'var(--radius-sm)', border: '1px solid var(--line-2)',
              background: 'none', color: 'var(--ink-1)', cursor: 'pointer',
            }}
          >
            ← Back
          </button>
        </div>
      </div>
    )
  }

  // ---- Directory list ----
  return (
    <div>
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 10, background: 'var(--bg-3)',
          border: '1px solid var(--line-2)', borderRadius: 'var(--radius-sm)',
          padding: '9px 12px', marginBottom: 14,
        }}
      >
        <span aria-hidden style={{ fontFamily: 'var(--mono)', color: 'var(--green)', fontWeight: 700 }}>/</span>
        <input
          type="search"
          role="searchbox"
          aria-label="Search networks"
          placeholder="Search networks — name or description"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
          style={{
            flex: 1, background: 'none', border: 'none', outline: 'none',
            color: 'var(--ink-0)', fontFamily: 'var(--sans)', fontSize: 14,
          }}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No networks match"
          description="Nothing in the directory matches that search. Clear it to browse all networks."
          action={{ label: 'Clear search', onClick: () => setQuery('') }}
        />
      ) : (
        <div>
          {filtered.map((net) => (
            <button
              key={net.id}
              type="button"
              onClick={() => pick(net)}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left',
                padding: '11px 12px', marginBottom: 8, border: '1px solid var(--line)',
                borderRadius: 'var(--radius-sm)', background: 'var(--bg-3)', color: 'inherit',
                cursor: 'pointer', minHeight: 24,
              }}
            >
              <span
                aria-hidden
                style={{
                  width: 34, height: 34, flex: 'none', display: 'grid', placeItems: 'center',
                  borderRadius: 8, background: 'var(--bg-4)', color: 'var(--green)',
                  border: '1px solid var(--line)', fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 12,
                }}
              >
                {mark(net.name)}
              </span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 600, color: 'var(--ink-0)' }}>
                  {net.name}
                </span>
                <span
                  style={{
                    display: 'block', fontFamily: 'var(--sans)', fontSize: 12, color: 'var(--ink-2)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}
                >
                  {net.description}
                </span>
              </span>
              <span
                style={{
                  flex: 'none', fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-2)',
                  background: 'var(--bg-4)', border: '1px solid var(--line)', borderRadius: 4, padding: '2px 7px',
                }}
              >
                {net.tag}
              </span>
            </button>
          ))}
        </div>
      )}

      <div style={{ marginTop: 6, textAlign: 'center' }}>
        <button
          type="button"
          onClick={() => setMode('advanced')}
          style={{
            background: 'none', border: 'none', color: 'var(--ink-1)', fontFamily: 'var(--mono)',
            fontSize: 12, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3,
            minHeight: 24, padding: '4px 8px',
          }}
        >
          Advanced / custom server →
        </button>
      </div>
    </div>
  )
}
```

> Note on the empty-state test: the `EmptyState` `title` "No networks match" satisfies `getByRole('heading', { name: /no networks/i })`, and its single CTA "Clear search" satisfies `getByRole('button', { name: /clear search|browse/i })`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/NetworkDirectory.test.tsx`
Expected: PASS (8 tests) — including the auto-connect assertion.

- [ ] **Step 5: Typecheck**

Run: `pnpm --filter @bool/client typecheck`
Expected: PASS. (If `useChat.subscribe`'s selector typing complains, the `findId` helper's param type keeps it structural; adjust only the local annotation, never the store.)

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/components/NetworkDirectory.tsx packages/client/src/components/NetworkDirectory.test.tsx
git commit -m "feat(ws4): NetworkDirectory — searchable catalog, nick capture, auto-connect, advanced path"
```

---

### Task 5: Wire the directory as the primary entry point (rail "+" + AppShell)

**Files:**
- Modify: `packages/client/src/components/AppShell.tsx`

**Interfaces:**
- Consumes: `NetworkDirectory` (`./NetworkDirectory.js`).
- The rail "+" in `Sidebar.tsx` already calls `onOpenNetworkSettings`; we keep that prop/callback name (it opens the directory now). No `Sidebar.tsx` change required for the entry point.

- [ ] **Step 1: Add a failing test for AppShell wiring**

Create `packages/client/src/components/AppShell.networkDirectory.test.tsx`:

```tsx
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { useChat } from '../store/chat-store.js'
import { AppShell } from './AppShell.js'

beforeEach(() => {
  vi.useFakeTimers()
  useChat.setState((useChat as any).getInitialState?.() ?? {}, true)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('AppShell add-network entry point', () => {
  it('opening "Add network" from the rail shows the network directory (not the raw form)', () => {
    render(<AppShell />)
    fireEvent.click(screen.getByRole('button', { name: /add network/i }))
    act(() => vi.runAllTimers())
    // Directory front door: the curated catalog is visible…
    expect(screen.getByRole('button', { name: /libera\.chat/i })).toBeInTheDocument()
    // …and the raw Host field is NOT the front door (it's behind Advanced)
    expect(screen.queryByLabelText(/^host$/i)).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/AppShell.networkDirectory.test.tsx`
Expected: FAIL — the dialog still renders `NetworkSettings` (Host field present, no catalog buttons).

- [ ] **Step 3: Implement — swap the dialog contents**

In `packages/client/src/components/AppShell.tsx`:
- Replace the import `import { NetworkSettings } from './NetworkSettings.js'` with `import { NetworkDirectory } from './NetworkDirectory.js'`.
- Change the dialog block:

```tsx
      {/* Network settings dialog */}
      <Dialog open={networkSettingsOpen} onClose={closeNetworkSettings} title="Network Settings">
        <NetworkSettings onClose={closeNetworkSettings} />
      </Dialog>
```
to:
```tsx
      {/* Add-network dialog — directory is the front door; advanced form lives inside it */}
      <Dialog open={networkSettingsOpen} onClose={closeNetworkSettings} title="Add a network">
        <NetworkDirectory onClose={closeNetworkSettings} />
      </Dialog>
```

(The `networkSettingsOpen`/`openNetworkSettings`/`closeNetworkSettings` state names and the `Sidebar` `onOpenNetworkSettings` prop are left unchanged — only the rendered contents and title change.)

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/AppShell.networkDirectory.test.tsx`
Expected: PASS.

- [ ] **Step 5: Full client suite + typecheck (regression gate)**

Run: `pnpm --filter @bool/client typecheck && pnpm --filter @bool/client test`
Expected: PASS — all green, including the pre-existing `NetworkSettings.test.tsx` and `Sidebar`/`AppShell` tests. The advanced path still reaches the original form; onboarding (WS-2) can now render `<Dialog title="Add a network"><NetworkDirectory onClose={…} /></Dialog>`.

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/components/AppShell.tsx packages/client/src/components/AppShell.networkDirectory.test.tsx
git commit -m "feat(ws4): rail + and AppShell open the network directory as the front door"
```

---

### Task 6: Ralph loop — visual + a11y + interaction parity gate

**Files:** none (verification only). Evidence screenshots saved to `design/shots/impl-ws4-{desktop,mobile}.png`.

This is the shared closing gate from `2026-07-12-bool-ux-overhaul-INDEX.md` → **The Ralph Loop**. Exit only when **visual ≈ mock AND a11y ✓ AND interaction ✓**. Use the `chrome-devtools` and `a11y-debugging` skills. Parity target: `design/network-directory.html` (Task 1).

- [ ] **Step 1: Start the dev server and open the app**

Run: `pnpm --filter @bool/client dev` (Vite, port 5173).
Then via chrome-devtools MCP: `new_page` → `navigate_page` to `http://localhost:5173`.

- [ ] **Step 2: Seed deterministic state and open the directory**

Use `mcp__…__evaluate_script`:
```js
const { useChat, useAppearance, seedDemo } = window.__bool
useAppearance.getState().setTheme('a')
useAppearance.getState().setDensity('compact')
seedDemo() // WS-0 helper: seeds networks/targets so the rail "+" is present
```
Then `click` the rail **"Add network"** button (`aria-label="Add network"`) to open the directory dialog.

- [ ] **Step 3: Visual parity (desktop + mobile)**

- `resize_page` to **1440×900**; `take_screenshot`. Compare against `design/network-directory.html` (directory panel): search bar, catalog rows (mark + name + description + tag), advanced link at the bottom. Reconcile spacing/typography/token deltas.
- `resize_page` to **390×844**; `take_screenshot`. Confirm the dialog is usable at mobile width (card `width: min(560px, 92vw)` from `Dialog`), rows wrap/truncate cleanly, tap targets ≥ 44px on touch.
- Save the two screenshots to `design/shots/impl-ws4-desktop.png` and `design/shots/impl-ws4-mobile.png`.

- [ ] **Step 4: A11y audit (`a11y-debugging` skill)**

- Keyboard-only: Tab from the search box through the catalog buttons to the advanced link; every item reachable and focus-visible; focus never obscured.
- Focus trap + restore provided by the surrounding `Dialog` — Esc closes and returns focus to the rail "+".
- Roles/names: search input is `role="searchbox"` with an accessible name; each network is a `button` with its name in the accessible name; the empty-state CTA is a single button; nick `Field` wires its error via `aria-describedby` (WS-0 primitive).
- Contrast 4.5:1 across themes (spot-check theme `a` dark and a light theme via `useAppearance.getState().setTheme(...)`); targets ≥ 24px (≥ 44px touch); `prefers-reduced-motion` honored (no essential animation).
- Optionally `lighthouse_audit` (a11y category) — no critical violations.

- [ ] **Step 5: Interaction — the full flow end-to-end**

Assert each acceptance criterion by driving the real UI:
1. **Search filters:** `fill` the searchbox with `anime` → only Rizon remains; clear → all eight return.
2. **Empty state teaches + CTA:** `fill` with `zzzzzz` → `EmptyState` heading + single "Clear search" CTA; click it → list returns.
3. **Pick → nick → auto-connect (the core):** `click` **Libera.Chat** → nick step shows `irc.libera.chat:6697`; `type_text` a nick; `click` **Connect**. Then assert via `evaluate_script` that `addNetwork` fired and, once the network lands in the store, `connectNetwork` was called — read `useChat.getState()` to confirm a Libera network exists and that a `net:connect` was issued (in a no-IRC seed you can instead spy: before clicking, wrap `useChat.getState().connectNetwork` and record the call). Acceptance: **the user did not click a separate Connect on the network list** — connection is initiated by the directory flow itself.
4. **Advanced path works:** click **Advanced / custom server** → the raw Host/Port/TLS/SASL form appears; the **← Back to directory** button returns to the catalog.
5. **Keyboard-complete:** repeat step 3 using only Tab/Enter/typing (no mouse) and confirm it completes.
6. **Desktop + mobile parity:** confirm steps 1–4 work at both `1440×900` and `390×844`.

- [ ] **Step 6: Reconcile any deltas, then commit evidence**

Any visual/a11y/interaction failure → fix in code → repeat from Step 1. When all three pass:

```bash
git add design/shots/impl-ws4-desktop.png design/shots/impl-ws4-mobile.png
git commit -m "test(ws4): Ralph loop evidence — directory parity + a11y + auto-connect interaction"
```

---

## Self-Review

- **Spec coverage:** delivers spec §4 WS-4 and §1.3 in full — curated directory (`network-catalog.ts`, 8 networks) as the front door, search, **auto-connect on selection** (§1.3 "auto-connect on selection," §1.6 empty-state teach+CTA), advanced/custom server behind it (`NetworkSettings` relocated via `onBack`), and the rail "+"/onboarding entry point (`AppShell` swap; `NetworkDirectory({ onClose })` is a drop-in `Dialog` child WS-2 can reuse). ✓
- **Grounded in real APIs:** `addNetwork(input)` is called with the exact `{ name, host, port, tls, nick }` shape from `store/types.ts`; it returns `void` and does not surface the new id, so auto-connect uses a one-shot `useChat.subscribe` on `state.networks` keyed by `host`, calling `connectNetwork(id: number)` — both signatures verified against `store/chat-store.ts`. The immediate-connect branch handles a pre-existing host. ✓
- **WS-0 consumption by name:** `EmptyState` (no-match case) and `Field` (nick input) are imported from `./primitives/*.js` with the exact prop shapes from the WS-0 plan. ✓
- **Conventions:** `.js` import extensions throughout; tokens only (no hex — `--green`, `--bg-*`, `--ink-*`, `--line*`, `--radius*`, `--mono`, `--sans`, `--on-accent`); a11y baseline (searchbox role+name, button names, `Field` `aria-describedby`, 24/44px targets, `Dialog` focus trap/restore, reduced motion). ✓
- **Tests are real:** Vitest + `@testing-library/react`, store mocked exactly as `NetworkSettings.test.tsx` does (reset via `getInitialState`, `vi.spyOn(useChat.getState(), …)`); the **auto-connect test asserts `connectNetwork` is called after `addNetwork`** by simulating the server's `net:list` reply via `useChat.setState`. Every task has exact commands + expected output + a commit step. ✓
- **Mock-first + Ralph-last:** Task 1 authors `design/network-directory.html` (Direction A, dark default + light toggle, showing directory + nick capture + advanced link + empty state); the final task is the Ralph gate with concrete chrome-devtools MCP steps, `window.__bool.seedDemo()` seeding, desktop+mobile viewports, and the full acceptance list. ✓
- **No placeholders:** every code block is complete and self-consistent; the one honest conditional (auto-connect immediate vs. deferred) is fully implemented in both branches. ✓
