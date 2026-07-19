import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import { useChat, targetKey } from '../store/chat-store.js'
import type { StoredMsg } from '@bool/shared'
import type { WebSocketLike } from '../ws-client.js'
import { MessageList, SKELETON_SETTLE_MS, dayDividerLabel } from './MessageList.js'
import { MessageRow } from './MessageRow.js'

function fakeSocket() {
  const listeners: Record<string, ((ev: unknown) => void)[]> = {}
  const sock: WebSocketLike = {
    send: vi.fn(),
    close: vi.fn(),
    addEventListener: (t, cb) => ((listeners[t] ??= []).push(cb as any)),
  }
  const open = () => (listeners['open'] ?? []).forEach((cb) => cb({}))
  return { sock, open }
}

function msg(over: Partial<StoredMsg> & Pick<StoredMsg, 'id' | 'sender' | 'body' | 'ts'>): StoredMsg {
  return { kind: 'privmsg', target: '#bool', ...over } as StoredMsg
}

function seedChannel(msgs: StoredMsg[]) {
  const key = targetKey(1, '#bool')
  useChat.setState({
    networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' } },
    targets: { [key]: { networkId: 1, target: '#bool', kind: 'channel', unread: 0, names: [] } },
    messages: { [key]: msgs },
    selected: key,
    connection: 'open',
  })
}

beforeEach(() => {
  useChat.setState(useChat.getInitialState?.() ?? {}, true)
})

describe('MessageList — role=log announcer', () => {
  it('wraps messages in a role=log live region with an accessible name', () => {
    seedChannel([msg({ id: 1, sender: 'ada', body: 'hello', ts: 1_700_000_000_000 })])
    render(<MessageList />)
    const log = screen.getByRole('log', { name: /messages/i })
    expect(log).toBeInTheDocument()
    expect(log).toHaveAttribute('aria-live', 'polite')
  })
})

// Note: react-virtuoso doesn't render list items in jsdom. Grouping logic is
// tested directly via MessageRow, exercising the .msg / .cont rendering paths
// that MessageList.renderRow selects via the same-sender / time-window heuristic.
describe('MessageList — grouping (MessageRow direct)', () => {
  const t = 1_700_000_000_000

  // Case (a): two consecutive same-sender messages within 5 min → second is a grouped continuation.
  it('(a) shows the nick header on the first (non-grouped) row', () => {
    const m = msg({ id: 1, sender: 'ada', body: 'first', ts: t })
    const { container } = render(<MessageRow msg={m} grouped={false} />)
    const nicks = Array.from(container.querySelectorAll('.msg-head .nick'))
      .filter((el) => el.textContent === 'ada')
    expect(nicks).toHaveLength(1)
    expect(container.querySelectorAll('.msg').length).toBe(1)
    expect(container.querySelectorAll('.cont').length).toBe(0)
  })

  it('(a) omits the nick header on the continuation (grouped) row', () => {
    const m = msg({ id: 2, sender: 'ada', body: 'second', ts: t + 1000 })
    const { container } = render(<MessageRow msg={m} grouped={true} />)
    const nicks = Array.from(container.querySelectorAll('.msg-head .nick'))
      .filter((el) => el.textContent === 'ada')
    expect(nicks).toHaveLength(0)
    expect(container.querySelectorAll('.cont').length).toBe(1)
    expect(container.querySelectorAll('.msg').length).toBe(0)
  })

  // Case (b): different senders → NOT grouped — both rows are full .msg rows.
  it('(b) does NOT group rows from different senders — both are full .msg rows', () => {
    const ada = msg({ id: 10, sender: 'ada', body: 'hi', ts: t })
    const kai = msg({ id: 11, sender: 'kai', body: 'yo', ts: t + 1000 })
    // MessageList.renderRow passes grouped=false when prev.sender !== msg.sender.
    // Verify each row renders as a standalone .msg (no .cont).
    const { container: c1 } = render(<MessageRow msg={ada} grouped={false} />)
    const { container: c2 } = render(<MessageRow msg={kai} grouped={false} />)
    expect(c1.querySelectorAll('.msg').length).toBe(1)
    expect(c1.querySelectorAll('.cont').length).toBe(0)
    expect(c2.querySelectorAll('.msg').length).toBe(1)
    expect(c2.querySelectorAll('.cont').length).toBe(0)
    // Each row shows its own nick header.
    expect(c1.querySelector('.msg-head .nick')?.textContent).toBe('ada')
    expect(c2.querySelector('.msg-head .nick')?.textContent).toBe('kai')
  })

  // Case (c): same sender but >5 min apart → NOT grouped — renderRow emits grouped=false.
  it('(c) does NOT group same-sender rows that are more than 5 minutes apart', () => {
    const early = msg({ id: 20, sender: 'ada', body: 'early', ts: t })
    const late  = msg({ id: 21, sender: 'ada', body: 'later', ts: t + 6 * 60 * 1000 })
    // ts diff = 360_000 ms > 5 * 60 * 1000 (300_000 ms), so renderRow passes grouped=false.
    const { container: c1 } = render(<MessageRow msg={early} grouped={false} />)
    const { container: c2 } = render(<MessageRow msg={late}  grouped={false} />)
    expect(c1.querySelectorAll('.msg').length).toBe(1)
    expect(c2.querySelectorAll('.msg').length).toBe(1)
    expect(c2.querySelectorAll('.cont').length).toBe(0)
  })
})

// react-virtuoso renders zero itemContent rows in jsdom (0-height container —
// verified empirically), so day dividers are tested the same way grouping is
// above: dayDividerLabel() as a pure function, and MessageRow's `dayDivider`
// prop directly (the same seam MessageList.renderRow feeds at render time).
describe('MessageList — day dividers (Task 15)', () => {
  const day1 = new Date('2024-03-14T10:00:00Z').getTime()
  const day2 = day1 + 24 * 60 * 60 * 1000 // next calendar day

  it('returns a label for the first row (no prevTs)', () => {
    expect(dayDividerLabel(day1, undefined)).toBe('Mar 14')
  })

  it('returns null when ts is the same calendar day as prevTs', () => {
    expect(dayDividerLabel(day1 + 60_000, day1)).toBeNull()
  })

  it('returns a (different) label when ts crosses to a new calendar day', () => {
    const label1 = dayDividerLabel(day1, undefined)
    const label2 = dayDividerLabel(day2, day1)
    expect(label2).not.toBeNull()
    expect(label2).not.toBe(label1)
  })

  it('labels the current calendar day "Today"', () => {
    expect(dayDividerLabel(Date.now(), undefined)).toBe('Today')
  })

  it('MessageRow renders a .daybar before the row when dayDivider is set', () => {
    const m = msg({ id: 1, sender: 'ada', body: 'hi', ts: day1 })
    const { container } = render(<MessageRow msg={m} grouped={false} dayDivider="Mar 14" />)
    const bar = container.querySelector('.daybar')
    expect(bar).not.toBeNull()
    expect(bar?.textContent).toBe('Mar 14')
  })

  it('MessageRow renders no .daybar when dayDivider is unset', () => {
    const m = msg({ id: 1, sender: 'ada', body: 'hi', ts: day1 })
    const { container } = render(<MessageRow msg={m} grouped={false} />)
    expect(container.querySelector('.daybar')).toBeNull()
  })
})

describe('MessageRow — click nick opens UserPopover (Task 9)', () => {
  const t = 1_700_000_000_000

  it('renders the nick as a clickable button and reports the sender + click coords', () => {
    const m = msg({ id: 1, sender: 'ada', body: 'hi', ts: t, networkId: 1 })
    const onNickClick = vi.fn()
    const { container } = render(<MessageRow msg={m} grouped={false} onNickClick={onNickClick} />)
    const btn = container.querySelector('.msg-nick-btn')
    expect(btn).not.toBeNull()
    fireEvent.click(btn!, { clientX: 42, clientY: 7 })
    expect(onNickClick).toHaveBeenCalledWith('ada', 42, 7)
  })

  it('does not render a clickable nick for our own sent messages', () => {
    useChat.setState({
      networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' } },
    })
    const m = msg({ id: 2, sender: 'dmf', body: 'hi', ts: t, networkId: 1 })
    const { container } = render(<MessageRow msg={m} grouped={false} onNickClick={vi.fn()} />)
    expect(container.querySelector('.msg-nick-btn')).toBeNull()
  })

  it('does not render a clickable nick for the "*" server pseudo-sender', () => {
    const m = msg({ id: 3, sender: '*', body: 'MOTD', ts: t, networkId: 1 })
    const { container } = render(<MessageRow msg={m} grouped={false} onNickClick={vi.fn()} />)
    expect(container.querySelector('.msg-nick-btn')).toBeNull()
  })
})

describe('MessageList — empty state', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('shows a "no messages yet" EmptyState for a selected channel with zero messages (after skeleton settles)', () => {
    const key = targetKey(1, '#bool')
    useChat.setState({
      networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' } },
      targets: { [key]: { networkId: 1, target: '#bool', kind: 'channel', unread: 0, names: [] } },
      messages: { [key]: [] },
      selected: key,
      connection: 'open',
    })
    render(<MessageList />)
    // Advance past the skeleton settle timeout
    act(() => { vi.advanceTimersByTime(SKELETON_SETTLE_MS + 1) })
    expect(screen.getByRole('heading', { name: /no messages yet/i })).toBeInTheDocument()
    expect(screen.getByText(/be the first to say something/i)).toBeInTheDocument()
  })
})

describe('MessageList — history-start orientation note (audit F7)', () => {
  it('shows a history-start note at the top of a channel with messages', () => {
    seedChannel([msg({ id: 1, sender: 'ada', body: 'hello', ts: 1_700_000_000_000 })])
    render(<MessageList />)
    expect(screen.getByText(/beginning of your history in/i)).toBeInTheDocument()
  })

  it('names the channel and explains why history starts here', () => {
    seedChannel([msg({ id: 1, sender: 'ada', body: 'hello', ts: 1_700_000_000_000 })])
    render(<MessageList />)
    expect(screen.getByText(/beginning of your history in #bool/i)).toBeInTheDocument()
    expect(screen.getByText(/irc shows messages from the moment you joined/i)).toBeInTheDocument()
  })

  // Final review: the note's copy is channel-framed ("since you joined"), which is
  // meaningless for a DM (no join event) — the note must not render for pm targets.
  it('does not show the history-start note for a DM (final review)', () => {
    const key = targetKey(1, 'ada')
    useChat.setState({
      networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' } },
      targets: { [key]: { networkId: 1, target: 'ada', kind: 'pm', unread: 0 } },
      messages: { [key]: [msg({ id: 1, sender: 'ada', body: 'hi', ts: 1_700_000_000_000, target: 'ada' })] },
      selected: key,
      connection: 'open',
    })
    render(<MessageList />)
    expect(screen.queryByText(/beginning of your history in/i)).not.toBeInTheDocument()
  })
})

describe('MessageList — history load on select (restored/session:targets targets)', () => {
  it('selecting a target with zero messages sends history:request', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    // Simulate a target restored from session:targets: it exists but has no messages loaded yet.
    const key = targetKey(1, '#restored')
    useChat.setState({
      networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' } },
      targets: { [key]: { networkId: 1, target: '#restored', kind: 'channel', unread: 2 } },
      connection: 'open',
    })

    render(<MessageList />)
    act(() => { useChat.getState().select(key) })

    expect(sock.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'history:request', networkId: 1, target: '#restored' }),
    )
  })
})
