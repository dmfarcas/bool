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
