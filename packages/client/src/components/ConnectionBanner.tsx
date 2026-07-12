import { useState } from 'react'
import { useChat } from '../store/chat-store.js'

export function ConnectionBanner() {
  const connection = useChat((s) => s.connection)
  const lastError = useChat((s) => s.lastError)
  const [dismissed, setDismissed] = useState<typeof lastError>(null)

  const showError = lastError && lastError !== dismissed
  // The reconnecting (warn) banner is intentionally non-dismissible — it auto-clears when the connection reopens.
  const showReconnecting = connection === 'closed' && !showError
  if (!showError && !showReconnecting) return null

  const kind = showError ? 'error' : 'warn'
  const icon = showError ? '⚠' : '⟳'
  const text = showError ? `Network error: ${lastError!.message}` : 'Connection lost — reconnecting…'

  return (
    <div role="alert" className={`conn-banner ${kind}`}>
      <span aria-hidden="true" className="conn-banner-icon">{icon}</span>
      <span className="conn-banner-text">{text}</span>
      {showError && (
        <button
          type="button"
          className="conn-banner-dismiss"
          aria-label="Dismiss error"
          onClick={() => setDismissed(lastError)}
        >
          ✕
        </button>
      )}
    </div>
  )
}
