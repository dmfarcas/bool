// packages/client/src/components/ShortcutCheatsheet.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, renderHook, act } from '@testing-library/react'
import { ShortcutCheatsheet, useCheatsheetShortcut } from './ShortcutCheatsheet.js'
import { PALETTE_COMMANDS } from '../palette-commands.js'

describe('ShortcutCheatsheet', () => {
  it('is a labelled modal dialog listing keyboard shortcuts', () => {
    render(<ShortcutCheatsheet open onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: /keyboard shortcuts|cheatsheet/i })
    expect(dialog).toHaveAttribute('aria-modal')
    // The palette shortcut is documented, rendered inside <kbd>.
    expect(screen.getAllByText((_t, el) => el?.tagName.toLowerCase() === 'kbd').length).toBeGreaterThan(0)
  })

  it('lists every command from the catalog (no drift)', () => {
    render(<ShortcutCheatsheet open onClose={() => {}} />)
    for (const c of PALETTE_COMMANDS) {
      expect(screen.getByText(c.name)).toBeInTheDocument()
    }
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    render(<ShortcutCheatsheet open onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })

  it('renders nothing when closed', () => {
    render(<ShortcutCheatsheet open={false} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('useCheatsheetShortcut', () => {
  it('opens on "?" when not typing in an input/textarea', () => {
    const { result } = renderHook(() => useCheatsheetShortcut())
    expect(result.current[0]).toBe(false)
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' })) })
    expect(result.current[0]).toBe(true)
  })

  it('does NOT open when the event target is an input', () => {
    const { result } = renderHook(() => useCheatsheetShortcut())
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }))
    })
    expect(result.current[0]).toBe(false)
    input.remove()
  })
})
