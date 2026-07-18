// tools/ci-smoke.mjs — the cold-start audit, automated.
// signup → WS → add+connect network (ergo) → join → message → echo →
// restart bool → reconnect → networks/channels/history all still there.
import { execSync } from 'node:child_process'
import WebSocket from 'ws'

const BASE = process.env.BOOL_URL ?? 'http://localhost:3030'
const IRC_HOST = process.env.BOOL_IRC_HOST ?? 'irc' // service name inside the compose network
const die = (msg) => { console.error(`SMOKE FAIL: ${msg}`); process.exit(1) }
const step = (msg) => console.log(`✓ ${msg}`)

// Verified against packages/shared/src/protocol.ts — no bundler here, so this is
// hardcoded to match. Bump this if PROTOCOL_VERSION changes.
const CLIENT_VERSION = 7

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
// Verified against packages/client/src/SetupWizard.tsx (authClient.signUp.email
// posts { email, password, name, username } to POST /api/auth/sign-up/email,
// which packages/server/src/auth-routes.ts catches via the /api/auth/* proxy
// route). The very first account bootstraps as admin with no invite code
// required (packages/server/src/auth.ts: userCount() === 0 short-circuits the
// invite gate).
const email = `smoke-${Date.now()}@ci.local`
const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
  method: 'POST',
  // better-auth enforces a CSRF Origin check against BETTER_AUTH_URL / trusted
  // origins; a browser sends Origin automatically, so mirror that here (BASE ===
  // BETTER_AUTH_URL === http://localhost:3030 in the CI compose stack).
  headers: { 'content-type': 'application/json', origin: BASE },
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
      sock.send(JSON.stringify({ type: 'hello', clientVersion: CLIENT_VERSION }))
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
// The server attaches its WS message listener only AFTER an async getSession(),
// and it pushes an initial net:list snapshot in that same synchronous tick right
// before attaching. Waiting for that snapshot proves the listener is live, so the
// net:add below can't race ahead of it and get dropped.
await ws.expect((m) => m.type === 'net:list', 'initial net:list snapshot')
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
await ws.expect((m) => m.type === 'net:list', 'net:list snapshot after restart') // listener live

// The server's boot resume (resumeAll) reconnects IRC BEFORE this fresh WS
// subscribes, so the one-shot `net:state: registered` push has already fired and
// is gone — it is never replayed on subscribe. The durable signal is net:list's
// `connected` flag (true only after IRC 'registered'), so poll for that instead.
await waitFor(async () => {
  ws.send({ type: 'net:list' })
  await new Promise((r) => setTimeout(r, 500))
  return ws.inbox.some((m) => m.type === 'net:list' && m.networks.some((n) => n.connected))
}, 'IRC resumed + registered after restart', 90_000)

await ws.expect((m) => m.type === 'session:targets' && m.targets.some((t) => t.target === '#smoke'), 'session snapshot lists #smoke')
ws.send({ type: 'history:request', networkId: nid, target: '#smoke' })
await ws.expect((m) => m.type === 'history:batch' && m.messages.some((x) => x.body === 'hello from ci'), 'history survived restart')
step('world intact after restart — session resumed, channel listed, history preserved')

console.log('SMOKE PASS')
process.exit(0)
