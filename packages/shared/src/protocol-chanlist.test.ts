import { describe, it, expect } from 'vitest'
import { parseServerMessage } from './protocol.js'

describe('chan:list:results protocol', () => {
  it('parses a batch with channels and done:false', () => {
    const msg = parseServerMessage(JSON.stringify({
      type: 'chan:list:results',
      networkId: 1,
      channels: [{ name: '#a', users: 42, topic: 'welcome' }],
      done: false,
    }))
    expect(msg).toMatchObject({
      type: 'chan:list:results',
      networkId: 1,
      channels: [{ name: '#a', users: 42, topic: 'welcome' }],
      done: false,
    })
  })

  it('parses the terminal done:true message with an empty channels array', () => {
    const msg = parseServerMessage(JSON.stringify({
      type: 'chan:list:results',
      networkId: 1,
      channels: [],
      done: true,
    }))
    expect(msg).toMatchObject({ type: 'chan:list:results', channels: [], done: true })
  })

  it('rejects a batch missing required fields', () => {
    expect(() =>
      parseServerMessage(JSON.stringify({ type: 'chan:list:results', networkId: 1, channels: [] })),
    ).toThrow()
  })
})
