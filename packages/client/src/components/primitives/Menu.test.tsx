// packages/client/src/components/primitives/Menu.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useRef } from 'react'
import { Menu } from './Menu.js'

function Harness({ onClose }: { onClose: () => void }) {
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={trigger}>open</button>
      <Menu open onClose={onClose} trigger={trigger} label="Account">
        <button role="menuitem">Sign out</button>
      </Menu>
    </>
  )
}

function TwoItemHarness({ onClose }: { onClose: () => void }) {
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={trigger}>open</button>
      <Menu open onClose={onClose} trigger={trigger} label="Nav">
        <button role="menuitem">A</button>
        <button role="menuitem">B</button>
      </Menu>
    </>
  )
}

describe('Menu', () => {
  it('renders a role=menu with an accessible name and its items', () => {
    render(<Harness onClose={() => {}} />)
    const menu = screen.getByRole('menu', { name: 'Account' })
    expect(menu).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('ArrowDown moves focus to next item and wraps; ArrowUp moves to previous and wraps', () => {
    render(<TwoItemHarness onClose={() => {}} />)
    const menu = screen.getByRole('menu', { name: 'Nav' })
    const itemA = screen.getByRole('menuitem', { name: 'A' })
    const itemB = screen.getByRole('menuitem', { name: 'B' })

    // On open, first item receives focus
    expect(document.activeElement).toBe(itemA)

    // ArrowDown from A → focus B
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(itemB)

    // ArrowDown from B → wraps back to A
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(itemA)

    // ArrowUp from A → wraps to B
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(itemB)

    // ArrowUp from B → moves to A
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(itemA)
  })
})
