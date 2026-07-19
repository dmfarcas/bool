import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { useChat, targetKey } from '../store/chat-store.js'
import { MemberList } from './MemberList.js'

const KEY = targetKey(1, '#python')

function seedWithNames() {
  useChat.setState({
    networks: {
      1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' },
    },
    targets: {
      [KEY]: {
        networkId: 1,
        target: '#python',
        kind: 'channel',
        unread: 0,
        names: [
          { nick: 'ChanServ', modes: ['o', '@'] },
          { nick: 'phillmac', modes: [] },
          { nick: 'alice_v', modes: ['v', '+'] },
        ],
      },
    },
    selected: KEY,
    connection: 'open',
    messages: {},
    readMarkers: {},
    searchResults: null,
  })
}

beforeEach(() => {
  useChat.setState((useChat as any).getInitialState?.() ?? {}, true)
})

describe('MemberList', () => {
  it('renders all members from the selected target', () => {
    seedWithNames()
    render(<MemberList />)
    expect(screen.getByText('ChanServ')).toBeInTheDocument()
    expect(screen.getByText('phillmac')).toBeInTheDocument()
    expect(screen.getByText('alice_v')).toBeInTheDocument()
  })

  it('renders ops group heading', () => {
    seedWithNames()
    render(<MemberList />)
    expect(screen.getByText(/ops/i)).toBeInTheDocument()
  })

  it('op nick appears in the ops section (before regular nicks)', () => {
    seedWithNames()
    const { container } = render(<MemberList />)
    const allNicks = container.querySelectorAll('.mem .nm')
    const nickTexts = Array.from(allNicks).map((el) => el.textContent)
    // ChanServ is op — should appear first
    expect(nickTexts[0]).toBe('ChanServ')
  })

  it('renders voiced group when voiced members exist', () => {
    seedWithNames()
    render(<MemberList />)
    expect(screen.getByText(/voiced/i)).toBeInTheDocument()
  })

  it('renders regular (online) group', () => {
    seedWithNames()
    render(<MemberList />)
    expect(screen.getByText(/online/i)).toBeInTheDocument()
    expect(screen.getByText('phillmac')).toBeInTheDocument()
  })

  it('renders empty state when no target is selected', () => {
    render(<MemberList />)
    // Should not crash and shows nothing or empty text
    expect(screen.queryByText('ChanServ')).not.toBeInTheDocument()
  })

  it('shows member count in header', () => {
    seedWithNames()
    render(<MemberList />)
    expect(screen.getByText('3')).toBeInTheDocument()
  })

  it('click a member row opens the UserPopover; Message selects a DM with them', () => {
    seedWithNames()
    render(<MemberList />)
    fireEvent.click(screen.getByRole('button', { name: /phillmac/i }))
    expect(screen.getByRole('menu', { name: /phillmac/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Message' }))
    expect(useChat.getState().selected).toBe(targetKey(1, 'phillmac'))
  })

  // Task 9 review fix: the popover's channel context is frozen at click time from the CURRENT
  // selected target — Kick must fire with the concrete channel, never an empty/stale one.
  it('op action from the popover dispatches with the concrete selected channel', () => {
    seedWithNames()
    useChat.setState({ networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'ChanServ', connected: true, state: 'registered' } } })
    const kick = vi.spyOn(useChat.getState(), 'kick').mockImplementation(() => {})
    render(<MemberList />)
    fireEvent.click(screen.getByRole('button', { name: /phillmac/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Kick' }))
    expect(kick).toHaveBeenCalledWith(1, '#python', 'phillmac')
    kick.mockRestore()
  })

  it('closes the popover when the selected target changes (e.g. a keyboard-driven selection)', () => {
    seedWithNames()
    render(<MemberList />)
    fireEvent.click(screen.getByRole('button', { name: /phillmac/i }))
    expect(screen.getByRole('menu', { name: /phillmac/i })).toBeInTheDocument()
    act(() => { useChat.setState({ selected: targetKey(1, '#other') }) })
    expect(screen.queryByRole('menu', { name: /phillmac/i })).not.toBeInTheDocument()
  })

  it('dims away members with the .away class (Task 16)', () => {
    useChat.setState({
      networks: {
        1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' },
      },
      targets: {
        [KEY]: {
          networkId: 1,
          target: '#python',
          kind: 'channel',
          unread: 0,
          names: [
            { nick: 'ChanServ', modes: ['o', '@'] },
            { nick: 'phillmac', modes: [], away: true },
          ],
        },
      },
      selected: KEY,
      connection: 'open',
      messages: {},
      readMarkers: {},
      searchResults: null,
    })
    render(<MemberList />)
    const away = screen.getByRole('button', { name: /phillmac/i })
    const notAway = screen.getByRole('button', { name: /chanserv/i })
    expect(away.className).toContain('away')
    expect(notAway.className).not.toContain('away')
  })

  it('collapse toggle button hides the member list body', () => {
    seedWithNames()
    let collapsed = false
    const onToggle = () => { collapsed = !collapsed }
    const { rerender } = render(<MemberList collapsed={collapsed} onToggleCollapse={onToggle} />)
    // Members are visible initially
    expect(screen.getByText('ChanServ')).toBeInTheDocument()
    // Click the collapse toggle
    fireEvent.click(screen.getByRole('button', { name: /collapse members/i }))
    // Re-render with collapsed=true
    rerender(<MemberList collapsed={true} onToggleCollapse={onToggle} />)
    // Members should no longer be visible
    expect(screen.queryByText('ChanServ')).not.toBeInTheDocument()
  })
})
