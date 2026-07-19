# bool — UX Overhaul Design Spec

**Date:** 2026-07-12
**Status:** Draft for approval
**North star:** _the user-friendly IRC client — bringing IRC to everyone._

---

## 0. Framing

bool's color/theme system (14 themes, density tokens, swatch cards) is already excellent. The
`/design` study (Directions A/B/C/Shimmer + Cmd-K & Search overlays + 27 reference screenshots)
is a strong, high-fidelity target. **Everything between those two — onboarding, registration,
joining a network, channel browsing, the account menu, and general shell polish — lags far
behind.** This spec closes that gap.

**Audience:** newcomers first. bool is designed to make IRC approachable for people who have never
used it — the default experience optimizes for that. Longtime IRC users are welcome and well served:
a one-click terminal theme and full keyboard/command depth are there for anyone who wants them. The
distinction is about the *default posture*, not about excluding anyone.

**Locked product decisions (from brainstorming):**

| Decision        | Choice                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| Auth model      | First-run admin setup → invite-only afterward                                                                     |
| Join a server   | Curated network **directory + auto-connect**, advanced/custom path behind it                                      |
| Layout language | Direction A "Terminal-Modern" as the component/structure language; all 14 themes swappable                        |
| Default face    | **No single default** — onboarding "pick your vibe" step (Friendly/Aurora · Terminal · Editorial), saved per user |
| Docker          | **Single container, embedded SQLite, one volume** → `docker compose up`                                           |
| Verification    | Every UI workstream closes with the **Ralph loop**: visual parity + a11y + real interaction                       |
| v1 scope        | 7 core asks + responsive/mobile + empty/loading/error states + shortcut cheatsheet                                |

---

## 1. Competitive study → design principles

Derived from a deep-research pass (6 angles, 28 sources, 24 claims verified 3-0 via adversarial
voting). Each principle below is backed by a verified claim; sources cited inline.

### 1.1 Onboarding

- **The Lounge's fatal miss (verified):** no in-app first-run admin/registration — the operator
  edits a config file. We beat exactly this.
- **Zulip's win (verified):** automated install → **web-based** admin/org creation as discrete
  steps. [zulip.readthedocs.io/en/stable/production/install.html]
- **Principle: wizard, never CLI.** The first user never edits a config file. `docker compose up`
  → browser → guided `/setup` creates the admin.

### 1.2 Registration & sign-in

- **Inline validation on blur**, not only on submit. [nngroup.com/articles/errors-forms-design-guidelines, smashingmagazine.com/2022/09/inline-validation-web-forms-ux]
- **Never signal errors by color alone** — icon + text (WCAG 1.4.1 Use of Color). [nngroup]
- **Error message adjacent to its field**, wired via `aria-describedby`. [reform.app/blog/accessible-form-validation-best-practices]
- Production-grade feel: branded card, single column, real `<label>`s (not placeholder-only),
  show/hide password, visible password rules, **allow paste / password managers** (WCAG 2.2 §3.3.8).

### 1.3 Joining a network

- **Pick the network first, then capture identity (verified):** Matrix forces homeserver selection
  before registration; MXID = `user@homeserver` — the direct analog of IRC `nick@network`.
  [docs.element.io, joinmatrix.org/guide]
- **Curated directory is the front door** with search; **bare names resolve gracefully**
  (Element resolves a bare server name). [github.com/vector-im/element-web/issues/15891]
- **Auto-connect on selection.** Host/port/TLS/SASL is the _advanced_ path, never the entrance.

### 1.4 Command palette (Cmd-K)

- Build the input as an **ARIA combobox**: `role=combobox`, `aria-expanded`, `aria-controls`,
  `aria-activedescendant`; **focus stays in the input** while arrows move a virtual highlight.
  [w3.org/WAI/ARIA/apg/patterns/combobox]
- **Teach shortcuts inline** on each action row. [blog.superhuman.com/how-to-build-a-remarkable-command-palette]
- Our scope chips are currently decorative — **make them filter**. Add the full IRC command set.

### 1.5 Channel browser

- **Rank by more than name** — activity/membership/relevance (verified). [slack.com/blog/productivity/introducing-channel-search-for-slack]
- **Filter by type; preview topic + member count before joining; join from results** (verified).

### 1.6 Empty states

- Communicate system status, **teach**, and offer **one primary CTA** (verified).
  [nngroup.com/articles/empty-state-interface-design] — e.g. "No networks yet → Connect one."

### 1.7 Accessibility (WCAG 2.2)

- Message list = **`role=log`** (implicit `aria-live=polite`) so new messages are announced by
  screen readers (verified). [developer.mozilla.org/.../ARIA/Guides/Live_regions, w3.org/WAI/WCAG21/Techniques/aria/ARIA23]
- **Focus trap + focus restore** in every modal/palette (we already have `useFocusRestore` — extend it everywhere).
- WCAG 2.2 additions to honor: **2.5.8 Target Size (24px min), 2.4.11 Focus Not Obscured,
  3.3.8 Accessible Authentication (don't block paste)**. [w3.org/WAI/standards-guidelines/wcag/new-in-22]
- 4.5:1 contrast (1.4.3); honor `prefers-reduced-motion`.

---

## 2. Current-state gaps (evidence)

| Area         | File                                                                      | Gap                                                                                                     |
| ------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Registration | `packages/client/src/LoginForm.tsx`                                       | Unstyled raw `<form>`, no card/branding, submit-only validation, no invite/first-run concept            |
| Onboarding   | —                                                                         | None. No Dockerfile/compose. First user must manually add a network                                     |
| Join network | `packages/client/src/components/NetworkSettings.tsx`                      | Raw host/port/SASL form behind a "+" — no directory, no auto-connect                                    |
| Channel list | `packages/client/src/components/Sidebar.tsx`                              | Status buffer jammed into a "Server" group; **no channel browser**, only a tiny inline `#channel` input |
| Logout       | `packages/client/src/components/AppearanceMenu.tsx`, `CommandPalette.tsx` | Buried; no discoverable account menu ("we have no logout lol")                                          |
| Cmd-K        | `packages/client/src/components/CommandPalette.tsx`                       | Scope chips decorative; missing most IRC commands; not an ARIA combobox                                 |
| Shell polish | `MainPane/MessageList/MemberList`                                         | Behind Direction-A mock parity; no responsive, empty, or error states                                   |

**Backend facts (relevant):** pnpm monorepo; Fastify server on `:3030` **already serves the built
client statically**; **SQLite via better-sqlite3** (single file `BOOL_DB`, auto-migrates on start);
`irc-framework` for connections; network creds in DB (`networks` table); env: `BETTER_AUTH_SECRET`
(required), `BETTER_AUTH_URL`, `BOOL_DB`, `PORT`, `HOST`, `BOOL_TRUSTED_ORIGINS`, `BOOL_ADMIN_IDS`,
`BOOL_MEDIA_DIR`, `BOOL_VAPID_*`. Admin plugin already wired in Better Auth. `bootstrap-admin.ts`
exists.

---

## 3. Approach

**Incremental workstreams, not a big-bang rewrite.** Each workstream owns a slice of the gap, is
independently shippable, is executed by an **unsupervised agent**, and closes with the **Ralph
loop**. A monolithic UI rewrite is rejected: it can't be verified incrementally, parallelized, or
reviewed.

### 3.1 The Ralph loop (mock ↔ implementation)

Every UI workstream ends here. **Strict gate — all three must pass to exit:**

1. **Seed** the client with realistic state via `window.__bool` (no IRC stack needed — per the
   project's visual-verify approach).
2. **Visual:** chrome-devtools MCP → `take_screenshot` at desktop **and** mobile viewports →
   diff against the workstream's mock target. Reconcile layout/spacing/state deltas.
3. **A11y:** run the a11y audit (keyboard nav, focus order/trap/restore, ARIA roles, 4.5:1
   contrast, 24px targets, reduced motion).
4. **Interaction:** drive the real flow with clicks/typing/keys end-to-end and assert it works.
5. Any failure → fix → repeat. Exit only when visual ≈ mock **and** a11y ✓ **and** interaction ✓.

### 3.2 Mocks are the parity target — author them first where missing

Existing mocks cover chat view + Cmd-K + search only. **Onboarding, network directory, channel
browser, and account menu have no mock.** Each such workstream **first authors a static Direction-A
HTML mock** in `/design` (matching the existing mock language and token system), which becomes its
Ralph target. **No mock → no loop.**

---

## 4. Workstreams

Each workstream lists: **Goal · Deliverables · Files · Mock target · Ralph acceptance.**

### WS-0 — Foundation (shared primitives + Ralph harness)

- **Goal:** the reusable pieces every other workstream depends on.
- **Deliverables:**
  - Ralph harness: a repeatable seed→screenshot→diff→a11y→interact procedure + seed fixtures on `window.__bool`.
  - Shared primitives: `Modal` (focus trap + restore, `role=dialog`, `aria-modal`, Esc), `Field`
    (label + inline on-blur validation + `aria-describedby` error, icon+text), `EmptyState`
    (status + teach + one CTA), `Kbd`, a `role=log` live-region announcer wrapper, and the
    account-menu shell.
- **Files:** new `packages/client/src/components/primitives/*`; extend existing `Dialog.tsx`/`useFocusRestore`.
- **Mock target:** — (infra)
- **Ralph acceptance:** primitives pass a11y in isolation (focus trap, aria wiring, contrast, target size).

### WS-1 — Docker onboarding

- **Goal:** `docker compose up` → live in minutes, zero external deps.
- **Deliverables:** multi-stage `Dockerfile` (pnpm build → runtime), `docker-compose.yml` (single
  service, one named volume for `/data` = SQLite + media), auto-generate `BETTER_AUTH_SECRET` on
  first boot if unset, `HEALTHCHECK`, `.env.example`, README quickstart. Client is served by the
  server (already true), so one port.
- **Files:** new `Dockerfile`, `docker-compose.yml`, `.dockerignore`; `packages/server` start path
  for secret gen + data dir; root README section.
- **Mock target:** — (infra; verify by actually running the container)
- **Ralph acceptance (adapted):** fresh `docker compose up` on a clean volume boots, serves the
  client, reaches the `/setup` screen; restart persists data.

### WS-2 — First-run setup + auth screens

- **Goal:** prod-grade first contact; first user becomes admin; invite-only afterward.
- **Deliverables:** `/setup` wizard shown when zero users exist (create admin account); redesigned
  sign-in/register **card** (branded, single column, real labels, inline on-blur validation,
  icon+text errors, show/hide password, visible rules, paste allowed); **invite-code** register
  path; **pick-your-vibe theme step** (Friendly/Aurora · Terminal · Editorial live previews, saved).
- **Files:** rewrite `LoginForm.tsx`; new `SetupWizard.tsx`, `OnboardingThemeStep.tsx`; server:
  first-run detection + invite issuance/validation (extend `bootstrap-admin.ts`, auth routes).
- **Mock target:** author `/design/onboarding-*.html` (Direction A).
- **Ralph acceptance:** zero-user → setup → admin created → lands in app; invalid inputs show
  adjacent icon+text errors; keyboard-only completes the flow; theme choice persists.

### WS-3 — Account menu / logout

- **Goal:** kill "we have no logout"; make account actions obvious.
- **Deliverables:** persistent account button (nick + presence) in the sidebar/rail footer →
  dropdown menu: appearance, notifications, invites (admin only), **Sign out**. Move the
  buried sign-out here as the primary home.
- **Files:** new `AccountMenu.tsx`; wire into `Sidebar.tsx`/`AppShell.tsx`; reuse `Modal`/menu primitive.
- **Mock target:** author `/design/account-menu.html`.
- **Ralph acceptance:** menu reachable by keyboard, `role=menu` semantics, focus returns on close,
  sign-out ends session; 24px targets.

### WS-4 — Network directory / join-a-server

- **Goal:** joining is obvious and auto-connects.
- **Deliverables:** curated network **directory** (Libera.Chat, OFTC, EFNet, Undernet, Rizon,
  QuakeNet, DALnet, Snoonet — id, description, host, TLS port, logo/mark) with search; select →
  capture nick → **auto-connect**; **advanced/custom server** path (the current host/port/SASL form,
  relocated behind "Advanced"). Becomes the primary "add network" entry point.
- **Files:** new `NetworkDirectory.tsx` + a networks catalog (`network-catalog.ts`); refactor
  `NetworkSettings.tsx` into the advanced path; wire into onboarding and the rail "+".
- **Mock target:** author `/design/network-directory.html`.
- **Ralph acceptance:** pick → nick → connect happens automatically; search filters; advanced path
  still works; empty state ("No networks yet") teaches + CTA; keyboard-complete.

### WS-5 — Channel browser

- **Goal:** world-class, searchable channel directory; end the "Server" group cram.
- **Deliverables:** channel browser backed by `/LIST`: searchable/sortable list with **topic +
  member count**, filter, **preview before join**, **join from results**, empty/loading states.
  Remove the status buffer from the channel list (relocate to the network/account area).
- **Files:** new `ChannelBrowser.tsx`; server `/LIST` plumbing if missing; refactor `Sidebar.tsx`
  to drop the "Server" group.
- **Mock target:** author `/design/channel-browser.html`.
- **Ralph acceptance:** open browser → search/sort → preview → join updates sidebar; large lists
  virtualize; loading + empty states present; keyboard-complete; `role`/labels correct.

### WS-6 — Cmd-K overhaul

- **Goal:** the palette is the keyboard home for everything, with **all IRC shortcuts**.
- **Deliverables:** make scope chips **actually filter** (All/Channels/People/Actions/Commands);
  rebuild input as an **ARIA combobox** (`aria-activedescendant`, focus stays in input); add the
  full IRC command set (`/join /part /msg /me /nick /topic /whois /kick /ban /unban /mode /query
/notice /away /back /invite /list /names /op /deop /voice /devoice …`) with inline argument hints;
  **inline shortcut teaching**; a **`?` cheatsheet overlay** listing every shortcut.
- **Files:** rewrite `CommandPalette.tsx`; new `ShortcutCheatsheet.tsx`; extend `commands.ts`.
- **Mock target:** `/design/overlay-command-palette.html` (exists).
- **Ralph acceptance:** chips filter results; combobox a11y verified; every command runnable;
  `?` opens cheatsheet; shortcuts shown inline.

### WS-7 — Chat view + shell polish

- **Goal:** bring the running shell to Direction-A mock parity + make it responsive.
- **Deliverables:** `MainPane`/`MessageList`/`Sidebar`/`MemberList` to mock parity (grouping,
  timestamp gutter, states); **responsive** collapsible rail/member-list with a mobile drawer +
  44px touch targets; **empty/loading/error states** throughout; message list as `role=log`.
- **Files:** `MainPane.tsx`, `MessageList.tsx`, `MessageRow.tsx`, `Sidebar.tsx`, `MemberList.tsx`,
  `styles/app.css`.
- **Mock target:** `/design/shots/app-a-dark-compact*.png`, `app-media.png`, `app-rich-features.png`.
- **Ralph acceptance:** desktop parity vs mock; narrow viewport collapses cleanly; empty/loading/
  error states present; `role=log` announces new messages.

### WS-8 — A11y + responsive sweep (cross-cutting, last)

- **Goal:** one strict pass over everything.
- **Deliverables:** WCAG 2.2 sweep across all screens (focus order/obscured, target size, contrast,
  reduced motion, live regions, accessible auth); fix stragglers; document a shortcut/a11y matrix.
- **Files:** cross-cutting.
- **Ralph acceptance:** every screen passes the strict visual + a11y + interaction gate at desktop
  and mobile.

---

## 5. Sequencing & dependencies

```
WS-0 Foundation ──┬── WS-2 First-run/auth ── WS-3 Account menu
                  ├── WS-4 Network directory ── WS-5 Channel browser
                  ├── WS-6 Cmd-K
                  └── WS-7 Chat/shell polish
WS-1 Docker (fully parallel, no UI dep)
WS-8 A11y sweep (after all UI workstreams)
```

- **WS-0 first** (shared primitives + Ralph harness gate everything).
- **WS-1** runs fully in parallel (infra).
- WS-2→WS-3 and WS-4→WS-5 are short chains; WS-6 and WS-7 are independent. Several agents can run
  concurrently once WS-0 lands.
- **WS-8 last.**

---

## 6. Cross-cutting requirements

- **A11y baseline (all screens):** keyboard-operable; visible focus never obscured; focus trap +
  restore in overlays; icon+text (never color-only) status; `aria-describedby` errors; `role=log`
  message list; 24px min targets (44px on touch); 4.5:1 contrast; `prefers-reduced-motion` honored;
  paste allowed in auth.
- **Theming:** everything must work across all 14 themes + both densities (token-driven, no hardcoded
  colors). Inline-styled components (e.g. `NetworkSettings`) should move to token classes as touched.
- **No new backend DB engine:** stay on SQLite; extend schema only as needed (invites, `/LIST` cache).
- **Tests:** keep the suite green (server/client/shared); add tests per workstream.

---

## 7. Out of scope (v1)

- Federation/multi-tenant hosting; billing; mobile native apps (PWA already exists); voice/video;
  message editing/threads beyond what exists; unrelated refactors; power-user-only features that
  don't serve the newcomer-first default.

---

## 8. Open questions (non-blocking; sensible defaults chosen)

1. Curated network list — the 8 above are a starting set; final list confirmable at implementation.
2. Presence/away semantics surfaced in the account menu — minimal for v1.
3. Whether `/LIST` results are cached server-side (perf) or fetched live — decide in WS-5 by network size.
