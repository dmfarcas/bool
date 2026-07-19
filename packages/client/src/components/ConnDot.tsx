import { useChat } from '../store/chat-store.js'

/** Human copy for the raw WS connection state — no dev-speak in the UI. */
function connectionLabel(connection: 'open' | 'connecting' | 'closed'): string {
  switch (connection) {
    case 'open':
      return 'Connected'
    case 'connecting':
      return 'Connecting…'
    case 'closed':
      return 'Offline — reconnecting'
  }
}

/** Connection status dot — driven by useChat().connection */
export function ConnDot() {
  const connection = useChat((s) => s.connection)
  const label = connectionLabel(connection)
  return (
    <span
      className={`conn-dot${connection === 'open' ? ' open' : connection === 'connecting' ? ' connecting' : ''}`}
      title={label}
      aria-label={`Connection: ${label}`}
    />
  )
}
