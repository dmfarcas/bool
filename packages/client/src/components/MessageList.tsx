import { useEffect, useRef, useState } from 'react'
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso'
import type { StoredMsg } from '@bool/shared'
import { useChat } from '../store/chat-store.js'
import { MessageRow } from './MessageRow.js'
import { LiveLog } from './primitives/LiveLog.js'
import { EmptyState } from './primitives/EmptyState.js'
import { HistorySkeleton } from './HistorySkeleton.js'
import { UserPopover } from './UserPopover.js'

/** Heuristic settle time (ms) for detecting an empty channel vs. one still loading history.
 * Replace with a real `loadingHistory` store flag when the store exposes one. */
export const SKELETON_SETTLE_MS = 4000

/** Day-divider label for `ts`, given the previous row's `ts` (undefined for the
 * first row). Returns null when `ts` falls on the same calendar day as `prevTs`
 * (no divider needed). Exported for direct testing — react-virtuoso doesn't
 * render itemContent rows in jsdom (0-height container), so this pure function
 * (and MessageRow's `dayDivider` prop) are the testable seam; see
 * MessageList.test.tsx's "grouping (MessageRow direct)" tests for the same pattern. */
export function dayDividerLabel(ts: number, prevTs: number | undefined): string | null {
  const d = new Date(ts)
  if (prevTs != null && d.toDateString() === new Date(prevTs).toDateString()) return null

  const today = new Date()
  if (d.toDateString() === today.toDateString()) return 'Today'

  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'

  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function MessageList() {
  const selected = useChat((s) => s.selected)
  const messages = useChat((s) => s.messages)
  const targets = useChat((s) => s.targets)
  const networks = useChat((s) => s.networks)
  const loadHistory = useChat((s) => s.loadHistory)
  const markRead = useChat((s) => s.markRead)

  const msgs: StoredMsg[] = selected != null ? (messages[selected] ?? []) : []
  const virtuosoRef = useRef<VirtuosoHandle>(null)
  const prevSelected = useRef<string | null>(null)
  // Debounce timer for marking read on incoming messages
  const markReadTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [pop, setPop] = useState<
    { networkId: number; channel: string; isChannel: boolean; canOp: boolean; nick: string; x: number; y: number } | null
  >(null)

  const nid = selected != null ? Number(selected.slice(0, selected.indexOf(':'))) : null
  const selectedTarget = selected != null ? targets[selected] : null
  const ownNick = nid != null ? networks[nid]?.nick : undefined
  const isChannel = selectedTarget?.kind === 'channel'
  const canOp = (selectedTarget?.names ?? []).find((n) => n.nick === ownNick)?.modes.includes('o') ?? false

  // A stale popover must never act on a context that no longer matches what the user clicked —
  // close it the instant the selected target changes (covers keyboard-driven selection changes,
  // e.g. Cmd-K, which fire no mousedown and so never trigger the popover's outside-click-close).
  useEffect(() => {
    setPop(null)
  }, [selected])

  // When selected target changes: load history + mark read immediately (no debounce)
  useEffect(() => {
    if (!selected) return
    if (selected !== prevSelected.current) {
      prevSelected.current = selected
      loadHistory(selected)
      const latest = msgs.length > 0 ? msgs[msgs.length - 1]!.ts : Date.now()
      markRead(selected, latest)
    }
  }, [selected, loadHistory, markRead, msgs])

  // Also mark read when new messages arrive for the selected target — debounced 400ms
  useEffect(() => {
    if (!selected || msgs.length === 0) return
    // Skip if this is just the initial target-select (already handled above)
    if (selected !== prevSelected.current) return
    const latest = msgs[msgs.length - 1]!.ts
    if (markReadTimer.current != null) clearTimeout(markReadTimer.current)
    markReadTimer.current = setTimeout(() => {
      markRead(selected, latest)
      markReadTimer.current = null
    }, 400)
    return () => {
      if (markReadTimer.current != null) clearTimeout(markReadTimer.current)
    }
  }, [msgs.length, selected, markRead])

  // Show history skeleton when a target is selected and we have zero messages (loading)
  useEffect(() => {
    if (!selected) return
    if (msgs.length === 0) {
      setLoadingHistory(true)
      const id = setTimeout(() => setLoadingHistory(false), SKELETON_SETTLE_MS)
      return () => clearTimeout(id)
    }
    setLoadingHistory(false)
    return
  }, [selected, msgs.length])

  if (!selected) return null

  function renderRow(index: number) {
    const msg = msgs[index]
    if (!msg) return null
    const prev = msgs[index - 1]
    const grouped =
      prev != null &&
      prev.sender === msg.sender &&
      prev.kind === msg.kind &&
      msg.kind !== 'notice' &&
      msg.kind !== 'system' &&
      msg.ts - prev.ts < 5 * 60 * 1000 // 5 min threshold for grouping
    const dayDivider = dayDividerLabel(msg.ts, prev?.ts)
    return (
      <MessageRow
        key={msg.id}
        msg={msg}
        grouped={grouped}
        dayDivider={dayDivider}
        onNickClick={(nick, x, y) => {
          if (nid == null) return
          // Freeze the full channel context (networkId, channel, isChannel, canOp) at click time
          // from the CURRENT selected target — never from the clicked message's own networkId,
          // and never re-derived later from a live store value.
          setPop({ networkId: nid, channel: selectedTarget?.target ?? '', isChannel, canOp, nick, x, y })
        }}
      />
    )
  }

  if (msgs.length === 0 && loadingHistory) {
    return <div className="msgs-empty-wrap"><HistorySkeleton /></div>
  }

  if (msgs.length === 0) {
    return (
      <div className="msgs-empty-wrap">
        <EmptyState
          title="No messages yet"
          description="Be the first to say something — messages you send appear here instantly."
        />
      </div>
    )
  }

  return (
    <LiveLog label="Messages">
      <Virtuoso
        key={selected}
        ref={virtuosoRef}
        style={{ flex: 1, overflowY: 'auto' }}
        className="msgs"
        totalCount={msgs.length}
        itemContent={renderRow}
        followOutput="smooth"
        alignToBottom
        atTopStateChange={(atTop) => {
          if (atTop && selected) {
            loadHistory(selected)
          }
        }}
        components={{
          // Scroll container padding
          List: ({ style, children, ...props }) => (
            <div
              style={{ ...style, padding: '10px 0 4px' }}
              {...props}
            >
              {children}
            </div>
          ),
          Header: () =>
            isChannel ? (
              <div className="msgs-start">
                <span className="msgs-start-line" aria-hidden />
                Beginning of your history in {selectedTarget?.target ?? selected} — IRC shows messages
                from the moment you joined.
                <span className="msgs-start-line" aria-hidden />
              </div>
            ) : null,
        }}
      />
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
    </LiveLog>
  )
}
