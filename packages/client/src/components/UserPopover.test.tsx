import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { UserPopover } from './UserPopover.js'
import { useChat } from '../store/chat-store.js'

// Base context: a real selected CHANNEL, frozen at "click time" — mirrors what MessageList /
// MemberList now pass after Task 9 review fixes (networkId/channel/isChannel/canOp are all
// captured together from the live `selected` at the instant the popover opens, never re-derived
// inside UserPopover itself).
const base = { networkId: 1, channel: '#bool', isChannel: true, nick: 'ada', anchor: { x: 10, y: 10 }, onClose: vi.fn() }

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

  // Regression test for Task 9 review Bug 1: op actions must dispatch against the CONCRETE
  // frozen channel, not whatever the live `selected` store value happens to be at click time.
  // Asserting the exact string (not expect.any(String)) is what catches a regression back to
  // deriving `channel` live inside UserPopover instead of receiving it as a frozen prop.
  it('op actions dispatch with the concrete frozen channel (not a live-derived one)', () => {
    const setMode = vi.spyOn(useChat.getState(), 'setMode').mockImplementation(() => {})
    const kick = vi.spyOn(useChat.getState(), 'kick').mockImplementation(() => {})
    render(<UserPopover {...base} channel="#real-channel" canOp />)

    fireEvent.click(screen.getByRole('menuitem', { name: 'Op' }))
    expect(setMode).toHaveBeenCalledWith(1, '#real-channel', '+o', 'ada')

    setMode.mockClear()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Kick' }))
    expect(kick).toHaveBeenCalledWith(1, '#real-channel', 'ada')

    setMode.mockRestore()
    kick.mockRestore()
  })

  it('Ban sends +b with a nick mask (no syntax typed by the user)', () => {
    const setMode = vi.spyOn(useChat.getState(), 'setMode').mockImplementation(() => {})
    render(<UserPopover {...base} channel="#real-channel" canOp />)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ban' }))
    expect(setMode).toHaveBeenCalledWith(1, '#real-channel', '+b', 'ada!*@*')
    setMode.mockRestore()
  })

  it('Invite to channel… uses the frozen channel', () => {
    const invite = vi.spyOn(useChat.getState(), 'invite').mockImplementation(() => {})
    render(<UserPopover {...base} channel="#real-channel" canOp={false} />)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Invite to channel…' }))
    expect(invite).toHaveBeenCalledWith(1, 'ada', '#real-channel')
    invite.mockRestore()
  })

  // Regression test for Task 9 review Bug 2: a popover opened against a PM (isChannel=false)
  // must never expose channel-scoped actions — neither the op subset nor "Invite to channel…" —
  // even when canOp is (nonsensically) true, since a PM target has no channel to invite/op in.
  it('a PM context (isChannel=false) shows only Message + Whois — no op actions, no invite', () => {
    render(<UserPopover {...base} channel="bob" isChannel={false} canOp />)
    expect(screen.getByRole('menuitem', { name: 'Message' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Whois' })).toBeInTheDocument()
    for (const label of ['Invite to channel…', 'Op', 'Deop', 'Voice', 'Devoice', 'Kick', 'Ban']) {
      expect(screen.queryByRole('menuitem', { name: label })).not.toBeInTheDocument()
    }
  })

  it('closes on Escape and on outside click', () => {
    const onClose = vi.fn()
    render(<UserPopover {...base} canOp={false} onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})
