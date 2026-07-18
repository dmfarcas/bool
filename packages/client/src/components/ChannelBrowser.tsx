import { useState, useEffect, useMemo } from 'react'
import { useChat } from '../store/chat-store.js'
import { EmptyState } from './primitives/EmptyState.js'

export interface ChannelBrowserProps {
  networkId: number
  onClose: () => void
}

/**
 * A searchable browser over live /LIST results (audit F5). Hosted inside a
 * <Dialog> the same way NetworkDirectory is — this component only renders
 * the body content, not its own scrim/panel chrome.
 */
export function ChannelBrowser({ networkId, onClose }: ChannelBrowserProps) {
  const [query, setQuery] = useState('')
  const listChannels = useChat((s) => s.listChannels)
  const join = useChat((s) => s.join)
  const channelList = useChat((s) => s.channelList)

  // Kick off a fresh /LIST for this network on mount. listChannels() resets
  // channelList before sending, so re-opening always starts from a clean slate.
  useEffect(() => {
    listChannels(networkId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [networkId])

  const relevant = channelList && channelList.networkId === networkId ? channelList : null
  const channels = relevant?.channels ?? []
  const done = relevant?.done ?? false

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q
      ? channels.filter((c) => c.name.toLowerCase().includes(q) || c.topic.toLowerCase().includes(q))
      : channels
    return [...list].sort((a, b) => b.users - a.users)
  }, [channels, query])

  function handleJoin(name: string) {
    join(networkId, name)
    onClose()
  }

  return (
    <div>
      <div className="chb-search">
        <span aria-hidden className="chb-search-mark">/</span>
        <input
          type="search"
          aria-label="Search channels"
          placeholder="Search channels — name or topic"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
          className="chb-search-input"
        />
      </div>

      {!done && (
        <p className="chb-status" role="status">
          Loading channels… ({channels.length} so far)
        </p>
      )}

      {done && filtered.length === 0 ? (
        <EmptyState
          title="No channels match"
          description={
            channels.length === 0
              ? 'This network has no public channels to list, or the server does not support LIST.'
              : 'Nothing in the list matches that search. Clear it to browse all channels.'
          }
          action={channels.length > 0 ? { label: 'Clear search', onClick: () => setQuery('') } : undefined}
        />
      ) : (
        <div className="chb-list" aria-label="Channels">
          {filtered.map((c) => (
            <button
              key={c.name}
              type="button"
              className="chb-row"
              onClick={() => handleJoin(c.name)}
            >
              <span className="chb-row-name">{c.name}</span>
              <span className="chb-row-users">{c.users}</span>
              <span className="chb-row-topic">{c.topic || '—'}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
