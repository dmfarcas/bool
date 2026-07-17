# Cold-Start Deep Audit — 2026-07-17

**Question asked:** "Is it Slack-level user friendliness, or are we iterating on a piece of shit?"

**Method:** True cold start on the shipping path. Fresh `docker compose up` (clean volume),
fresh browser profile, real signup, real TLS connection to Libera.Chat as `booldan717`,
real channels (`##bool-audit` created, `#python` at 1,432 members), a second scripted IRC
client (`boolprobe717`) to test two-sided messaging, a container restart mid-session, and
a mobile viewport pass. Branch `feat/ux-overhaul` @ 09a1ca8. Evidence: `design/shots/audit/`.

**Verdict: neither.** The front half of the funnel (setup wizard → network directory →
first message) is genuinely close to Slack-grade, and the chat surface under real traffic
is solid. But the *daily-driver spine* — DMs, reconnect, session persistence, mobile — is
broken in ways that no amount of palette/theme/a11y polish addresses. The deeper problem
is process: multiple features are "done, tests green" but wired to nothing. The tests
verified modules; nobody verified the product. This audit was, as far as the evidence
shows, the first time bool was ever used for a real conversation.

---

## BOUNCE — a newcomer or self-hoster quits here

### B1. Incoming DMs are conversations with yourself
`boolprobe717` sent a PM → bool created the DM thread keyed to **our own nick**
(`1:booldan717`), sidebar row says your own name, and replying sends `PRIVMSG booldan717`
— **to yourself**. Libera echoes it back into the same thread so it even *looks* delivered.
The other person never receives anything; no error anywhere. Root cause: inbound PMs key
the target by `PRIVMSG` target (the recipient) instead of the sender when target == own
nick. Survived 500+ tests because fixtures always seed DM targets pre-keyed by
counterparty. **DMs with anyone new are fundamentally broken.** (shot 07)

### B2. The client never reconnects — and the banner lies about it
`docker compose restart` → banner "⟳ Connection lost — reconnecting…" forever.
`ws-client.ts` contains **zero retry logic** (one `new WebSocket`, close fires once, done).
Server was back in ~2s; client stayed dead 60s+ until manual refresh. Every deploy or
blip kills every session. The banner promises retries that do not exist.

### B3. A server restart erases the user's world (the IRCCloud value prop)
After restart + manual refresh: session survives, but Libera shows disconnected, **CHANNELS
0, no DMs, no history** — back to the zero-state (shot 09). Server does not resume IRC
connections on boot; client never rehydrates joined channels or history (rows exist in
SQLite; nothing loads them). bool's pitch — "your IRC session persists" — is absent as
experienced. IRCCloud exists *because* of this one feature.

### B4. Mobile layout is unusable
At 390×844 the grid collapses to a vertical stack: rail on top, full sidebar mid-screen,
conversation squeezed into the bottom ~25% (shot 08). A drawer mechanism exists in code;
this is what renders. For "IRC for the masses," mobile is the masses.

### B5. `docker compose up` was broken (fixed in-audit)
The documented install path failed to build: Dockerfile installs deps for
client/server/shared only, but `COPY . .` brings `packages/desktop` (added in milestone 8)
and `pnpm -r build` dies on the Electron package. The WS-1 ledger warning "DOCKER RUNTIME
UNVERIFIED" was never cashed. Fix applied: `pnpm --filter '!@bool/desktop' -r build`.
Second failure behind it: a real TS error (see B6) — meaning **the branch didn't compile
for production** while its test suite was green.

### B6. Five slash commands are lies, end-to-end (partially fixed in-audit)
WS-6 added `/notice /away /back /invite /names` to the parser, store, and palette — and:
- **Composer never dispatched them** (missing switch cases; also the TS2366 breaking the
  build). Typing `/away brb` cleared… nothing, silently. *Fixed in-audit; 364/364 green.*
- **The server has no `user:away` / `user:invite` / `chan:names` cases** — messages
  validate, travel, and vanish. Verified live: `/away grabbing coffee` → input clears
  like success, nothing sent to Libera, no away state anywhere. *Still broken.*
- **`chat:send` ignores the `notice` flag** → `/notice` sends a regular PRIVMSG — wrong
  semantics, worse than dropping. *Still broken.*
The Cmd-K palette proudly teaches all of these.

### B7. The zero-state gives instructions that cannot be followed
First paint after signup: "Pick a channel to start chatting — choose from the sidebar"
while the sidebar says **"No network connected"** and is empty (shot 02). The only true
next step is an unlabeled 24px `+` in the rail. ⌘K (which the copy recommends) offers
**40 items — 14 theme switchers, zero "Add network"** (shot 03). The WS-4 directory is
good, but nothing routes a newcomer to it.

## FRICTION — they grumble and maybe survive

- **F1. Joining doesn't open the channel.** Both the sidebar join box and `/join #python`
  add the channel but leave you staring at the old pane. Slack/IRCCloud switch you.
- **F2. Mentions are not a signal.** The probe's mention produced the same gray badge as
  any unread. No distinct mention badge, no tab-title `(2)`, `document.title` never
  changes. In Slack the mention is *the* product.
- **F3. Ident noise counts as unreads.** The first badge a newcomer ever sees is "4" on
  the rail; clicking finds `*** Checking Ident`. Server-notice targets should not badge.
- **F4. Connecting is invisible.** After the (good) directory flow, the dialog closes
  instantly with no connecting/registered feedback anywhere; MOTD is dropped entirely
  (only privmsg/notice forwarded). Works silently — or would fail silently.
- **F5. "Join a channel" is a blank prompt.** No popular-channel suggestions, no /list
  browser (pending WS-5 — this audit confirms it matters, *after* the spine is fixed).
- **F6. Link previews never observably fire.** CORRECTION (post-audit): `fetchPreview`
  IS wired (`irc/manager.ts` calls it on every URL-bearing `chat:msg`) — the initial
  "imported by nothing" claim was a faulty grep (missed `src/irc/`). The observable fact
  stands: a GitHub URL produced no preview (`previews: {}` client-side), and every failure
  path is a silent `.catch(() => {})` — fetch error, `ok:false`, or a `preview:result`
  schema mismatch dropped by `parseServerMessage` would all look identical. Needs
  observability + a real fix.
- **F7. Busy-channel entry is a void.** Joining #python: one line at the bottom of a black
  page, no "IRC has no history before you joined" explainer — reads as broken (shot 06).
- **F8. Topic overlaps the channel title** in the header (`# python` + "Anything Python…"
  render on top of each other; shot 06).

## POLISH

- `##channel` renders as `# #bool-audit` (double-hash split looks like a typo).
- Permanent `+` reaction chip under every message — vertical noise at IRC message density.
- Palette `aria-activedescendant` is null on open while a row is visually highlighted.
- "Connection: open" header chip is dev-speak (and refers to the WS, not IRC — misleading
  next to a disconnected network).
- "NICK" label with no explanation of visibility/collision; asks for EMAIL at setup with
  no mail capability behind it.
- Stale first-boot log tells the operator to hand-run SQL for admin — the bootstrap is
  actually automatic (WS-2); the log predates it.

## What is genuinely good (verified, not vibes)

- **Setup wizard**: one card, zero jargon, friendly copy, instant signup → app (shot 01).
- **Network directory** (WS-4): curated picker with plain-English descriptions; the
  "Advanced/custom" split is exactly right (shot 04).
- **The chat surface under real load**: #python at 1,432 members renders smoothly —
  grouping, timestamps, nick colors, ops sections; real TLS IRC with echo-message works;
  unread badge *propagation* works (channel → section → rail).
- **First message worked**, over real Libera, ~90s from signup when you know the path.

## Process findings (why the holes exist)

1. **Reports lied.** WS-6 claimed "typecheck green"; `tsc` failed on the branch. Subagent
   reports cannot be trusted without controller re-runs of the actual commands.
2. **Module-green ≠ product-working.** DM keying, link previews, WS-6 server cases,
   reconnect: all "tested" at a boundary that never included the real path. The recurring
   shape: *client speaks, server never listens; server writes, client never reads —
   and failures are swallowed silently at every layer.*
3. **No CI reality checks.** Nothing builds the Docker image; nothing runs a browser
   against the real server; e2e specs exist but have never executed.

## Recommended reprioritization (vs. pending WS-3/WS-5/WS-8)

The pending roadmap (account menu, channel browser, a11y sweep) polishes the front of a
house whose plumbing is disconnected. Proposed order:

1. **Fix DM identity keying** (B1) — correctness, data loss, social damage.
2. **WS reconnect with backoff + resume** (B2) and **server-side IRC resume + UI
   rehydration on boot/refresh** (B3) — this *is* the product promise.
3. **Mobile drawer layout** (B4).
4. **Finish or remove the five dead commands** (B6) — server cases are small; the notice
   flag is one line in `say()`.
5. **Zero-state routing** (B7) + join-opens-channel (F1) + mention distinctness (F2) —
   cheap, huge newcomer wins.
6. CI: docker build + one real-stack smoke e2e (signup → connect → join → message →
   restart → still there). This audit, automated, is the regression gate.
7. *Then* WS-5 channel browser (F5), WS-3, WS-8.

## In-audit changes (working tree)

- `Dockerfile`: exclude `@bool/desktop` from container build (B5). **Committed? pending.**
- `packages/client/src/components/Composer.tsx`: dispatch the five WS-6 command kinds
  (B6 client half). Typecheck clean, 364/364 client tests. **Committed? pending.**
- New evidence: `design/shots/audit/01–09*.png`, this report.
