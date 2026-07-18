import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { MainPane } from './MainPane.js'
import { useChat } from '../store/chat-store.js'

beforeEach(() => useChat.setState(useChat.getInitialState?.() ?? {}, true) as any)

// Seed store helper — a single connected network, nothing selected
function seedStore() {
  useChat.setState({
    networks: {
      1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' },
    },
    targets: {},
    selected: null,
    connection: 'open',
    messages: {},
    readMarkers: {},
    searchResults: null,
  })
}

describe('MainPane connection indicator', () => {
  it('renders the ConnDot with a connection aria-label', () => {
    render(<MainPane />)
    expect(screen.getByLabelText(/connection:/i)).toBeInTheDocument()
  })

  it('shows human-readable connection copy, not raw WS states (audit polish)', () => {
    useChat.setState({ connection: 'open' })
    const { rerender } = render(<MainPane />)
    expect(screen.getByLabelText(/connection: connected/i)).toBeInTheDocument()

    useChat.setState({ connection: 'connecting' })
    rerender(<MainPane />)
    expect(screen.getByLabelText(/connection: connecting…/i)).toBeInTheDocument()

    useChat.setState({ connection: 'closed' })
    rerender(<MainPane />)
    expect(screen.getByLabelText(/connection: offline — reconnecting/i)).toBeInTheDocument()
  })
})

describe('MainPane — "##" channel header (audit polish)', () => {
  it('renders the full "##" sigil and bare name, not split as "# #name"', () => {
    useChat.setState({
      networks: {
        1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' },
      },
      targets: {
        '1:##bool-audit': {
          networkId: 1,
          target: '##bool-audit',
          kind: 'channel',
          unread: 0,
        },
      },
      selected: '1:##bool-audit',
      connection: 'open',
    })
    render(<MainPane />)
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1.querySelector('.hash')).toHaveTextContent('##')
    expect(h1).toHaveTextContent('##bool-audit')
  })
})

describe('MainPane — zero-state routing (audit B7)', () => {
  it('with zero networks, the empty state routes to the network directory', () => {
    // store with NO networks
    const onOpen = vi.fn()
    render(<MainPane onOpenNetworkSettings={onOpen} />)
    expect(screen.getByText(/connect to a network/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /browse networks/i }))
    expect(onOpen).toHaveBeenCalled()
  })

  it('with networks but nothing selected, keeps the pick-a-channel copy', () => {
    seedStore() // has a network
    render(<MainPane onOpenNetworkSettings={() => {}} />)
    expect(screen.getByText(/pick a channel/i)).toBeInTheDocument()
  })
})
