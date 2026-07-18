import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render } from '@testing-library/react'
import { useChat, targetKey } from '../store/chat-store.js'
import { AppShell } from './AppShell.js'

beforeEach(() => {
  vi.useFakeTimers()
  useChat.setState((useChat as any).getInitialState?.() ?? {}, true)
  document.title = ''
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('AppShell mobile drawer layout', () => {
  it('renders .rail and .side as DIRECT children of .app (mobile CSS depends on it)', () => {
    render(<AppShell />)
    const app = document.querySelector('.app')!
    expect(app.querySelector(':scope > .rail')).not.toBeNull()
    expect(app.querySelector(':scope > .side')).not.toBeNull()
  })
})

describe('AppShell tab-title unread count (F2/F3)', () => {
  it('shows the plain unread count when there are no mentions', () => {
    useChat.setState({
      targets: {
        [targetKey(1, '#dev')]: { networkId: 1, target: '#dev', kind: 'channel', unread: 3 },
      },
    })
    render(<AppShell />)
    expect(document.title).toBe('(3) bool')
  })

  it('shows the mention count with a bullet when there are mentions', () => {
    useChat.setState({
      targets: {
        [targetKey(1, '#dev')]: { networkId: 1, target: '#dev', kind: 'channel', unread: 3, mentions: 1 },
      },
    })
    render(<AppShell />)
    expect(document.title).toBe('(1) • bool')
  })

  it('excludes status/server targets from both counts', () => {
    useChat.setState({
      targets: {
        [targetKey(1, '*')]: { networkId: 1, target: '*', kind: 'status', unread: 9 },
      },
    })
    render(<AppShell />)
    expect(document.title).toBe('bool')
  })

  it('falls back to plain "bool" when nothing is unread', () => {
    render(<AppShell />)
    expect(document.title).toBe('bool')
  })
})
