import { useEffect, useState, type MouseEvent } from 'react'
import { useChat } from '../store/chat-store.js'
import type { NameEntry } from '../store/types.js'
import { EmptyState } from './primitives/EmptyState.js'
import { UserPopover } from './UserPopover.js'

// ---- Nick color hashing (mirrors MessageRow.tsx) ----
const NICK_PALETTE = [
  'var(--m-blue)',
  'var(--m-green)',
  'var(--m-cyan)',
  'var(--m-magenta)',
  'var(--m-red)',
  'var(--m-yellow)',
  'var(--m-orange)',
]

function hashNick(nick: string): string {
  let h = 0
  for (let j = 0; j < nick.length; j++) {
    h = ((h << 5) - h + nick.charCodeAt(j)) | 0
  }
  return NICK_PALETTE[Math.abs(h) % NICK_PALETTE.length]!
}

function isOp(entry: NameEntry): boolean {
  return entry.modes.includes('o') || entry.modes.includes('@')
}

function isVoiced(entry: NameEntry): boolean {
  return entry.modes.includes('v') || entry.modes.includes('+')
}

interface MemberRowProps {
  entry: NameEntry
  sigil?: string
  sigilColor?: string
  onClick: (e: MouseEvent<HTMLButtonElement>) => void
}

function MemberRow({ entry, sigil, sigilColor, onClick }: MemberRowProps) {
  const color = hashNick(entry.nick)
  const initial = entry.nick[0]?.toUpperCase() ?? '?'

  return (
    <button type="button" className={`mem${entry.away ? ' away' : ''}`} title={entry.nick} onClick={onClick}>
      <div className="av" style={{ background: color }}>
        <span style={{ color: 'var(--bg-0)', fontFamily: 'var(--mono)', fontWeight: 700, fontSize: '10px' }}>
          {initial}
        </span>
      </div>
      {sigil && (
        <span
          className={sigil === '@' ? 'op-mark' : 'voice-mark'}
          aria-hidden="true"
          style={{ color: sigilColor, fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 700 }}
        >
          {sigil}
        </span>
      )}
      <span className="nm">{entry.nick}</span>
    </button>
  )
}

interface MemberGroupProps {
  label: string
  members: NameEntry[]
  sigil?: string
  sigilColor?: string
  onSelect: (entry: NameEntry, e: MouseEvent<HTMLButtonElement>) => void
}

function MemberGroup({ label, members, sigil, sigilColor, onSelect }: MemberGroupProps) {
  if (members.length === 0) return null
  return (
    <div>
      <div className="mem-grp">
        {label} <span style={{ color: 'var(--green)', fontFamily: 'var(--mono)' }}>·</span>{' '}
        <span style={{ color: 'var(--ink-2)' }}>{members.length}</span>
      </div>
      {members.map((entry) => (
        <MemberRow
          key={entry.nick}
          entry={entry}
          sigil={sigil}
          sigilColor={sigilColor}
          onClick={(e) => onSelect(entry, e)}
        />
      ))}
    </div>
  )
}

interface MemberListProps {
  collapsed?: boolean
  onToggleCollapse?: () => void
}

export function MemberList({ collapsed = false, onToggleCollapse }: MemberListProps = {}) {
  const selected = useChat((s) => s.selected)
  const targets = useChat((s) => s.targets)
  const networks = useChat((s) => s.networks)
  const [pop, setPop] = useState<
    { networkId: number; channel: string; isChannel: boolean; canOp: boolean; nick: string; x: number; y: number } | null
  >(null)

  const target = selected != null ? targets[selected] : null
  const names = target?.names ?? []

  const ops = names.filter(isOp)
  const voiced = names.filter((n) => !isOp(n) && isVoiced(n))
  const regular = names.filter((n) => !isOp(n) && !isVoiced(n))

  const totalCount = names.length

  const nid = selected != null ? Number(selected.slice(0, selected.indexOf(':'))) : null
  const isChannel = target?.kind === 'channel'
  const ownNick = nid != null ? networks[nid]?.nick : undefined
  const canOp = names.find((n) => n.nick === ownNick)?.modes.includes('o') ?? false

  // Close a stale popover the instant the selected target changes — belt-and-suspenders on top
  // of the frozen click-time snapshot below (matches MessageList).
  useEffect(() => {
    setPop(null)
  }, [selected])

  const openPopover = (entry: NameEntry, e: MouseEvent<HTMLButtonElement>) => {
    if (nid == null || target == null) return
    // Freeze the full channel context at click time from the CURRENT selected target.
    setPop({ networkId: nid, channel: target.target, isChannel, canOp, nick: entry.nick, x: e.clientX, y: e.clientY })
  }

  return (
    <>
      <div
        className="mem-head"
        style={{
          padding: '11px 12px',
          borderBottom: '1px solid var(--line)',
          fontFamily: 'var(--mono)',
          fontSize: '11px',
          letterSpacing: '1px',
          textTransform: 'uppercase',
          color: 'var(--ink-2)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <span>Members</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {totalCount > 0 && (
            <b style={{ color: 'var(--green)', fontFamily: 'var(--mono)' }}>{totalCount}</b>
          )}
          <button
            type="button"
            className="members-collapse-btn"
            aria-label={collapsed ? 'Expand members' : 'Collapse members'}
            aria-expanded={!collapsed}
            onClick={onToggleCollapse}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-2)', padding: '2px 4px', minWidth: 24, minHeight: 24 }}
          >
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              {collapsed
                ? <path d="M9 18l6-6-6-6" />
                : <path d="M15 18l-6-6 6-6" />}
            </svg>
          </button>
        </div>
      </div>

      {!collapsed && (names.length === 0 ? (
        selected == null ? null : (
          <EmptyState title="No one here yet" description="Members appear as they join this channel." />
        )
      ) : (
        <div className="mem-scroll">
          <MemberGroup
            label="Ops"
            members={ops}
            sigil="@"
            sigilColor="var(--amber)"
            onSelect={openPopover}
          />
          <MemberGroup
            label="Voiced"
            members={voiced}
            sigil="+"
            sigilColor="var(--cyan)"
            onSelect={openPopover}
          />
          <MemberGroup
            label="Online"
            members={regular}
            onSelect={openPopover}
          />
        </div>
      ))}
      {pop && (
        <UserPopover
          networkId={pop.networkId}
          channel={pop.channel}
          isChannel={pop.isChannel}
          canOp={pop.canOp}
          nick={pop.nick}
          anchor={pop}
          onClose={() => setPop(null)}
        />
      )}
    </>
  )
}
