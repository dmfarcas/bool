import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render } from '@testing-library/react'
import { useChat } from '../store/chat-store.js'
import { AppShell } from './AppShell.js'

beforeEach(() => {
  vi.useFakeTimers()
  useChat.setState((useChat as any).getInitialState?.() ?? {}, true)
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
