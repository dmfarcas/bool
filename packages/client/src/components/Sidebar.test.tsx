import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { useChat, targetKey } from '../store/chat-store.js'
import type { WebSocketLike } from '../ws-client.js'
import { Sidebar } from './Sidebar.js'

// Seed store helper — merges state without replacing actions
function seed() {
  useChat.setState({
    networks: {
      1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' },
    },
    targets: {
      [targetKey(1, '#python')]: {
        networkId: 1,
        target: '#python',
        kind: 'channel',
        unread: 0,
        topic: 'Python 3.13',
      },
      [targetKey(1, '#archlinux')]: {
        networkId: 1,
        target: '#archlinux',
        kind: 'channel',
        unread: 5,
      },
    },
    selected: null,
    connection: 'open',
    messages: {},
    readMarkers: {},
    searchResults: null,
  })
}

beforeEach(() => {
  useChat.setState(useChat.getInitialState?.() ?? {}, true)
})

describe('Sidebar', () => {
  it('renders both channels from seeded store', () => {
    seed()
    render(<Sidebar />)
    // Channel rows use title="#channel-name" on the button
    expect(screen.getByTitle('#python')).toBeInTheDocument()
    expect(screen.getByTitle('#archlinux')).toBeInTheDocument()
  })

  it('shows an unread badge for the channel with unread messages', () => {
    seed()
    render(<Sidebar />)
    // #archlinux has 5 unread — channel badge shows the count inside .b span
    // There may also be a rail badge — use getAllByText and assert at least one exists
    const badges = screen.getAllByText('5')
    expect(badges.length).toBeGreaterThanOrEqual(1)
    // At least one badge is inside a .b element (channel unread badge)
    const channelBadge = badges.find((el) => el.classList.contains('b'))
    expect(channelBadge).toBeInTheDocument()
  })

  it('clicking a channel calls select() and updates selected in the store', () => {
    seed()
    render(<Sidebar />)
    const pythonBtn = screen.getByTitle('#python')
    fireEvent.click(pythonBtn)
    expect(useChat.getState().selected).toBe(targetKey(1, '#python'))
  })

  it('marks the active row when a channel is selected', () => {
    seed()
    useChat.setState({ selected: targetKey(1, '#python') })
    render(<Sidebar />)
    const pythonBtn = screen.getByTitle('#python')
    expect(pythonBtn).toHaveClass('active')
  })

  it('renders a "##" channel with its full sigil, not split as "# #name" (audit polish)', () => {
    seed()
    useChat.setState({
      targets: {
        ...useChat.getState().targets,
        [targetKey(1, '##bool-audit')]: {
          networkId: 1,
          target: '##bool-audit',
          kind: 'channel',
          unread: 0,
        },
      },
    })
    render(<Sidebar />)
    const row = screen.getByTitle('##bool-audit')
    expect(row.querySelector('.hash')).toHaveTextContent('##')
    expect(row.querySelector('.name')).toHaveTextContent('bool-audit')
  })
})

// --- Task 8: channel-join affordance + Server (status) group ---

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

function seedWithSocket() {
  const { sock, open } = fakeSocket()
  useChat.getState().init(() => sock)
  open()
  useChat.setState({
    networks: {
      1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' },
    },
    targets: {
      [targetKey(1, '#python')]: {
        networkId: 1,
        target: '#python',
        kind: 'channel',
        unread: 0,
        topic: 'Python 3.13',
      },
    },
    selected: targetKey(1, '#python'),
    connection: 'open',
  })
  return sock
}

function renderSidebar() {
  render(<Sidebar />)
}

describe('Sidebar — connection state (audit F4)', () => {
  it('shows "Disconnected" + a Reconnect button when the network is closed, which calls connectNetwork', () => {
    seed()
    useChat.setState({
      networks: {
        1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: false, state: 'closed' },
      },
    })
    const connectNetwork = vi.spyOn(useChat.getState(), 'connectNetwork').mockImplementation(() => {})
    render(<Sidebar />)
    expect(screen.getByText('Disconnected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /reconnect/i }))
    expect(connectNetwork).toHaveBeenCalledWith(1)
  })

  it('shows "Connecting…" while the network is connecting, with no Reconnect button', () => {
    seed()
    useChat.setState({
      networks: {
        1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: false, state: 'connecting' },
      },
    })
    render(<Sidebar />)
    expect(screen.getByText('Connecting…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /reconnect/i })).not.toBeInTheDocument()
  })

  it('shows "Reconnecting…" while the network is reconnecting', () => {
    seed()
    useChat.setState({
      networks: {
        1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: false, state: 'reconnecting' },
      },
    })
    render(<Sidebar />)
    expect(screen.getByText('Reconnecting…')).toBeInTheDocument()
  })

  it('shows no status line when registered (normal)', () => {
    seed()
    render(<Sidebar />)
    expect(screen.queryByText('Disconnected')).not.toBeInTheDocument()
    expect(screen.queryByText('Connecting…')).not.toBeInTheDocument()
    expect(screen.queryByText('Reconnecting…')).not.toBeInTheDocument()
  })
})

describe('Sidebar — join affordance + server group', () => {
  it('joins a channel from the sidebar + affordance', () => {
    const sockSend = seedWithSocket().send as ReturnType<typeof vi.fn>
    renderSidebar()
    fireEvent.click(screen.getByRole('button', { name: /join a channel/i }))
    const input = screen.getByRole('textbox', { name: /channel to join/i })
    fireEvent.change(input, { target: { value: 'newchan' } })
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' })
    expect(sockSend).toHaveBeenCalledWith(JSON.stringify({ type: 'chan:join', networkId: 1, channel: '#newchan' }))
  })

  it('rail badge excludes server/status noise', () => {
    seedWithSocket()
    useChat.setState({
      targets: {
        ...useChat.getState().targets,
        [targetKey(1, '*')]: {
          networkId: 1,
          target: '*',
          kind: 'status',
          unread: 4,
        },
        [targetKey(1, '#dev')]: {
          networkId: 1,
          target: '#dev',
          kind: 'channel',
          unread: 2,
        },
      },
    })
    renderSidebar()
    // Rail badge and channel-row badge both render "2" — disambiguate by class,
    // mirroring the "shows an unread badge" test's convention above.
    const twos = screen.getAllByText('2')
    const railBadge = twos.find((el) => el.classList.contains('badge'))
    expect(railBadge).toBeInTheDocument() // rail badge = 2, not 6
    expect(screen.queryByText('6')).not.toBeInTheDocument()
  })

  it('a channel with mentions gets the mention badge class', () => {
    seedWithSocket()
    useChat.setState({
      targets: {
        ...useChat.getState().targets,
        [targetKey(1, '#dev')]: {
          networkId: 1,
          target: '#dev',
          kind: 'channel',
          unread: 2,
          mentions: 1,
        },
      },
    })
    renderSidebar()
    const twos = screen.getAllByText('2')
    const channelBadge = twos.find((el) => el.classList.contains('b'))
    expect(channelBadge).toBeInTheDocument()
    expect(channelBadge!.className).toContain('mention')
  })

  it('opens the channel browser dialog and lists /LIST results (audit F5)', () => {
    seedWithSocket()
    renderSidebar()
    fireEvent.click(screen.getByRole('button', { name: /browse channel list/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: /search channels/i })).toBeInTheDocument()

    act(() => {
      useChat.setState({
        channelList: { networkId: 1, channels: [{ name: '#rust', users: 5, topic: 'systems' }], done: true },
      } as any)
    })
    expect(screen.getByText('#rust')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /#rust/i }))
    // join() is a server round-trip (Task 7 auto-selects on confirm) — selection is unchanged here.
    expect(useChat.getState().selected).toBe(targetKey(1, '#python'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows a green "on" presence dot on a DM row when the counterparty is in a shared channel (Task 16)', () => {
    seedWithSocket()
    useChat.setState({
      targets: {
        ...useChat.getState().targets,
        [targetKey(1, '#python')]: {
          networkId: 1,
          target: '#python',
          kind: 'channel',
          unread: 0,
          names: [{ nick: 'ada', modes: [] }],
        },
        [targetKey(1, 'ada')]: {
          networkId: 1,
          target: 'ada',
          kind: 'pm',
          unread: 0,
        },
      },
    })
    renderSidebar()
    const row = screen.getByTitle('ada')
    const dot = row.querySelector('.pres')
    expect(dot).toBeInTheDocument()
    expect(dot).toHaveClass('on')
  })

  it('shows an idle presence dot when the counterparty is away in a shared channel', () => {
    seedWithSocket()
    useChat.setState({
      targets: {
        ...useChat.getState().targets,
        [targetKey(1, '#python')]: {
          networkId: 1,
          target: '#python',
          kind: 'channel',
          unread: 0,
          names: [{ nick: 'ada', modes: [], away: true }],
        },
        [targetKey(1, 'ada')]: {
          networkId: 1,
          target: 'ada',
          kind: 'pm',
          unread: 0,
        },
      },
    })
    renderSidebar()
    const row = screen.getByTitle('ada')
    expect(row.querySelector('.pres')).toHaveClass('idle')
  })

  it('shows no presence dot when the DM counterparty is not in any shared channel', () => {
    seedWithSocket()
    useChat.setState({
      targets: {
        ...useChat.getState().targets,
        [targetKey(1, 'ghost')]: {
          networkId: 1,
          target: 'ghost',
          kind: 'pm',
          unread: 0,
        },
      },
    })
    renderSidebar()
    const row = screen.getByTitle('ghost')
    expect(row.querySelector('.pres')).not.toBeInTheDocument()
  })

  it('renders a Server group for the * status target', () => {
    seedWithSocket()
    useChat.setState({
      targets: {
        ...useChat.getState().targets,
        [targetKey(1, '*')]: {
          networkId: 1,
          target: '*',
          kind: 'status',
          unread: 0,
        },
      },
    })
    renderSidebar()
    expect(screen.getByText(/server/i)).toBeInTheDocument()
  })
})

describe('Sidebar — filter box (Task 16)', () => {
  function seedManyTargets() {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const targets: Record<string, any> = {}
    const names = ['#python', '#archlinux', '#rust', '#golang', '#haskell', '#erlang', '##bool-audit', '#emacs', '#vim']
    for (const n of names) {
      targets[targetKey(1, n)] = { networkId: 1, target: n, kind: 'channel', unread: 0 }
    }
    useChat.setState({
      networks: {
        1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' },
      },
      targets,
      selected: targetKey(1, '#python'),
      connection: 'open',
    })
    return sock
  }

  it('does not render the filter box when the network has 8 or fewer targets', () => {
    seed()
    renderSidebar()
    expect(screen.queryByPlaceholderText(/filter|search/i)).not.toBeInTheDocument()
  })

  it('renders the filter box when the network has more than 8 targets, and filters by substring', () => {
    seedManyTargets()
    renderSidebar()
    const input = screen.getByRole('searchbox', { name: /filter channels/i })
    fireEvent.change(input, { target: { value: 'py' } })
    expect(screen.getByTitle('#python')).toBeInTheDocument()
    expect(screen.queryByTitle('##bool-audit')).not.toBeInTheDocument()
  })

  it('Escape clears the filter box', () => {
    seedManyTargets()
    renderSidebar()
    const input = screen.getByRole('searchbox', { name: /filter channels/i }) as HTMLInputElement
    fireEvent.change(input, { target: { value: 'py' } })
    expect(input.value).toBe('py')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input.value).toBe('')
    expect(screen.getByTitle('##bool-audit')).toBeInTheDocument()
  })
})
