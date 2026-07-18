import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useChat } from '../store/chat-store.js'
import { ChannelBrowser } from './ChannelBrowser.js'

beforeEach(() => {
  useChat.setState((useChat as any).getInitialState?.() ?? {}, true)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ChannelBrowser', () => {
  it('calls listChannels(networkId) on mount', () => {
    const listChannels = vi.spyOn(useChat.getState(), 'listChannels').mockImplementation(() => {})
    render(<ChannelBrowser networkId={1} onClose={() => {}} />)
    expect(listChannels).toHaveBeenCalledWith(1)
  })

  it('renders rows from channelList sorted by users desc', () => {
    vi.spyOn(useChat.getState(), 'listChannels').mockImplementation(() => {})
    useChat.setState({
      channelList: {
        networkId: 1,
        channels: [
          { name: '#quiet', users: 2, topic: 'shh' },
          { name: '#busy', users: 99, topic: 'loud' },
          { name: '#mid', users: 40, topic: 'medium' },
        ],
        done: true,
      },
    } as any)
    render(<ChannelBrowser networkId={1} onClose={() => {}} />)
    const rows = screen.getAllByRole('button')
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('#busy'),
      expect.stringContaining('#mid'),
      expect.stringContaining('#quiet'),
    ])
  })

  it('filters rows by name or topic as the user types', () => {
    vi.spyOn(useChat.getState(), 'listChannels').mockImplementation(() => {})
    useChat.setState({
      channelList: {
        networkId: 1,
        channels: [
          { name: '#rust', users: 5, topic: 'systems programming' },
          { name: '#js', users: 10, topic: 'javascript chat' },
        ],
        done: true,
      },
    } as any)
    render(<ChannelBrowser networkId={1} onClose={() => {}} />)
    fireEvent.change(screen.getByRole('searchbox', { name: /search channels/i }), {
      target: { value: 'systems' },
    })
    expect(screen.getByText('#rust')).toBeInTheDocument()
    expect(screen.queryByText('#js')).not.toBeInTheDocument()
  })

  it('clicking a row joins the channel and closes', () => {
    const join = vi.spyOn(useChat.getState(), 'join').mockImplementation(() => {})
    vi.spyOn(useChat.getState(), 'listChannels').mockImplementation(() => {})
    useChat.setState({
      channelList: { networkId: 1, channels: [{ name: '#rust', users: 5, topic: 'systems' }], done: true },
    } as any)
    const onClose = vi.fn()
    render(<ChannelBrowser networkId={1} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: /#rust/i }))
    expect(join).toHaveBeenCalledWith(1, '#rust')
    expect(onClose).toHaveBeenCalled()
  })

  it('shows a loading indicator with a running count while results are not done', () => {
    vi.spyOn(useChat.getState(), 'listChannels').mockImplementation(() => {})
    useChat.setState({
      channelList: { networkId: 1, channels: [{ name: '#a', users: 1, topic: '' }], done: false },
    } as any)
    render(<ChannelBrowser networkId={1} onClose={() => {}} />)
    expect(screen.getByText(/loading channels.*1 so far/i)).toBeInTheDocument()
  })

  it('does not show the loading indicator once done', () => {
    vi.spyOn(useChat.getState(), 'listChannels').mockImplementation(() => {})
    useChat.setState({
      channelList: { networkId: 1, channels: [{ name: '#a', users: 1, topic: '' }], done: true },
    } as any)
    render(<ChannelBrowser networkId={1} onClose={() => {}} />)
    expect(screen.queryByText(/loading channels/i)).not.toBeInTheDocument()
  })
})
