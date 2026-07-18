import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { useChat } from '../store/chat-store.js'
import { NetworkDirectory } from './NetworkDirectory.js'

beforeEach(() => {
  useChat.setState((useChat as any).getInitialState?.() ?? {}, true)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('NetworkDirectory', () => {
  it('lists curated networks from the catalog', () => {
    render(<NetworkDirectory onClose={() => {}} />)
    expect(screen.getByRole('button', { name: /libera\.chat/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /oftc/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /snoonet/i })).toBeInTheDocument()
  })

  it('filters the list by name/description as the user types', () => {
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.change(screen.getByRole('searchbox', { name: /search networks/i }), {
      target: { value: 'anime' }, // matches Rizon's description
    })
    expect(screen.getByRole('button', { name: /rizon/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /libera\.chat/i })).not.toBeInTheDocument()
  })

  it('shows an EmptyState with a single CTA when the search matches nothing', () => {
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.change(screen.getByRole('searchbox', { name: /search networks/i }), {
      target: { value: 'zzzzzz-no-match' },
    })
    expect(screen.getByRole('heading', { name: /no networks/i })).toBeInTheDocument()
    // exactly one CTA in the empty state
    expect(screen.getByRole('button', { name: /clear search|browse/i })).toBeInTheDocument()
  })

  it('selecting a network reveals the nick capture step for that network', () => {
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /libera\.chat/i }))
    expect(screen.getByText(/irc\.libera\.chat:6697/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/nick/i)).toBeInTheDocument()
  })

  it('labels the nick field "Nickname" with a plain-English helper line (audit polish)', () => {
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /libera\.chat/i }))
    expect(screen.getByLabelText(/nickname/i)).toBeInTheDocument()
    expect(
      screen.getByText(/this is your public name on this network/i),
    ).toBeInTheDocument()
  })

  it('calls addNetwork with the catalog host/port/tls and the chosen nick', () => {
    const addNetwork = vi.spyOn(useChat.getState(), 'addNetwork').mockImplementation(() => {})
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /libera\.chat/i }))
    fireEvent.change(screen.getByLabelText(/nick/i), { target: { value: 'ada' } })
    fireEvent.click(screen.getByRole('button', { name: /^connect$/i }))
    expect(addNetwork).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Libera.Chat',
        host: 'irc.libera.chat',
        port: 6697,
        tls: true,
        nick: 'ada',
      }),
    )
  })

  it('AUTO-CONNECTS: calls connectNetwork once the added network appears in the store — even after the component unmounts', async () => {
    const addNetwork = vi.spyOn(useChat.getState(), 'addNetwork').mockImplementation(() => {})
    const connectNetwork = vi.spyOn(useChat.getState(), 'connectNetwork').mockImplementation(() => {})

    // onClose is a no-op here; we unmount manually below to simulate the real
    // Dialog behaviour (the dialog unmounts NetworkDirectory on close).
    const { unmount } = render(<NetworkDirectory onClose={() => {}} />)

    fireEvent.click(screen.getByRole('button', { name: /libera\.chat/i }))
    fireEvent.change(screen.getByLabelText(/nick/i), { target: { value: 'ada' } })
    fireEvent.click(screen.getByRole('button', { name: /^connect$/i }))

    expect(addNetwork).toHaveBeenCalled()
    // connect has NOT fired yet — the network id is unknown until the server replies
    expect(connectNetwork).not.toHaveBeenCalled()

    // Simulate the Dialog unmounting NetworkDirectory (the real production flow).
    // The subscription must survive this unmount — that's the bug being fixed.
    unmount()

    // Simulate the server's net:list reply landing the network in the store
    // AFTER the component is gone.
    act(() => {
      useChat.setState({
        networks: {
          7: { id: 7, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'ada', connected: false, state: 'closed' },
        },
      })
    })

    await waitFor(() => expect(connectNetwork).toHaveBeenCalledWith(7))
  })

  it('connects immediately if the host already exists in the store when selected', async () => {
    // Pre-existing (previously added, disconnected) Libera network
    useChat.setState({
      networks: {
        3: { id: 3, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'ada', connected: false, state: 'closed' },
      },
    })
    const connectNetwork = vi.spyOn(useChat.getState(), 'connectNetwork').mockImplementation(() => {})
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /libera\.chat/i }))
    fireEvent.change(screen.getByLabelText(/nick/i), { target: { value: 'ada' } })
    fireEvent.click(screen.getByRole('button', { name: /^connect$/i }))
    await waitFor(() => expect(connectNetwork).toHaveBeenCalledWith(3))
  })

  it('reveals the advanced NetworkSettings form and can return to the directory', () => {
    render(<NetworkDirectory onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }))
    // The advanced form has a Host field the directory does not
    expect(screen.getByLabelText(/^host$/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /back to directory/i }))
    // Back in the directory
    expect(screen.getByRole('button', { name: /libera\.chat/i })).toBeInTheDocument()
  })
})
