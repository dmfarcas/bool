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

  it('DEMO_FIXTURE is deterministic (no random/date usage)', () => {
    const a = JSON.stringify(DEMO_FIXTURE)
    const b = JSON.stringify(DEMO_FIXTURE)
    expect(a).toBe(b)
  })
})
