import { describe, it, expect, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import { useChat } from '../store/chat-store.js'
import type { StoredMsg } from '@bool/shared'
import { MessageRow } from './MessageRow.js'

function msg(over: Partial<StoredMsg> & Pick<StoredMsg, 'id' | 'sender' | 'body' | 'ts'>): StoredMsg {
  return { kind: 'privmsg', target: '#bool', networkId: 1, ...over } as StoredMsg
}

beforeEach(() => {
  useChat.setState(useChat.getInitialState?.() ?? {}, true)
})

describe('MessageRow — system lines (Task 15)', () => {
  it('renders a kind:"system" message as a single muted .sys line', () => {
    const m = msg({ id: 1, sender: '', body: '→ ada joined', ts: Date.now(), kind: 'system' })
    const { container } = render(<MessageRow msg={m} />)
    const sys = container.querySelector('.sys')
    expect(sys).not.toBeNull()
    expect(sys?.textContent).toContain('ada joined')
  })

  it('renders no avatar/nick-head and no reply/reactions affordances for a system line', () => {
    const m = msg({ id: 1, sender: '', body: '← bob left', ts: Date.now(), kind: 'system', msgid: 'm1' })
    const { container } = render(<MessageRow msg={m} />)
    expect(container.querySelector('.msg-head')).toBeNull()
    expect(container.querySelector('.reply-btn')).toBeNull()
    expect(container.querySelector('.msg')).toBeNull()
    expect(container.querySelector('.cont')).toBeNull()
  })
})

describe('MessageRow — inline mention highlight + self-mention row tint (Task 15)', () => {
  it('wraps our nick in a .mention-inline chip', () => {
    useChat.setState({
      networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' } },
    })
    const m = msg({ id: 1, sender: 'ada', body: 'hey dmf: look at this', ts: Date.now() })
    const { container } = render(<MessageRow msg={m} grouped={false} />)
    const chip = container.querySelector('.mention-inline')
    expect(chip).not.toBeNull()
    expect(chip?.textContent).toBe('dmf')
  })

  it('adds "self-mention" to the row class when the body mentions our nick', () => {
    useChat.setState({
      networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' } },
    })
    const m = msg({ id: 1, sender: 'ada', body: 'hey dmf: look at this', ts: Date.now() })
    const { container } = render(<MessageRow msg={m} grouped={false} />)
    expect(container.querySelector('.msg.self-mention')).not.toBeNull()
  })

  it('does NOT add self-mention when the body does not mention our nick', () => {
    useChat.setState({
      networks: { 1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'dmf', connected: true, state: 'registered' } },
    })
    const m = msg({ id: 1, sender: 'ada', body: 'no mention here', ts: Date.now() })
    const { container } = render(<MessageRow msg={m} grouped={false} />)
    expect(container.querySelector('.self-mention')).toBeNull()
    expect(container.querySelector('.mention-inline')).toBeNull()
  })
})

describe('MessageRow — code fences (Task 15)', () => {
  it('renders a triple-backtick fence as a .code block with a .code-h language header', () => {
    const m = msg({ id: 1, sender: 'ada', body: '```python\nprint(1)\n```', ts: Date.now() })
    const { container } = render(<MessageRow msg={m} grouped={false} />)
    const block = container.querySelector('.code')
    expect(block).not.toBeNull()
    const header = container.querySelector('.code-h .lang')
    expect(header?.textContent).toBe('python')
    expect(block?.textContent).toContain('print(1)')
  })

  it('renders inline `code` spans as a monospace code chip (not a .code block)', () => {
    const m = msg({ id: 1, sender: 'ada', body: 'use `git rebase` carefully', ts: Date.now() })
    const { container } = render(<MessageRow msg={m} grouped={false} />)
    const inline = container.querySelector('code.code-inline')
    expect(inline).not.toBeNull()
    expect(inline?.textContent).toBe('git rebase')
    expect(container.querySelector('.code')).toBeNull()
  })
})
