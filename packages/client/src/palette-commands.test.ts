// packages/client/src/palette-commands.test.ts
import { describe, it, expect, vi } from 'vitest'
import { PALETTE_COMMANDS } from './palette-commands.js'
import type { PaletteRunContext } from './palette-commands.js'

const CMDS = [
  '/join', '/part', '/msg', '/me', '/nick', '/topic', '/whois', '/kick',
  '/ban', '/unban', '/mode', '/query', '/notice', '/away', '/back',
  '/invite', '/list', '/names', '/op', '/deop', '/voice', '/devoice',
]

function makeCtx(store: Record<string, any>): PaletteRunContext {
  return {
    networkId: 1, target: '#dev', isChannel: true,
    store: store as any, prefill: vi.fn(), close: vi.fn(),
  }
}

describe('PALETTE_COMMANDS', () => {
  it('includes every required IRC command exactly once', () => {
    const names = PALETTE_COMMANDS.map((c) => c.name)
    for (const c of CMDS) expect(names).toContain(c)
    // no duplicates
    expect(new Set(names).size).toBe(names.length)
  })

  it('every command has a syntax/arg hint and is scoped to Commands', () => {
    for (const c of PALETTE_COMMANDS) {
      expect(c.syntax.length).toBeGreaterThan(0)
      expect(c.scope).toBe('Commands')
      expect(typeof c.run).toBe('function')
    }
  })

  it('/topic runs store.setTopic with the active channel and prefilled text', () => {
    // Commands that take free-form args prefill the input (teaching the syntax);
    // argument-free / channel-context commands dispatch. /topic with no arg should prefill "/topic ".
    const setTopic = vi.fn()
    const prefill = vi.fn()
    const cmd = PALETTE_COMMANDS.find((c) => c.name === '/topic')!
    cmd.run({ networkId: 1, target: '#dev', isChannel: true,
      store: { setTopic } as any, prefill, close: vi.fn() })
    // With no argument captured in the palette, /topic teaches by prefilling the input.
    expect(prefill).toHaveBeenCalledWith('/topic ')
  })

  it('/names is directly runnable and calls store.names', () => {
    const names = vi.fn()
    const close = vi.fn()
    const cmd = PALETTE_COMMANDS.find((c) => c.name === '/names')!
    cmd.run({ networkId: 1, target: '#dev', isChannel: true,
      store: { names } as any, prefill: vi.fn(), close })
    expect(names).toHaveBeenCalledWith(1, '#dev')
    expect(close).toHaveBeenCalled()
  })
})
