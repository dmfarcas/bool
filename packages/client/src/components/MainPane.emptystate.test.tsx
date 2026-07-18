import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useChat } from '../store/chat-store.js'
import { MainPane } from './MainPane.js'

beforeEach(() => {
  useChat.setState(useChat.getInitialState?.() ?? {}, true)
})

describe('MainPane — no target selected', () => {
  it('renders an EmptyState heading prompting the user to pick a channel', () => {
    // selected is null, but a network exists — zero-state routing (B7) only
    // kicks in when there are NO networks at all.
    useChat.setState({
      networks: {
        1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' },
      },
    })
    render(<MainPane />)
    expect(screen.getByRole('heading', { name: /pick a channel/i })).toBeInTheDocument()
  })
})
