import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useChat } from '../store/chat-store.js'
import { ConnectionBanner } from './ConnectionBanner.js'

beforeEach(() => {
  useChat.setState(useChat.getInitialState?.() ?? {}, true)
})

describe('ConnectionBanner', () => {
  it('renders nothing when the connection is open and there is no error', () => {
    useChat.setState({ connection: 'open', lastError: null })
    const { container } = render(<ConnectionBanner />)
    expect(container.firstChild).toBeNull()
  })

  it('shows a reconnecting alert with icon+text when the connection is closed', () => {
    useChat.setState({ connection: 'closed', lastError: null })
    render(<ConnectionBanner />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(/reconnect/i)
    // icon is decorative; the status is also conveyed by text (not color alone)
    expect(alert.querySelector('[aria-hidden="true"]')).toBeInTheDocument()
  })

  it('shows the network error message and is dismissible', () => {
    useChat.setState({ connection: 'open', lastError: { networkId: 1, message: 'Nick in use' } })
    render(<ConnectionBanner />)
    expect(screen.getByRole('alert')).toHaveTextContent(/nick in use/i)
    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
