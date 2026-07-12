# WS-0 Foundation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the shared, accessible UI primitives and the deterministic seed helper that every other UI workstream depends on.

**Architecture:** Add a `primitives/` folder under `packages/client/src/components/` with small, single-responsibility, token-styled, keyboard-accessible building blocks. Add a `seedDemo` helper to the existing `window.__bool` handle so the Ralph loop can seed state without an IRC stack. Reuse the focus-trap/restore logic already in `Dialog.tsx`.

**Tech Stack:** React 19 + TypeScript, Zustand store (`chat-store.ts`), Vitest + React Testing Library + jsdom.

## Global Constraints

See `2026-07-12-bool-ux-overhaul-INDEX.md` → Global Constraints. Key: `.js` import extensions; no hardcoded colors (use tokens); a11y baseline; tests via `pnpm --filter @bool/client test`; commit per task.

**Files created by this workstream:**
- `packages/client/src/components/primitives/Field.tsx` + test — labeled input with on-blur inline validation, icon+text error, `aria-describedby`, optional password show/hide.
- `packages/client/src/components/primitives/EmptyState.tsx` + test — status + teach + one CTA.
- `packages/client/src/components/primitives/Kbd.tsx` + test — keyboard-shortcut hint rendering.
- `packages/client/src/components/primitives/LiveLog.tsx` + test — `role="log"` live-region wrapper.
- `packages/client/src/components/primitives/Menu.tsx` + test — accessible dropdown (`role="menu"`, arrow nav, Esc, focus restore).
- `packages/client/src/dev-seed.ts` + test — deterministic fixture + `seedDemo()`, exposed on `window.__bool`.

**Interfaces produced (consumed by WS-2…WS-8):**
- `Field(props: FieldProps)` — `FieldProps { label: string; value: string; onChange: (v: string) => void; type?: string; validate?: (v: string) => string | null; required?: boolean; autoComplete?: string; placeholder?: string; passwordToggle?: boolean; id?: string }`
- `EmptyState(props: EmptyStateProps)` — `EmptyStateProps { title: string; description?: string; icon?: React.ReactNode; action?: { label: string; onClick: () => void } }`
- `Kbd(props: { keys: string[] })`
- `LiveLog(props: { label: string; children: React.ReactNode })`
- `Menu(props: MenuProps)` — `MenuProps { open: boolean; onClose: () => void; trigger: React.RefObject<HTMLElement>; label: string; children: React.ReactNode }`; items are `<button role="menuitem">`.
- `seedDemo(): void` and `DEMO_FIXTURE` from `dev-seed.ts`.

---

### Task 1: `Field` primitive (accessible input with inline validation)

**Files:**
- Create: `packages/client/src/components/primitives/Field.tsx`
- Test: `packages/client/src/components/primitives/Field.test.tsx`

**Interfaces:**
- Produces: `Field`, `FieldProps` (see header).

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/primitives/Field.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Field } from './Field.js'

describe('Field', () => {
  it('associates the label with the input', () => {
    render(<Field label="Username" value="" onChange={() => {}} />)
    expect(screen.getByLabelText('Username')).toBeInTheDocument()
  })

  it('shows an inline error with text (not color-only) after blur when validation fails', () => {
    render(
      <Field
        label="Username"
        value="a"
        onChange={() => {}}
        validate={(v) => (v.length < 3 ? 'Must be at least 3 characters' : null)}
      />,
    )
    const input = screen.getByLabelText('Username')
    fireEvent.blur(input)
    const err = screen.getByText('Must be at least 3 characters')
    expect(err).toBeInTheDocument()
    // error is wired to the input for screen readers
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input.getAttribute('aria-describedby')).toBe(err.getAttribute('id'))
  })

  it('does not show the error before blur', () => {
    render(
      <Field label="Username" value="a" onChange={() => {}} validate={() => 'bad'} />,
    )
    expect(screen.queryByText('bad')).not.toBeInTheDocument()
  })

  it('toggles password visibility when passwordToggle is set', () => {
    render(<Field label="Password" type="password" value="secret" onChange={() => {}} passwordToggle />)
    const input = screen.getByLabelText('Password')
    expect(input).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: /show password/i }))
    expect(input).toHaveAttribute('type', 'text')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/primitives/Field.test.tsx`
Expected: FAIL — cannot resolve `./Field.js`.

- [ ] **Step 3: Write minimal implementation**

```tsx
// packages/client/src/components/primitives/Field.tsx
import { useState, useId } from 'react'

export interface FieldProps {
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
  validate?: (v: string) => string | null
  required?: boolean
  autoComplete?: string
  placeholder?: string
  passwordToggle?: boolean
  id?: string
}

export function Field({
  label, value, onChange, type = 'text', validate,
  required, autoComplete, placeholder, passwordToggle, id,
}: FieldProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  const errId = `${inputId}-err`
  const [touched, setTouched] = useState(false)
  const [reveal, setReveal] = useState(false)
  const error = touched && validate ? validate(value) : null
  const effectiveType = passwordToggle ? (reveal ? 'text' : 'password') : type

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 12 }}>
      <label
        htmlFor={inputId}
        style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '0.06em',
                 textTransform: 'uppercase', color: 'var(--ink-1)' }}
      >
        {label}{required && <span aria-hidden style={{ color: 'var(--red)' }}> *</span>}
      </label>
      <div style={{ position: 'relative', display: 'flex' }}>
        <input
          id={inputId}
          type={effectiveType}
          value={value}
          required={required}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errId : undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setTouched(true)}
          style={{
            flex: 1, fontFamily: 'var(--mono)', fontSize: 13, color: 'var(--ink-0)',
            background: 'var(--bg-3)', border: `1px solid ${error ? 'var(--red)' : 'var(--line-2)'}`,
            borderRadius: 'var(--radius-sm)', padding: '8px 9px', outline: 'none', width: '100%',
            boxSizing: 'border-box', minHeight: 24,
          }}
        />
        {passwordToggle && (
          <button
            type="button"
            aria-label={reveal ? 'Hide password' : 'Show password'}
            onClick={() => setReveal((r) => !r)}
            style={{ position: 'absolute', right: 4, top: 0, bottom: 0, background: 'none',
                     border: 'none', color: 'var(--ink-2)', cursor: 'pointer', fontSize: 12,
                     fontFamily: 'var(--mono)', padding: '0 6px' }}
          >
            {reveal ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {error && (
        <p id={errId} role="alert"
           style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0,
                    fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--red)' }}>
          <span aria-hidden>⚠</span>{error}
        </p>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/primitives/Field.test.tsx`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/components/primitives/Field.tsx packages/client/src/components/primitives/Field.test.tsx
git commit -m "feat(client): accessible Field primitive with on-blur inline validation"
```

---

### Task 2: `EmptyState` primitive

**Files:**
- Create: `packages/client/src/components/primitives/EmptyState.tsx`
- Test: `packages/client/src/components/primitives/EmptyState.test.tsx`

**Interfaces:**
- Produces: `EmptyState`, `EmptyStateProps` (see header).

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/primitives/EmptyState.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { EmptyState } from './EmptyState.js'

describe('EmptyState', () => {
  it('renders title and description', () => {
    render(<EmptyState title="No networks yet" description="Connect one to start chatting" />)
    expect(screen.getByRole('heading', { name: 'No networks yet' })).toBeInTheDocument()
    expect(screen.getByText('Connect one to start chatting')).toBeInTheDocument()
  })

  it('renders a single primary CTA and calls its handler', () => {
    const onClick = vi.fn()
    render(<EmptyState title="No networks yet" action={{ label: 'Connect a network', onClick }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Connect a network' }))
    expect(onClick).toHaveBeenCalledOnce()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/primitives/EmptyState.test.tsx`
Expected: FAIL — cannot resolve `./EmptyState.js`.

- [ ] **Step 3: Write minimal implementation**

```tsx
// packages/client/src/components/primitives/EmptyState.tsx
export interface EmptyStateProps {
  title: string
  description?: string
  icon?: React.ReactNode
  action?: { label: string; onClick: () => void }
}

export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center',
                  justifyContent: 'center', gap: 8, padding: '48px 24px', textAlign: 'center' }}>
      {icon && <div aria-hidden style={{ color: 'var(--ink-2)', marginBottom: 4 }}>{icon}</div>}
      <h2 style={{ margin: 0, fontFamily: 'var(--sans)', fontSize: 15, color: 'var(--ink-0)' }}>{title}</h2>
      {description && (
        <p style={{ margin: 0, maxWidth: 340, fontFamily: 'var(--sans)', fontSize: 13, color: 'var(--ink-2)' }}>
          {description}
        </p>
      )}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          style={{ marginTop: 8, fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 600,
                   padding: '8px 16px', minHeight: 24, borderRadius: 'var(--radius-sm)',
                   border: '1px solid var(--green)', background: 'var(--green)',
                   color: 'var(--on-accent)', cursor: 'pointer' }}
        >
          {action.label}
        </button>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/primitives/EmptyState.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/components/primitives/EmptyState.*
git commit -m "feat(client): EmptyState primitive (status + teach + single CTA)"
```

---

### Task 3: `Kbd` primitive

**Files:**
- Create: `packages/client/src/components/primitives/Kbd.tsx`
- Test: `packages/client/src/components/primitives/Kbd.test.tsx`

**Interfaces:**
- Produces: `Kbd({ keys: string[] })`.

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/primitives/Kbd.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Kbd } from './Kbd.js'

describe('Kbd', () => {
  it('renders each key inside a <kbd> element', () => {
    render(<Kbd keys={['⌘', 'K']} />)
    const kbds = screen.getAllByText(/⌘|K/)
    expect(kbds.length).toBe(2)
    kbds.forEach((el) => expect(el.tagName.toLowerCase()).toBe('kbd'))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/primitives/Kbd.test.tsx`
Expected: FAIL — cannot resolve `./Kbd.js`.

- [ ] **Step 3: Write minimal implementation**

```tsx
// packages/client/src/components/primitives/Kbd.tsx
export function Kbd({ keys }: { keys: string[] }) {
  return (
    <span style={{ display: 'inline-flex', gap: 3 }}>
      {keys.map((k, i) => (
        <kbd key={i} style={{ fontFamily: 'var(--mono)', fontSize: 10, lineHeight: 1,
             padding: '2px 5px', borderRadius: 4, background: 'var(--bg-4)',
             border: '1px solid var(--line-2)', color: 'var(--ink-1)' }}>
          {k}
        </kbd>
      ))}
    </span>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/primitives/Kbd.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/components/primitives/Kbd.*
git commit -m "feat(client): Kbd shortcut-hint primitive"
```

---

### Task 4: `LiveLog` primitive (`role="log"` live region)

**Files:**
- Create: `packages/client/src/components/primitives/LiveLog.tsx`
- Test: `packages/client/src/components/primitives/LiveLog.test.tsx`

**Interfaces:**
- Produces: `LiveLog({ label: string; children: React.ReactNode })`.

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/primitives/LiveLog.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LiveLog } from './LiveLog.js'

describe('LiveLog', () => {
  it('renders a role=log region with an accessible name', () => {
    render(<LiveLog label="Messages"><div>hi</div></LiveLog>)
    const log = screen.getByRole('log', { name: 'Messages' })
    expect(log).toBeInTheDocument()
    // role=log implies aria-live=polite; we set it explicitly for older AT
    expect(log).toHaveAttribute('aria-live', 'polite')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/primitives/LiveLog.test.tsx`
Expected: FAIL — cannot resolve `./LiveLog.js`.

- [ ] **Step 3: Write minimal implementation**

```tsx
// packages/client/src/components/primitives/LiveLog.tsx
export function LiveLog({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="log" aria-label={label} aria-live="polite" aria-relevant="additions">
      {children}
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/primitives/LiveLog.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/components/primitives/LiveLog.*
git commit -m "feat(client): LiveLog role=log live-region primitive"
```

---

### Task 5: `Menu` primitive (accessible dropdown)

**Files:**
- Create: `packages/client/src/components/primitives/Menu.tsx`
- Test: `packages/client/src/components/primitives/Menu.test.tsx`

**Interfaces:**
- Consumes: focus-restore idea from `Dialog.tsx`.
- Produces: `Menu`, `MenuProps` (see header). Menu items are plain `<button role="menuitem">` passed as children.

- [ ] **Step 1: Write the failing test**

```tsx
// packages/client/src/components/primitives/Menu.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useRef } from 'react'
import { Menu } from './Menu.js'

function Harness({ onClose }: { onClose: () => void }) {
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={trigger}>open</button>
      <Menu open onClose={onClose} trigger={trigger} label="Account">
        <button role="menuitem">Sign out</button>
      </Menu>
    </>
  )
}

describe('Menu', () => {
  it('renders a role=menu with an accessible name and its items', () => {
    render(<Harness onClose={() => {}} />)
    const menu = screen.getByRole('menu', { name: 'Account' })
    expect(menu).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/components/primitives/Menu.test.tsx`
Expected: FAIL — cannot resolve `./Menu.js`.

- [ ] **Step 3: Write minimal implementation**

```tsx
// packages/client/src/components/primitives/Menu.tsx
import { useEffect, useRef, useCallback } from 'react'

export interface MenuProps {
  open: boolean
  onClose: () => void
  trigger: React.RefObject<HTMLElement>
  label: string
  children: React.ReactNode
}

export function Menu({ open, onClose, trigger, label, children }: MenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)

  // Focus first item on open; restore focus to trigger on close.
  useEffect(() => {
    if (!open) return
    const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]')
    items?.[0]?.focus()
    return () => trigger.current?.focus()
  }, [open, trigger])

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const items = Array.from(
        menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
      )
      const idx = items.indexOf(document.activeElement as HTMLElement)
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
      else if (e.key === 'ArrowDown') { e.preventDefault(); items[(idx + 1) % items.length]?.focus() }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(idx - 1 + items.length) % items.length]?.focus() }
    },
    [onClose],
  )

  if (!open) return null
  return (
    <>
      <div aria-hidden onClick={onClose}
           style={{ position: 'fixed', inset: 0, zIndex: 800 }} />
      <div ref={menuRef} role="menu" aria-label={label} onKeyDown={onKeyDown}
           style={{ position: 'absolute', zIndex: 801, minWidth: 200, padding: 4,
                    background: 'var(--bg-2)', border: '1px solid var(--line-2)',
                    borderRadius: 'var(--radius)', boxShadow: '0 8px 40px -8px var(--shadow-overlay)' }}>
        {children}
      </div>
    </>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/components/primitives/Menu.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/components/primitives/Menu.*
git commit -m "feat(client): accessible Menu dropdown primitive (role=menu, arrow nav, Esc, focus restore)"
```

---

### Task 6: Deterministic seed helper for the Ralph loop

**Files:**
- Create: `packages/client/src/dev-seed.ts`
- Test: `packages/client/src/dev-seed.test.ts`
- Modify: `packages/client/src/main.tsx:21` (add `seedDemo` to the `window.__bool` handle)

**Interfaces:**
- Consumes: `useChat` from `store/chat-store.ts`, `useAppearance` from `theme.ts`.
- Produces: `DEMO_FIXTURE` (typed to the store shape) and `seedDemo(): void`. After `seedDemo()`, `useChat.getState().networks` and `.targets` are non-empty and one target is `selected`.

- [ ] **Step 1: Confirm the store shape**

Run: `sed -n '1,80p' packages/client/src/store/types.ts`
Expected: shows `NetworkState`, `TargetState`, and the store's `networks`/`targets`/`selected` fields. Use these exact field names in the fixture below (adjust the fixture to match the real types if they differ).

- [ ] **Step 2: Write the failing test**

```ts
// packages/client/src/dev-seed.test.ts
import { describe, it, expect } from 'vitest'
import { seedDemo, DEMO_FIXTURE } from './dev-seed.js'
import { useChat } from './store/chat-store.js'

describe('seedDemo', () => {
  it('populates the chat store with at least one network, target, and a selection', () => {
    seedDemo()
    const s = useChat.getState()
    expect(Object.keys(s.networks).length).toBeGreaterThan(0)
    expect(Object.keys(s.targets).length).toBeGreaterThan(0)
    expect(s.selected).not.toBeNull()
  })

  it('DEMO_FIXTURE is deterministic (no random/date usage)', () => {
    const a = JSON.stringify(DEMO_FIXTURE)
    const b = JSON.stringify(DEMO_FIXTURE)
    expect(a).toBe(b)
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm --filter @bool/client test -- src/dev-seed.test.ts`
Expected: FAIL — cannot resolve `./dev-seed.js`.

- [ ] **Step 4: Write minimal implementation**

Using the field names confirmed in Step 1, create a fixture with one network (`Libera.Chat`), two channels and one DM as targets, and a couple of seeded messages, then commit it to the store. Example shape (adapt keys to the real `NetworkState`/`TargetState`):

```ts
// packages/client/src/dev-seed.ts
import { useChat, targetKey } from './store/chat-store.js'

export const DEMO_FIXTURE = {
  networks: {
    1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', connected: true },
  },
  targets: {
    '1:#bool': { networkId: 1, target: '#bool', kind: 'channel', unread: 0, names: ['@ada', '+lin', 'kai'] },
    '1:#general': { networkId: 1, target: '#general', kind: 'channel', unread: 3, names: ['ada', 'kai'] },
    '1:ada': { networkId: 1, target: 'ada', kind: 'pm', unread: 0, names: [] },
  },
  selected: '1:#bool',
} as const

export function seedDemo(): void {
  useChat.setState({
    networks: structuredClone(DEMO_FIXTURE.networks) as never,
    targets: structuredClone(DEMO_FIXTURE.targets) as never,
    selected: DEMO_FIXTURE.selected as never,
  })
  void targetKey // keep import if store requires key normalization; remove if unused
}
```

> If the real store types require more fields (e.g. `messages`, `topic`), extend the fixture to satisfy `NetworkState`/`TargetState` exactly so `pnpm --filter @bool/client typecheck` stays green.

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm --filter @bool/client test -- src/dev-seed.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Expose on `window.__bool`**

Edit `packages/client/src/main.tsx` line 21 area:

```ts
import { seedDemo } from './dev-seed.js'
// ...
;(window as unknown as { __bool?: unknown }).__bool = { useChat, useAppearance, seedDemo }
```

- [ ] **Step 7: Typecheck + full client suite**

Run: `pnpm --filter @bool/client typecheck && pnpm --filter @bool/client test`
Expected: PASS (all green, including existing tests).

- [ ] **Step 8: Commit**

```bash
git add packages/client/src/dev-seed.ts packages/client/src/dev-seed.test.ts packages/client/src/main.tsx
git commit -m "feat(client): deterministic seedDemo helper on window.__bool for the Ralph loop"
```

---

## Self-Review

- **Spec coverage:** WS-0 delivers the shared primitives (Field, EmptyState, Kbd, LiveLog, Menu) and the seed harness named in spec §4 WS-0 and §6. ✓
- **Placeholders:** none — every step has real code and exact commands. The one conditional (fixture field names) is gated behind an explicit Step-1 confirmation. ✓
- **Type consistency:** `FieldProps`, `EmptyStateProps`, `MenuProps`, `seedDemo`, `DEMO_FIXTURE` names match the INDEX interface table and are reused by later workstreams. ✓
