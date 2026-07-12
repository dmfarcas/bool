import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { useChat, targetKey } from '../store/chat-store.js'
import type { StoredMsg } from '@bool/shared'
import { MessageList } from './MessageList.js'
import { MessageRow } from './MessageRow.js'

function msg(over: Partial<StoredMsg> & Pick<StoredMsg, 'id' | 'sender' | 'body' | 'ts'>): StoredMsg {
  return { kind: 'privmsg', target: '#bool', ...over } as StoredMsg
}

function seedChannel(msgs: StoredMsg[]) {
  const key = targetKey(1, '#bool')
  useChat.setState({
    networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true } },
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
// tested directly via MessageRow to verify the .msg / .cont parity.
describe('MessageList — grouping (MessageRow direct)', () => {
  const t = 1_700_000_000_000

  it('shows the nick header on the first (non-grouped) row', () => {
    const m = msg({ id: 1, sender: 'ada', body: 'first', ts: t })
    const { container } = render(<MessageRow msg={m} grouped={false} />)
    const nicks = Array.from(container.querySelectorAll('.msg-head .nick'))
      .filter((el) => el.textContent === 'ada')
    expect(nicks).toHaveLength(1)
    expect(container.querySelectorAll('.msg').length).toBe(1)
    expect(container.querySelectorAll('.cont').length).toBe(0)
  })

  it('omits the nick header on the continuation (grouped) row', () => {
    const m = msg({ id: 2, sender: 'ada', body: 'second', ts: t + 1000 })
    const { container } = render(<MessageRow msg={m} grouped={true} />)
    const nicks = Array.from(container.querySelectorAll('.msg-head .nick'))
      .filter((el) => el.textContent === 'ada')
    expect(nicks).toHaveLength(0)
    expect(container.querySelectorAll('.cont').length).toBe(1)
    expect(container.querySelectorAll('.msg').length).toBe(0)
  })
})

describe('MessageList — empty state', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('shows a "no messages yet" EmptyState for a selected channel with zero messages (after skeleton settles)', () => {
    const key = targetKey(1, '#bool')
    useChat.setState({
      networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true } },
      targets: { [key]: { networkId: 1, target: '#bool', kind: 'channel', unread: 0, names: [] } },
      messages: { [key]: [] },
      selected: key,
      connection: 'open',
    })
    render(<MessageList />)
    // Advance past the 4000ms skeleton settle timeout
    act(() => { vi.advanceTimersByTime(4001) })
    expect(screen.getByRole('heading', { name: /no messages yet/i })).toBeInTheDocument()
    expect(screen.getByText(/be the first to say something/i)).toBeInTheDocument()
  })
})
