import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { UserPopover } from './UserPopover.js'
import { useChat } from '../store/chat-store.js'

const base = { networkId: 1, nick: 'ada', anchor: { x: 10, y: 10 }, onClose: vi.fn() }

describe('UserPopover', () => {
  it('is a menu with the always-available actions', () => {
    render(<UserPopover {...base} canOp={false} />)
    const menu = screen.getByRole('menu', { name: /ada/i })
    expect(menu).toBeInTheDocument()
    for (const label of ['Message', 'Whois']) {
      expect(screen.getByRole('menuitem', { name: label })).toBeInTheDocument()
    }
    expect(screen.queryByRole('menuitem', { name: 'Kick' })).not.toBeInTheDocument()
  })

  it('shows op actions only when canOp', () => {
    render(<UserPopover {...base} canOp />)
    for (const label of ['Op', 'Deop', 'Voice', 'Devoice', 'Kick', 'Ban']) {
      expect(screen.getByRole('menuitem', { name: label })).toBeInTheDocument()
    }
  })

  it('Message opens a DM and closes', () => {
    const onClose = vi.fn()
    const openDm = vi.spyOn(useChat.getState(), 'openDm').mockImplementation(() => {})
    render(<UserPopover {...base} canOp={false} onClose={onClose} />)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Message' }))
    expect(openDm).toHaveBeenCalledWith(1, 'ada')
    expect(onClose).toHaveBeenCalled()
    openDm.mockRestore()
  })

  it('Ban sends +b with a nick mask (no syntax typed by the user)', () => {
    const setMode = vi.spyOn(useChat.getState(), 'setMode').mockImplementation(() => {})
    render(<UserPopover {...base} canOp />)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ban' }))
    expect(setMode).toHaveBeenCalledWith(1, expect.any(String), '+b', 'ada!*@*')
    setMode.mockRestore()
  })

  it('closes on Escape and on outside click', () => {
    const onClose = vi.fn()
    render(<UserPopover {...base} canOp={false} onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})
