# WS-3 Account Menu / Logout — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kill "we have no logout." Give bool a persistent, discoverable **Account button** (current user's nick + a presence dot) anchored in the network-rail footer that opens an accessible dropdown whose items are **Appearance**, **Notifications**, **Invites…** (admin only), and **Sign out** — with Sign out as the obvious primary logout home. Move the buried sign-out out of `AppearanceMenu`'s ad-hoc button into this menu.

**Architecture:** Add one component, `AccountMenu.tsx`, under `packages/client/src/components/`. It renders a trigger `<button>` in the rail footer (`.rail-foot`, which already exists in `styles/app.css`) showing the signed-in user's nick and a presence dot. Clicking it opens the WS-0 **`Menu`** primitive (`role="menu"`, arrow-nav, Esc-to-close, focus restore to trigger). Menu items are plain `<button role="menuitem">`. The current user (nick + admin flag) comes from Better Auth's `useSession()` (already re-exported from `auth-client.ts`); `session.user.username` is the nick and `session.user.role === 'admin'` gates the Invites item. Sign out calls the existing `signOut` from `auth-client.ts`. Appearance opens the existing `AppearanceMenu` (rendered inside a `Dialog`); Notifications reuses `NotificationsToggle`; Invites is a stub panel (admin-only, wired to the real invite flow by WS-2). `AppearanceMenu` loses its ad-hoc sign-out button and keeps theme/density/notifications only.

**Tech Stack:** React 19 + TypeScript, Better Auth React client (`useSession`, `signOut`), Zustand appearance store, WS-0 `Menu` primitive, Vitest + React Testing Library + jsdom.

## Global Constraints

See `2026-07-12-bool-ux-overhaul-INDEX.md` → Global Constraints. Key for this workstream: `.js` relative-import extensions; **no hardcoded colors** — use `tokens.css` custom properties (`--bg-*`, `--ink-*`, `--green`, `--red`, `--line*`, `--radius*`, `--mono`, `--sans`, `--on-accent`); a11y baseline (keyboard-operable, focus **restored to the trigger** on close, `role="menu"`/`role="menuitem"` semantics, **24px** min target size, 4.5:1 contrast, `prefers-reduced-motion`); tests via `pnpm --filter @bool/client test`; TDD (failing test → minimal impl → green) with a commit per task; all work on `feat/ux-overhaul`.

**Depends on:** WS-0 (the `Menu` primitive + `seedDemo` harness) and WS-2 (session/setup so a signed-in `session.user` with `username`/`role` exists). Both must be merged before this workstream's Ralph loop can run against a real session.

**Files created:**
- `design/account-menu.html` — static Direction-A mock (Ralph target).
- `packages/client/src/components/AccountMenu.tsx` — the account button + dropdown.
- `packages/client/src/components/AccountMenu.test.tsx` — unit tests.

**Files modified:**
- `packages/client/src/components/AppearanceMenu.tsx` — remove the ad-hoc `signOut` button (and its unused `signOut` import); keep theme/density/notifications only.
- `packages/client/src/components/Sidebar.tsx` — render `<AccountMenu />` in the rail footer (`.rail-foot`).
- `packages/client/src/components/AppearanceMenu.test.tsx` — assert the sign-out button is **gone** (create if absent; existing tests, if any, must stay green).

**Interfaces produced:**
- `AccountMenu(props: AccountMenuProps)` — `AccountMenuProps { onOpenNetworkSettings?: () => void }` (optional passthrough kept for parity with `Sidebar`; the menu itself needs no required props — it reads the session internally).

**Interfaces consumed:**
- **WS-0 `Menu`** — `Menu({ open, onClose, trigger, label, children })` where `trigger: React.RefObject<HTMLElement>`, `label: string`, and `children` are `<button role="menuitem">` elements. Import: `import { Menu } from './primitives/Menu.js'`.
- `useSession`, `signOut` from `../auth-client.js`. `useSession()` returns `{ data: session, isPending }`; the signed-in nick is `session.user.username` (fallback `session.user.name`), admin flag is `session.user.role === 'admin'`.
- `AppearanceMenu` from `./AppearanceMenu.js`, `NotificationsToggle` from `./NotificationsToggle.js`, `Dialog` from `./Dialog.js`.

---

### Task 1: Author the Direction-A mock (`design/account-menu.html`) — Ralph target

**Files:**
- Create: `design/account-menu.html`

**Interfaces:** none (static mock). It is the visual parity target for the Ralph loop (final task).

- [ ] **Step 1: Write the mock**

A single self-contained HTML file, inline CSS reusing the **existing token names** (`--bg-*`, `--ink-*`, `--green`, `--red`, `--line`, `--radius`, `--mono`, `--sans`, `--on-accent`) so it matches the app's palette. Dark is the default (Direction A `:root`); a light toggle flips `data-theme="a-light"` on `<html>` (the app defines `[data-theme="a-light"]` in `tokens.css`). It must show: the network rail with the account button pinned at the **bottom** (footer), and the **open dropdown** with the four items in order — Appearance, Notifications, Invites… (marked admin-only), Sign out (visually the primary/destructive-leaning item, using `--red` for its label/icon, never color-alone: it also has the "Sign out" text + a door/exit glyph).

```html
<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>bool — Account menu (Direction A)</title>
<style>
  /* Direction A "Terminal-Modern" — token names mirror packages/client/src/styles/tokens.css */
  :root {
    --bg-0:#0a0c0d; --bg-1:#0e1113; --bg-2:#101416; --bg-3:#151a1d; --bg-4:#1b2226;
    --line:#20282c; --line-2:#2a343a;
    --ink-0:#e6efe9; --ink-1:#9fb1ab; --ink-2:#63756f; --ink-3:#455049;
    --green:#39e08b; --green-dim:#1f7a4c; --red:#ff6b6b; --amber:#ffb454;
    --mono:'JetBrains Mono',ui-monospace,monospace; --sans:'IBM Plex Sans',system-ui,sans-serif;
    --radius:6px; --radius-sm:4px; --on-accent:#0a0c0d; --shadow-overlay:rgba(0,0,0,0.7);
  }
  /* A Light — mirrors [data-theme="a-light"] in tokens.css */
  html[data-theme="a-light"] {
    --bg-0:#f6f8f7; --bg-1:#eef2f0; --bg-2:#ffffff; --bg-3:#e9eeeb; --bg-4:#dfe6e2;
    --line:#d3dcd7; --line-2:#c2cec8;
    --ink-0:#1a2420; --ink-1:#3f524b; --ink-2:#63756f; --ink-3:#94a39c;
    --green:#0f9d58; --green-dim:#0b6e3d; --red:#c0392b; --on-accent:#ffffff;
    --shadow-overlay:rgba(0,0,0,0.18);
  }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg-0); color:var(--ink-0); font-family:var(--sans);
         display:flex; min-height:100vh; }
  .toggle { position:fixed; top:12px; right:12px; z-index:10; font-family:var(--mono);
            font-size:11px; padding:6px 10px; background:var(--bg-3); color:var(--ink-1);
            border:1px solid var(--line-2); border-radius:var(--radius-sm); cursor:pointer; }

  /* Network rail */
  .rail { width:64px; background:var(--bg-1); border-right:1px solid var(--line);
          display:flex; flex-direction:column; align-items:center; padding:12px 0; gap:8px; }
  .rail-logo { width:36px; height:36px; border-radius:8px; display:grid; place-items:center;
               font-family:var(--mono); font-weight:700; color:var(--bg-0);
               background:linear-gradient(160deg,var(--green),var(--green-dim)); }
  .rail-sep { width:24px; height:1px; background:var(--line); margin:4px 0; }
  .net-btn { width:40px; height:40px; border-radius:10px; background:var(--bg-3);
             border:1px solid var(--line); color:var(--ink-1); font-family:var(--mono);
             font-size:12px; cursor:pointer; }
  .rail-foot { margin-top:auto; display:flex; flex-direction:column; gap:8px; align-items:center;
               position:relative; }

  /* Account button (trigger) */
  .account-btn { display:flex; align-items:center; gap:8px; width:48px; min-height:44px;
                 flex-direction:column; justify-content:center; background:var(--bg-3);
                 border:1px solid var(--line); border-radius:10px; color:var(--ink-0);
                 font-family:var(--mono); font-size:10px; cursor:pointer; padding:6px 0; }
  .account-av { position:relative; width:28px; height:28px; border-radius:50%;
                background:var(--green-dim); color:var(--on-accent); display:grid; place-items:center;
                font-family:var(--mono); font-weight:700; font-size:12px; }
  .presence { position:absolute; right:-2px; bottom:-2px; width:10px; height:10px; border-radius:50%;
              background:var(--green); border:2px solid var(--bg-1); box-shadow:0 0 6px var(--green); }
  .account-nick { color:var(--ink-1); max-width:44px; overflow:hidden; text-overflow:ellipsis; }

  /* Dropdown (WS-0 Menu look) — anchored above the footer trigger */
  .menu { position:absolute; left:56px; bottom:0; min-width:220px; padding:6px;
          background:var(--bg-2); border:1px solid var(--line-2); border-radius:var(--radius);
          box-shadow:0 8px 40px -8px var(--shadow-overlay); z-index:801; }
  .menu-head { padding:6px 10px 8px; border-bottom:1px solid var(--line); margin-bottom:4px; }
  .menu-head .n { font-family:var(--mono); font-size:13px; color:var(--ink-0); }
  .menu-head .s { font-family:var(--mono); font-size:11px; color:var(--ink-2); }
  .menuitem { display:flex; align-items:center; gap:10px; width:100%; text-align:left;
              min-height:36px; padding:8px 10px; background:none; border:none; cursor:pointer;
              color:var(--ink-1); font-family:var(--mono); font-size:13px; border-radius:var(--radius-sm); }
  .menuitem:hover, .menuitem:focus-visible { background:var(--bg-4); color:var(--ink-0); outline:2px solid var(--green); outline-offset:-2px; }
  .menuitem .ic { width:16px; height:16px; opacity:.85; }
  .menuitem .badge { margin-left:auto; font-size:9px; letter-spacing:.06em; text-transform:uppercase;
                     color:var(--ink-2); border:1px solid var(--line-2); border-radius:4px; padding:1px 5px; }
  .menuitem.danger { color:var(--red); }
  .menu-sep { height:1px; background:var(--line); margin:4px 6px; }
</style>
</head>
<body>
  <button class="toggle" onclick="document.documentElement.setAttribute('data-theme', document.documentElement.getAttribute('data-theme')==='a-light'?'dark':'a-light')">theme</button>

  <nav class="rail" aria-label="Networks">
    <div class="rail-logo">b</div>
    <div class="rail-sep"></div>
    <button class="net-btn">LC</button>
    <button class="net-btn">OF</button>

    <div class="rail-foot">
      <button class="account-btn" aria-haspopup="menu" aria-expanded="true" aria-label="Account: ada, online">
        <span class="account-av">A<span class="presence"></span></span>
        <span class="account-nick">ada</span>
      </button>

      <div class="menu" role="menu" aria-label="Account">
        <div class="menu-head"><div class="n">ada</div><div class="s">● online · admin</div></div>
        <button class="menuitem" role="menuitem"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>Appearance</button>
        <button class="menuitem" role="menuitem"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>Notifications</button>
        <button class="menuitem" role="menuitem"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>Invites…<span class="badge">admin</span></button>
        <div class="menu-sep"></div>
        <button class="menuitem danger" role="menuitem"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/></svg>Sign out</button>
      </div>
    </div>
  </nav>
</body>
</html>
```

- [ ] **Step 2: Eyeball it in a browser**

Run: `open design/account-menu.html`
Expected: dark rail with the account button pinned to the bottom; the dropdown shows Appearance, Notifications, Invites… (with an "admin" badge), a separator, then a red "Sign out"; the `theme` button flips to A-light and back with tokens intact (no hardcoded colors leak).

- [ ] **Step 3: Commit**

```bash
git add design/account-menu.html
git commit -m "design(ws3): Direction-A account-menu mock (rail-footer trigger + open dropdown)"
```

---

### Task 2: Strip the buried sign-out out of `AppearanceMenu`

**Files:**
- Modify: `packages/client/src/components/AppearanceMenu.tsx`
- Create/Modify: `packages/client/src/components/AppearanceMenu.test.tsx`

**Interfaces:** none changed — `AppearanceMenu()` keeps its zero-prop signature. It simply stops rendering (and importing) sign-out.

- [ ] **Step 1: Write the failing test**

`AppearanceMenu` currently renders a `<button>Sign out</button>` (see lines 62–69 of the file). The new contract: Appearance holds theme/density/notifications only — **no** sign-out. This test fails today.

```tsx
// packages/client/src/components/AppearanceMenu.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AppearanceMenu } from './AppearanceMenu.js'

describe('AppearanceMenu', () => {
  it('renders the appearance sections (theme, density, notifications)', () => {
    render(<AppearanceMenu />)
    expect(screen.getByText('Theme')).toBeInTheDocument()
    expect(screen.getByText('Density')).toBeInTheDocument()
    expect(screen.getByText('Notifications')).toBeInTheDocument()
  })

  it('does NOT render a sign-out control (moved to the account menu)', () => {
    render(<AppearanceMenu />)
    expect(screen.queryByRole('button', { name: /sign out/i })).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/AppearanceMenu.test.tsx`
Expected: FAIL — the second test finds the existing "Sign out" button.

- [ ] **Step 3: Remove the sign-out button and its import**

In `packages/client/src/components/AppearanceMenu.tsx`, delete the import on line 6:

```tsx
import { signOut } from '../auth-client.js'
```

and delete the entire trailing sign-out `<button>` block (lines 62–69), so the component's return ends after the Notifications section's closing `</div>`:

```tsx
      <div className="appearance-section">
        <div className="appearance-label">Notifications</div>
        <NotificationsToggle />
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/AppearanceMenu.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Typecheck (ensure no unused-import error)**

Run: `pnpm --filter @bool/client typecheck`
Expected: PASS (no `signOut` unused/undefined errors).

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/components/AppearanceMenu.tsx packages/client/src/components/AppearanceMenu.test.tsx
git commit -m "refactor(client): remove buried sign-out from AppearanceMenu (moves to account menu)"
```

---

### Task 3: Build `AccountMenu` (trigger + WS-0 `Menu` dropdown)

**Files:**
- Create: `packages/client/src/components/AccountMenu.tsx`
- Create: `packages/client/src/components/AccountMenu.test.tsx`

**Interfaces:**
- Consumes: `Menu` (WS-0), `useSession`/`signOut` (`auth-client.js`), `AppearanceMenu`, `NotificationsToggle`, `Dialog`.
- Produces: `AccountMenu`, `AccountMenuProps`.

- [ ] **Step 1: Write the failing test**

Mock `useSession` and `signOut` from `../auth-client.js` so the test runs without a real Better Auth session (mirrors the mocking style needed for session-backed components). Assert: the trigger shows the nick; opening it yields a `role="menu"` named "Account" with the four menu items (Invites shown for admin, hidden for non-admin); Esc closes it; clicking **Sign out** calls `signOut`.

```tsx
// packages/client/src/components/AccountMenu.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

// --- mock the auth client (no real Better Auth session in jsdom) ---
const signOut = vi.fn()
let sessionData: unknown = {
  user: { id: 'u1', username: 'ada', name: 'Ada', role: 'admin' },
}
vi.mock('../auth-client.js', () => ({
  useSession: () => ({ data: sessionData, isPending: false }),
  signOut: (...args: unknown[]) => signOut(...args),
}))

import { AccountMenu } from './AccountMenu.js'

beforeEach(() => {
  signOut.mockReset()
  sessionData = { user: { id: 'u1', username: 'ada', name: 'Ada', role: 'admin' } }
})

describe('AccountMenu', () => {
  it('renders a trigger button showing the current nick', () => {
    render(<AccountMenu />)
    expect(screen.getByRole('button', { name: /account: ada/i })).toBeInTheDocument()
  })

  it('opens an accessible role=menu with the four items (admin sees Invites)', () => {
    render(<AccountMenu />)
    fireEvent.click(screen.getByRole('button', { name: /account: ada/i }))
    const menu = screen.getByRole('menu', { name: 'Account' })
    expect(menu).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /appearance/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /notifications/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /invites/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /sign out/i })).toBeInTheDocument()
  })

  it('hides the Invites item for non-admin users', () => {
    sessionData = { user: { id: 'u2', username: 'kai', name: 'Kai', role: 'user' } }
    render(<AccountMenu />)
    fireEvent.click(screen.getByRole('button', { name: /account: kai/i }))
    expect(screen.queryByRole('menuitem', { name: /invites/i })).not.toBeInTheDocument()
  })

  it('calls signOut when Sign out is activated', () => {
    render(<AccountMenu />)
    fireEvent.click(screen.getByRole('button', { name: /account: ada/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: /sign out/i }))
    expect(signOut).toHaveBeenCalledOnce()
  })

  it('closes the menu on Escape', () => {
    render(<AccountMenu />)
    fireEvent.click(screen.getByRole('button', { name: /account: ada/i }))
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/AccountMenu.test.tsx`
Expected: FAIL — cannot resolve `./AccountMenu.js`.

- [ ] **Step 3: Write the implementation**

```tsx
// packages/client/src/components/AccountMenu.tsx
import { useRef, useState } from 'react'
import { useSession, signOut } from '../auth-client.js'
import { Menu } from './primitives/Menu.js'
import { Dialog } from './Dialog.js'
import { AppearanceMenu } from './AppearanceMenu.js'
import { NotificationsToggle } from './NotificationsToggle.js'

export interface AccountMenuProps {
  onOpenNetworkSettings?: () => void
}

type Panel = 'appearance' | 'notifications' | 'invites' | null

export function AccountMenu(_props: AccountMenuProps = {}) {
  const { data: session } = useSession()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [panel, setPanel] = useState<Panel>(null)

  const user = session?.user as
    | { username?: string | null; name?: string | null; role?: string | null }
    | undefined
  // Not signed in → the AuthGate is showing LoginForm; nothing to render.
  if (!user) return null

  const nick = user.username ?? user.name ?? 'account'
  const isAdmin = user.role === 'admin'
  const initial = nick.charAt(0).toUpperCase()

  function close() {
    setOpen(false)
  }

  return (
    <div className="account" style={{ position: 'relative' }}>
      <button
        ref={triggerRef}
        type="button"
        className="account-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account: ${nick}, online`}
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
          width: 48, minHeight: 44, padding: '6px 0', cursor: 'pointer',
          background: 'var(--bg-3)', border: '1px solid var(--line)', borderRadius: 10,
          color: 'var(--ink-0)', fontFamily: 'var(--mono)', fontSize: 10,
        }}
      >
        <span
          style={{
            position: 'relative', width: 28, height: 28, borderRadius: '50%',
            background: 'var(--green-dim)', color: 'var(--on-accent)',
            display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 12,
          }}
          aria-hidden="true"
        >
          {initial}
          {/* Presence dot: icon + accessible name both convey "online" (never color alone) */}
          <span
            style={{
              position: 'absolute', right: -2, bottom: -2, width: 10, height: 10,
              borderRadius: '50%', background: 'var(--green)',
              border: '2px solid var(--bg-1)', boxShadow: '0 0 6px var(--green)',
            }}
          />
        </span>
        <span
          style={{ color: 'var(--ink-1)', maxWidth: 44, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {nick}
        </span>
      </button>

      <Menu open={open} onClose={close} trigger={triggerRef} label="Account">
        <div
          style={{ padding: '6px 10px 8px', marginBottom: 4, borderBottom: '1px solid var(--line)' }}
        >
          <div style={{ fontFamily: 'var(--mono)', fontSize: 13, color: 'var(--ink-0)' }}>{nick}</div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-2)' }}>
            online{isAdmin ? ' · admin' : ''}
          </div>
        </div>

        <button role="menuitem" type="button" style={ITEM} onClick={() => { setPanel('appearance'); close() }}>
          Appearance
        </button>
        <button role="menuitem" type="button" style={ITEM} onClick={() => { setPanel('notifications'); close() }}>
          Notifications
        </button>
        {isAdmin && (
          <button role="menuitem" type="button" style={ITEM} onClick={() => { setPanel('invites'); close() }}>
            Invites…
          </button>
        )}
        <div style={{ height: 1, background: 'var(--line)', margin: '4px 6px' }} aria-hidden="true" />
        <button
          role="menuitem"
          type="button"
          style={{ ...ITEM, color: 'var(--red)' }}
          onClick={() => { void signOut(); close() }}
        >
          Sign out
        </button>
      </Menu>

      <Dialog open={panel === 'appearance'} onClose={() => setPanel(null)} title="Appearance">
        <AppearanceMenu />
      </Dialog>
      <Dialog open={panel === 'notifications'} onClose={() => setPanel(null)} title="Notifications">
        <div style={{ padding: 8 }}>
          <NotificationsToggle />
        </div>
      </Dialog>
      <Dialog open={panel === 'invites'} onClose={() => setPanel(null)} title="Invites">
        <div style={{ padding: 8, fontFamily: 'var(--mono)', fontSize: 13, color: 'var(--ink-1)' }}>
          Invite codes are managed here (admin only). Wired to the invite flow in WS-2.
        </div>
      </Dialog>
    </div>
  )
}

const ITEM: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
  minHeight: 36, padding: '8px 10px', background: 'none', border: 'none', cursor: 'pointer',
  color: 'var(--ink-1)', fontFamily: 'var(--mono)', fontSize: 13, borderRadius: 'var(--radius-sm)',
}
```

> Note: `min-height` on the trigger is 44px (touch target) and each menu item is 36px (> the 24px WCAG 2.2 minimum). Sign out uses `--red` **plus** the "Sign out" text, so status is never color-only.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/AccountMenu.test.tsx`
Expected: PASS (5 tests).

- [ ] **Step 5: Typecheck**

Run: `pnpm --filter @bool/client typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/components/AccountMenu.tsx packages/client/src/components/AccountMenu.test.tsx
git commit -m "feat(client): AccountMenu — rail-footer account button + accessible dropdown (appearance/notifications/invites/sign out)"
```

---

### Task 4: Mount `AccountMenu` in the rail footer

**Files:**
- Modify: `packages/client/src/components/Sidebar.tsx`

**Interfaces:**
- Consumes: `AccountMenu` from `./AccountMenu.js`.

- [ ] **Step 1: Write the failing test**

Add a test that renders `Sidebar` and asserts the account button is present in the rail. Mock `useSession`/`signOut` the same way as Task 3 (Sidebar transitively renders `AccountMenu`, which reads the session). Seed the chat store so the rail renders.

```tsx
// packages/client/src/components/Sidebar.test.tsx  (create if absent; else append the describe block)
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('../auth-client.js', () => ({
  useSession: () => ({ data: { user: { id: 'u1', username: 'ada', role: 'admin' } }, isPending: false }),
  signOut: vi.fn(),
}))

import { Sidebar } from './Sidebar.js'
import { useChat } from '../store/chat-store.js'

beforeEach(() => {
  useChat.setState({
    networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', connected: true } } as never,
    targets: { '1:#bool': { networkId: 1, target: '#bool', kind: 'channel', unread: 0, names: [] } } as never,
    selected: '1:#bool' as never,
  })
})

describe('Sidebar rail footer', () => {
  it('renders the account button in the rail', () => {
    render(<Sidebar />)
    expect(screen.getByRole('button', { name: /account: ada/i })).toBeInTheDocument()
  })
})
```

> If `Sidebar.test.tsx` already exists, add only the `vi.mock` + this `describe` block, and keep existing tests green. Adjust the seeded store keys to match the real `NetworkState`/`TargetState` (confirm against `packages/client/src/store/types.ts` — the same shape WS-0's `dev-seed.ts` uses).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/Sidebar.test.tsx`
Expected: FAIL — no `Account: ada` button (Sidebar doesn't render `AccountMenu` yet).

- [ ] **Step 3: Add the import and render `AccountMenu` in `.rail-foot`**

In `packages/client/src/components/Sidebar.tsx`, add the import near the top:

```tsx
import { AccountMenu } from './AccountMenu.js'
```

Then, inside the `<nav className="rail" aria-label="Networks">` element, after the "Add network" button and before `</nav>`, add the footer:

```tsx
        {/* Add network button — always visible, opens Network Settings */}
        <button
          type="button"
          className="net-btn"
          title="Add network"
          aria-label="Add network"
          onClick={onOpenNetworkSettings}
          style={{ color: 'var(--ink-3)', borderStyle: 'dashed' }}
        >
          +
        </button>

        {/* Account button pinned to the rail footer */}
        <div className="rail-foot">
          <AccountMenu onOpenNetworkSettings={onOpenNetworkSettings} />
        </div>
      </nav>
```

(`.rail-foot { margin-top: auto }` already exists in `styles/app.css`, so this pins to the bottom.)

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/Sidebar.test.tsx`
Expected: PASS.

- [ ] **Step 5: Full client suite + typecheck (nothing regressed)**

Run: `pnpm --filter @bool/client typecheck && pnpm --filter @bool/client test`
Expected: PASS (all green — AppearanceMenu, AccountMenu, Sidebar, and existing tests).

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/components/Sidebar.tsx packages/client/src/components/Sidebar.test.tsx
git commit -m "feat(client): mount AccountMenu in the network-rail footer"
```

---

### Task 5: Ralph loop — visual + a11y + interaction parity gate

**Files:** none (verification only). Save evidence screenshots under `design/shots/`.

Follow the **Ralph Loop** procedure in `2026-07-12-bool-ux-overhaul-INDEX.md` verbatim. Mock target: `design/account-menu.html` (Task 1). Use the `chrome-devtools` and `a11y-debugging` skills. **Exit only when visual ≈ mock AND a11y ✓ AND interaction ✓.**

- [ ] **Step 1: Start the dev server and open the app**

Run: `pnpm --filter @bool/client dev` (Vite, port 5173).
Then via chrome-devtools MCP: `new_page` → `navigate_page` to `http://localhost:5173`. If the app shows the login screen, sign in as the seeded admin (created by WS-2's `/setup`) so `useSession()` has `session.user` — the account button only renders when signed in.

- [ ] **Step 2: Seed deterministic state**

With `evaluate_script`, seed via the WS-0 helper so the rail renders:

```js
window.__bool.seedDemo()
window.__bool.useAppearance.getState().setTheme('a')
window.__bool.useAppearance.getState().setDensity('compact')
```

- [ ] **Step 3: Visual parity (desktop + mobile)**

- `resize_page` to **1440×900**, `take_screenshot` → compare against `design/account-menu.html`: account button pinned to the rail footer showing nick + presence dot.
- `click` the account button, `take_screenshot` → dropdown shows Appearance, Notifications, Invites… (admin), separator, red Sign out — order and grouping matching the mock.
- `resize_page` to **390×844** (mobile), repeat: the rail + account button + open menu remain reachable and legible (desktop+mobile parity).
- Reconcile any spacing/token/state deltas in `AccountMenu.tsx` until it matches.

- [ ] **Step 4: A11y audit (run the `a11y-debugging` skill)**

- **Keyboard reach:** Tab to the account trigger, activate with Enter/Space → menu opens and **focus lands on the first `menuitem`**.
- **Menu semantics:** confirm `role="menu"` named "Account" and each item is `role="menuitem"` (via `take_snapshot`).
- **Arrow nav:** ArrowDown/ArrowUp move between items and wrap.
- **Esc closes** the menu **and focus returns to the trigger** (assert `document.activeElement` via `evaluate_script`).
- **Target size:** trigger ≥ 44px min-height; each menuitem ≥ 24px (measure with `evaluate_script` `getBoundingClientRect()`).
- **Contrast:** 4.5:1 for nick, item labels, and the red "Sign out" across theme `a` and `a-light`.
- **Color-not-alone:** the presence dot has an accessible name ("online" in the trigger's `aria-label`); Sign out has text, not color only.
- Optionally `lighthouse_audit` (accessibility category) → no new violations.

- [ ] **Step 5: Interaction — sign-out ends the session**

- Open the menu, `click` **Sign out**.
- Assert the session ends: the app returns to the login screen (`take_snapshot` shows the LoginForm) and `evaluate_script` reading `window.__bool` / a fresh `useSession()` shows no `user`. This proves `signOut` wired end-to-end.
- Re-open, click **Appearance** → the `AppearanceMenu` dialog opens with Theme/Density/Notifications and **no** sign-out button; Esc restores focus to the trigger.
- Admin-only: with a non-admin session, confirm the **Invites…** item is absent.

- [ ] **Step 6: Save evidence and commit**

Save final screenshots to `design/shots/impl-ws3-desktop.png` and `design/shots/impl-ws3-mobile.png`.

```bash
git add design/shots/impl-ws3-desktop.png design/shots/impl-ws3-mobile.png
git commit -m "test(ws3): Ralph loop evidence — account menu visual + a11y + sign-out interaction"
```

- [ ] **Step 7: Full suite green before hand-off**

Run: `pnpm -r test`
Expected: PASS (client + server + shared all green).

---

## Self-Review

- **Spec coverage:** delivers spec §4 WS-3 and INDEX row WS-3 — persistent account button (nick + presence dot) in the rail footer; accessible dropdown on the WS-0 `Menu` with Appearance / Notifications / Invites… (admin only) / **Sign out** as the primary logout home; buried sign-out removed from `AppearanceMenu`; current user (nick + admin) read from `useSession()`; Ralph acceptance (keyboard-reachable, `role=menu`, Esc closes, focus returns to trigger, sign-out ends session, 24px targets, desktop+mobile parity). ✓
- **WS-0 consumption:** `Menu` is consumed **by name** with the exact INDEX props (`open`, `onClose`, `trigger`, `label`, `children`); items are `<button role="menuitem">`. Focus-restore-to-trigger and Esc are the primitive's responsibility (verified in the Ralph loop). ✓
- **Grounded in source:** `.rail-foot` already exists in `styles/app.css` (margin-top:auto) — reused, not invented. `useSession()`/`signOut` re-exported from `auth-client.ts`; admin flag via `session.user.role === 'admin'` matches server usage in `bootstrap-admin.ts`; nick via `session.user.username` matches `AdminPanel.tsx`. The sign-out button removed is exactly lines 6 + 62–69 of `AppearanceMenu.tsx`. ✓
- **Placeholders:** none — every task has real Vitest + RTL code (Dialog.test.tsx style: `fireEvent`, `screen.getByRole`), exact `pnpm --filter @bool/client test -- <file>` commands, expected output, and commit steps. The one conditional (seeded store field names) is gated behind confirming `store/types.ts`, consistent with WS-0's `dev-seed.ts`. ✓
- **Constraints:** `.js` import extensions throughout; **tokens only** (no hardcoded colors — `--bg-*`/`--ink-*`/`--green`/`--red`/`--line*`/`--radius*`/`--mono`/`--on-accent`); a11y baseline (keyboard, focus restore to trigger, 44px trigger / 36px items ≥ 24px min, color-not-alone presence + sign-out); mock authored first as the Ralph target. ✓
</content>
</invoke>
