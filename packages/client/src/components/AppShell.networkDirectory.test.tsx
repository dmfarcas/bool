import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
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

describe('AppShell add-network entry point', () => {
  it('opening "Add network" from the rail shows the network directory (not the raw form)', () => {
    render(<AppShell />)
    fireEvent.click(screen.getByRole('button', { name: /add network/i }))
    act(() => vi.runAllTimers())
    // Directory front door: the curated catalog is visible…
    expect(screen.getByRole('button', { name: /libera\.chat/i })).toBeInTheDocument()
    // …and the raw Host field is NOT the front door (it's behind Advanced)
    expect(screen.queryByLabelText(/^host$/i)).not.toBeInTheDocument()
  })
})
