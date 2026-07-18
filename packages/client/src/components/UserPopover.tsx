import { useEffect, useRef } from 'react'
import { useChat } from '../store/chat-store.js'

export interface UserPopoverProps {
  networkId: number
  nick: string
  canOp: boolean
  anchor: { x: number; y: number }
  onClose: () => void
}

export function UserPopover({ networkId, nick, canOp, anchor, onClose }: UserPopoverProps) {
  const ref = useRef<HTMLDivElement>(null)
  const selected = useChat((s) => s.selected)
  const channel = selected?.startsWith(`${networkId}:`) ? selected.slice(selected.indexOf(':') + 1) : ''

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
    { label: 'Invite to channel…', onClick: run(() => store().invite(networkId, nick, channel)) },
  ]
  if (canOp) {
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
