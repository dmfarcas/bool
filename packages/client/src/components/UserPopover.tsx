import { useEffect, useRef } from 'react'
import { useChat } from '../store/chat-store.js'

export interface UserPopoverProps {
  /** Frozen at click time from the live `selected` target — never re-derived inside this component. */
  networkId: number
  /** Frozen channel name (empty string for non-channel targets). */
  channel: string
  /** Frozen: was the target a channel (vs. a PM/status) at click time? Gates all channel-only actions. */
  isChannel: boolean
  /** Frozen: did we hold op in that channel at click time? */
  canOp: boolean
  nick: string
  anchor: { x: number; y: number }
  onClose: () => void
}

export function UserPopover({ networkId, channel, isChannel, canOp, nick, anchor, onClose }: UserPopoverProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])

  const store = () => useChat.getState()
  const run = (fn: () => void) => () => { fn(); onClose() }

  const items: Array<{ label: string; onClick: () => void }> = [
    { label: 'Message', onClick: run(() => store().openDm(networkId, nick)) },
    { label: 'Whois', onClick: run(() => store().whois(networkId, nick)) },
  ]
  if (isChannel) {
    items.push({ label: 'Invite to channel…', onClick: run(() => store().invite(networkId, nick, channel)) })
  }
  if (isChannel && canOp) {
    items.push(
      { label: 'Op', onClick: run(() => store().setMode(networkId, channel, '+o', nick)) },
      { label: 'Deop', onClick: run(() => store().setMode(networkId, channel, '-o', nick)) },
      { label: 'Voice', onClick: run(() => store().setMode(networkId, channel, '+v', nick)) },
      { label: 'Devoice', onClick: run(() => store().setMode(networkId, channel, '-v', nick)) },
      { label: 'Kick', onClick: run(() => store().kick(networkId, channel, nick)) },
      { label: 'Ban', onClick: run(() => store().setMode(networkId, channel, '+b', `${nick}!*@*`)) },
    )
  }

  return (
    <div
      ref={ref}
      className="user-pop"
      role="menu"
      aria-label={nick}
      style={{ left: Math.min(anchor.x, window.innerWidth - 180), top: Math.min(anchor.y, window.innerHeight - 240) }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }}
    >
      <div className="user-pop-nick" aria-hidden>{nick}</div>
      {items.map((it) => (
        <button key={it.label} type="button" role="menuitem" className="user-pop-item" onClick={it.onClick}>
          {it.label}
        </button>
      ))}
    </div>
  )
}
