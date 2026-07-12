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
})
