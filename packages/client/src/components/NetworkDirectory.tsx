import { useState, useMemo } from 'react'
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

const AUTO_CONNECT_TIMEOUT_MS = 30_000

/**
 * Set up a one-shot subscription that calls connectNetwork once a network
 * whose host matches `host` appears in the store. Lives entirely outside the
 * component lifecycle so it survives the Dialog unmount that happens right
 * after addNetwork() is called.
 *
 * If the network never arrives within AUTO_CONNECT_TIMEOUT_MS the subscription
 * is silently dropped to avoid a permanent leak.
 */
function scheduleAutoConnect(host: string): void {
  const findId = (nets: Record<number, { id: number; host: string }>) =>
    Object.values(nets).find((n) => n.host === host)?.id ?? null

  // Fast path: already present in the store right now.
  const existing = findId(useChat.getState().networks)
  if (existing != null) {
    useChat.getState().connectNetwork(existing)
    return
  }

  // Deferred path: wait for the server's net:list/net:state reply.
  let unsub: (() => void) | null = null

  const timer = setTimeout(() => {
    unsub?.()
    unsub = null
  }, AUTO_CONNECT_TIMEOUT_MS)

  unsub = useChat.subscribe((state) => {
    const id = findId(state.networks)
    if (id != null) {
      clearTimeout(timer)
      unsub?.()
      unsub = null
      useChat.getState().connectNetwork(id)
    }
  })
}

export function NetworkDirectory({ onClose }: NetworkDirectoryProps) {
  const [mode, setMode] = useState<Mode>('list')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<CatalogNetwork | null>(null)
  const [nick, setNick] = useState('')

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
    scheduleAutoConnect(selected.host)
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
          label="Nickname"
          value={nick}
          onChange={setNick}
          required
          autoComplete="off"
          placeholder="yournick"
          validate={(v) => (v.trim().length === 0 ? 'Pick a nick to continue' : null)}
        />
        <p style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-2)', margin: '2px 0 14px' }}>
          This is your public name on this network. If it's taken, we'll add a number.
        </p>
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
