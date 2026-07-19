# bool UX Overhaul — Program Roadmap (INDEX)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement each workstream plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn bool from "great colors, everything else rough" into a newcomer-friendly IRC client with real onboarding, prod-grade auth, obvious auto-connect network joining, a world-class channel browser, a discoverable account menu, a full-featured Cmd-K, and mock-parity shell polish — verified by an automated visual + a11y + interaction loop.

**Source spec:** `docs/superpowers/specs/2026-07-12-bool-ux-overhaul-design.md`

**Architecture:** Nine independent workstreams (WS-0…WS-8). WS-0 (shared primitives + the Ralph verification harness) unblocks the UI workstreams; WS-1 (Docker) runs fully in parallel; WS-8 (a11y sweep) runs last. Each workstream is its own plan file and produces working, testable software on its own.

**Tech Stack:** pnpm workspaces · Node ≥20 · ESM · React 19 + TypeScript + Vite + Zustand (client) · Fastify + better-sqlite3 + better-auth + irc-framework (server) · Vitest + React Testing Library + jsdom (unit) · Playwright (e2e) · chrome-devtools MCP + `a11y-debugging` skill (Ralph loop).

---

## Global Constraints

Every task in every workstream plan implicitly includes these. Values are verbatim from the repo/spec.

- **Runtime/tooling:** Node `>=20`; `pnpm` workspaces; ESM everywhere (`"type": "module"`). **Relative imports must use the `.js` extension** (e.g. `import { X } from './x.js'`) — this is the existing convention.
- **Client commands:** unit tests `pnpm --filter @bool/client test`; single file `pnpm --filter @bool/client test -- src/components/Foo.test.tsx`; typecheck `pnpm --filter @bool/client typecheck`; e2e `pnpm --filter @bool/client test:e2e`; dev server `pnpm --filter @bool/client dev` (Vite, port 5173).
- **Server commands:** unit tests `pnpm --filter @bool/server test`; typecheck `pnpm --filter @bool/server typecheck`; build `pnpm --filter @bool/server build`; start `pnpm --filter @bool/server start` (runs `better-auth migrate` then `node dist/index.js`, port 3030).
- **Test style:** Vitest + `@testing-library/react` + jsdom; setup at `packages/client/src/test-setup.ts`; follow the existing pattern in `packages/client/src/components/Dialog.test.tsx` (use `fireEvent`, `screen.getByRole`, `vi.useFakeTimers()` where timers are involved).
- **Styling:** **No hardcoded colors.** Use CSS custom properties from `packages/client/src/styles/tokens.css` (`--bg-*`, `--ink-*`, `--green`, `--line`, `--radius`, density tokens, etc.). Every component must render correctly across all 14 themes and both densities.
- **A11y baseline (all UI):** keyboard-operable; visible focus never obscured; focus trap + restore in overlays; status conveyed by **icon + text, never color alone**; form errors wired via `aria-describedby`; message list uses `role="log"`; min target size 24px (44px on touch); 4.5:1 contrast; honor `prefers-reduced-motion`; don't block paste in auth fields.
- **Persistence:** SQLite only (better-sqlite3). Extend `packages/server/src/schema.ts` idempotently; no new DB engine.
- **Design language:** Direction A "Terminal-Modern" component structure; net-new screens **author a static mock in `/design` first** (see Ralph loop).
- **Process:** TDD (failing test → minimal impl → green → commit); frequent commits; keep the full suite green (`pnpm -r test`).
- **Branch:** all work on `feat/ux-overhaul` (already created).

---

## The Ralph Loop (shared closing gate for every UI workstream)

Every UI workstream ends with this. It is not classic unit-test TDD — it is a visual+a11y+interaction parity loop driven by chrome-devtools MCP against a mock target. **Exit only when all three pass.**

**Prerequisite — a mock target exists.** For screens with an existing mock, use it (`/design/shots/*.png`, `/design/overlay-*.html`). For net-new screens (onboarding, network directory, channel browser, account menu), the workstream's **first task authors a static Direction-A HTML mock** in `/design/` matching the existing mock language (inline CSS using the same token names, dark default + a light toggle). That file is the parity target.

**Seeding (no IRC stack needed):** the client exposes `window.__bool = { useChat, useAppearance }` (see `packages/client/src/main.tsx:21`). Seed deterministic state before screenshotting, e.g. via `mcp__…__evaluate_script`:
```js
const { useChat, useAppearance } = window.__bool
useAppearance.getState().setTheme('a')
useAppearance.getState().setDensity('compact')
useChat.setState({ /* seeded networks/targets/messages fixture */ })
```

**Procedure (run by the executing agent, using the `chrome-devtools` and `a11y-debugging` skills):**
1. Start the client dev server (`pnpm --filter @bool/client dev`); `new_page` → `navigate_page` to `http://localhost:5173`.
2. **Seed** the target state with `evaluate_script` (fixture appropriate to the screen).
3. **Visual:** `resize_page` to desktop (1440×900) then mobile (390×844); `take_screenshot` at each; compare against the mock target. Reconcile layout/spacing/grouping/state deltas.
4. **A11y:** run the `a11y-debugging` skill checks — keyboard-only traversal, focus order + trap + restore, ARIA roles/names, 4.5:1 contrast, 24px/44px targets, reduced-motion. Optionally `lighthouse_audit` for the a11y category.
5. **Interaction:** drive the real flow (`click`, `fill`, `type_text`, `press_key`) end-to-end and assert the expected state change (via `evaluate_script` reading the store, or visible DOM via `take_snapshot`).
6. Any failure → fix in code → repeat from step 1. **Exit only when visual ≈ mock AND a11y ✓ AND interaction ✓.** Save final screenshots to `/design/shots/impl-<workstream>-{desktop,mobile}.png` as evidence and commit.

---

## Workstreams & execution order

| Plan | Depends on | Parallelizable with | Mock target |
|---|---|---|---|
| **WS-0 Foundation** `ws0-foundation.md` | — | WS-1 | — (infra) |
| **WS-1 Docker** `ws1-docker.md` | — | everything | — (run the container) |
| **WS-2 First-run + auth** `ws2-auth.md` | WS-0 | WS-1, WS-4, WS-6, WS-7 | author `/design/onboarding-*.html` |
| **WS-3 Account menu / logout** `ws3-account-menu.md` | WS-0, WS-2 | WS-4, WS-5, WS-6, WS-7 | author `/design/account-menu.html` |
| **WS-4 Network directory / join** `ws4-network-directory.md` | WS-0 | WS-2, WS-6, WS-7 | author `/design/network-directory.html` |
| **WS-5 Channel browser** `ws5-channel-browser.md` | WS-0, WS-4 | WS-3, WS-6, WS-7 | author `/design/channel-browser.html` |
| **WS-6 Cmd-K overhaul** `ws6-command-palette.md` | WS-0 | WS-2, WS-4, WS-7 | `/design/overlay-command-palette.html` (exists) |
| **WS-7 Chat + shell polish** `ws7-shell-polish.md` | WS-0 | WS-2, WS-4, WS-6 | `/design/shots/app-a-dark-compact*.png` |
| **WS-8 A11y + responsive sweep** `ws8-a11y-sweep.md` | WS-0…WS-7 | — | all screens |

**Recommended dispatch:** WS-0 and WS-1 first (parallel). Then fan out WS-2, WS-4, WS-6, WS-7 in parallel; WS-3 after WS-2; WS-5 after WS-4. WS-8 last.

**Spec-coverage map:** onboarding→WS-1+WS-2 · registration→WS-2 · join/auto-connect→WS-4 · channel browser→WS-5 · account menu/logout→WS-3 · cmd-k+shortcuts+cheatsheet→WS-6 · shell/responsive/empty-error states→WS-7 · a11y (WCAG 2.2)→WS-0 primitives + WS-8 sweep · shared primitives→WS-0.
