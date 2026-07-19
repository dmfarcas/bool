// packages/client/src/dev-seed.test.ts
import { describe, it, expect } from 'vitest'
import { seedDemo, DEMO_FIXTURE } from './dev-seed.js'
import { useChat } from './store/chat-store.js'

describe('seedDemo', () => {
  it('populates the chat store with at least one network, target, and a selection', () => {
    seedDemo()
    const s = useChat.getState()
    expect(Object.keys(s.networks).length).toBeGreaterThan(0)
    expect(Object.keys(s.targets).length).toBeGreaterThan(0)
    expect(s.selected).not.toBeNull()
  })

  it('DEMO_FIXTURE has concrete, expected values', () => {
    expect(DEMO_FIXTURE.selected).toBe('1:#bool')
    expect(DEMO_FIXTURE.networks[1]?.name).toBe('Libera.Chat')
    expect('1:#bool' in DEMO_FIXTURE.targets).toBe(true)
    expect('1:#general' in DEMO_FIXTURE.targets).toBe(true)
    expect('1:ada' in DEMO_FIXTURE.targets).toBe(true)
  })

  it('seeds messages for the selected target into the store', () => {
    seedDemo()
    const s = useChat.getState()
    const msgs = s.messages['1:#bool'] ?? []
    expect(msgs.length).toBeGreaterThan(0)
    // Verify first message has the expected deterministic fields
    const first = msgs[0]
    expect(first?.sender).toBe('ada')
    expect(first?.ts).toBe(1_700_000_000_000)
    expect(first?.body).toBe('Welcome to #bool — the open-source IRC client!')
  })
})
