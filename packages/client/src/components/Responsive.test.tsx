import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { useChat, targetKey } from '../store/chat-store.js'
import { AppShell } from './AppShell.js'
import { MemberList } from './MemberList.js'

beforeEach(() => {
  useChat.setState(useChat.getInitialState?.() ?? {}, true)
})

function seedChannel(target = '#bool') {
  const key = targetKey(1, target)
  useChat.setState({
    networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' } },
    targets: { [key]: { networkId: 1, target, kind: 'channel', unread: 0, names: [] } },
    messages: { [key]: [] },
    selected: key,
    connection: 'open',
  })
  return key
}

describe('Responsive shell', () => {
  it('exposes a mobile "channels" drawer toggle that opens the sidebar drawer', () => {
    seedChannel()
    const { container } = render(<AppShell />)
    const toggle = screen.getByRole('button', { name: /channels/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(container.querySelector('.app.drawer-open')).toBeInTheDocument()
  })

  it('drawer auto-closes when the selected channel changes', () => {
    seedChannel('#bool')
    const { container } = render(<AppShell />)
    // Open the drawer
    fireEvent.click(screen.getByRole('button', { name: /channels/i }))
    expect(container.querySelector('.app.drawer-open')).toBeInTheDocument()
    // Simulate selecting a different channel (useEffect on [selected] closes the drawer)
    act(() => {
      const key2 = targetKey(1, '#other')
      useChat.setState({
        targets: {
          ...useChat.getState().targets,
          [key2]: { networkId: 1, target: '#other', kind: 'channel', unread: 0, names: [] },
        },
        messages: { ...useChat.getState().messages, [key2]: [] },
        selected: key2,
      })
    })
    expect(container.querySelector('.app.drawer-open')).not.toBeInTheDocument()
  })

  it('member list shows an EmptyState when the channel has no members', () => {
    seedChannel()
    render(<MemberList />)
    expect(screen.getByRole('heading', { name: /no one here yet/i })).toBeInTheDocument()
  })
})
