import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useChat, targetKey } from '../store/chat-store.js'
import { AppShell } from './AppShell.js'
import { MemberList } from './MemberList.js'

beforeEach(() => {
  useChat.setState(useChat.getInitialState?.() ?? {}, true)
})

function seedChannel() {
  const key = targetKey(1, '#bool')
  useChat.setState({
    networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true } },
    targets: { [key]: { networkId: 1, target: '#bool', kind: 'channel', unread: 0, names: [] } },
    messages: { [key]: [] },
    selected: key,
    connection: 'open',
  })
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

  it('member list shows an EmptyState when the channel has no members', () => {
    seedChannel()
    render(<MemberList />)
    expect(screen.getByRole('heading', { name: /no one here yet/i })).toBeInTheDocument()
  })
})
