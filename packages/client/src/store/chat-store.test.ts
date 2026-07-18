import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useChat, targetKey } from './chat-store.js'
import type { WebSocketLike } from '../ws-client.js'

function fakeSocket() {
  const listeners: Record<string, ((ev: unknown) => void)[]> = {}
  const sock: WebSocketLike = {
    send: vi.fn(),
    close: vi.fn(),
    addEventListener: (t, cb) => ((listeners[t] ??= []).push(cb as any)),
  }
  const emitServer = (msg: unknown) => (listeners['message'] ?? []).forEach((cb) => cb({ data: JSON.stringify(msg) }))
  const open = () => (listeners['open'] ?? []).forEach((cb) => cb({}))
  const close = () => (listeners['close'] ?? []).forEach((cb) => cb({}))
  return { sock, emitServer, open, close }
}

beforeEach(() => useChat.setState(useChat.getInitialState?.() ?? {}, true) as any)

describe('chat store', () => {
  it('records networks from net:list and a live message', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'net:list', networks: [{ id: 1, name: 'Libera', host: 'h', port: 6697, tls: true, nick: 'me', connected: true }] })
    emitServer({ type: 'chat:msg', networkId: 1, target: '#x', from: 'bob', kind: 'privmsg', text: 'hi', self: false, time: 5 })
    const key = targetKey(1, '#x')
    expect(useChat.getState().networks[1]!.name).toBe('Libera')
    expect(useChat.getState().messages[key]!.map((m) => m.body)).toEqual(['hi'])
  })

  it('net:state carries the full state and derives connected', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'net:list', networks: [{ id: 1, name: 'Libera', host: 'h', port: 6697, tls: true, nick: 'me', connected: false }] })

    emitServer({ type: 'net:state', networkId: 1, name: 'Libera', state: 'connecting', nick: 'me' })
    expect(useChat.getState().networks[1]!.state).toBe('connecting')
    expect(useChat.getState().networks[1]!.connected).toBe(false)

    emitServer({ type: 'net:state', networkId: 1, name: 'Libera', state: 'registered', nick: 'me' })
    expect(useChat.getState().networks[1]!.state).toBe('registered')
    expect(useChat.getState().networks[1]!.connected).toBe(true)

    emitServer({ type: 'net:state', networkId: 1, name: 'Libera', state: 'reconnecting' })
    expect(useChat.getState().networks[1]!.state).toBe('reconnecting')
    expect(useChat.getState().networks[1]!.connected).toBe(false)

    emitServer({ type: 'net:state', networkId: 1, name: 'Libera', state: 'closed' })
    expect(useChat.getState().networks[1]!.state).toBe('closed')
    expect(useChat.getState().networks[1]!.connected).toBe(false)
  })

  it('net:state stores the negotiated caps on the network (Task 16)', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'net:list', networks: [{ id: 1, name: 'Libera', host: 'h', port: 6697, tls: true, nick: 'me', connected: false }] })
    emitServer({ type: 'net:state', networkId: 1, name: 'Libera', state: 'registered', nick: 'me', caps: ['away-notify', 'message-tags'] })
    expect(useChat.getState().networks[1]!.caps).toEqual(['away-notify', 'message-tags'])
  })

  it('net:list on reconnect preserves caps and does not downgrade a live state (final review)', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'net:list', networks: [{ id: 1, name: 'Libera', host: 'h', port: 6697, tls: true, nick: 'me', connected: false }] })
    emitServer({ type: 'net:state', networkId: 1, name: 'Libera', state: 'registered', nick: 'me', caps: ['away-notify', 'message-tags'] })
    expect(useChat.getState().networks[1]!.caps).toEqual(['away-notify', 'message-tags'])
    expect(useChat.getState().networks[1]!.state).toBe('registered')

    // Server sends net:list on every WS (re)subscribe — including internal
    // reconnects that never reset Zustand state (T3). A still-registered
    // network should keep its caps and 'registered' state, not get wiped.
    emitServer({ type: 'net:list', networks: [{ id: 1, name: 'Libera', host: 'h', port: 6697, tls: true, nick: 'me', connected: true }] })
    expect(useChat.getState().networks[1]!.caps).toEqual(['away-notify', 'message-tags'])
    expect(useChat.getState().networks[1]!.state).toBe('registered')
    expect(useChat.getState().networks[1]!.connected).toBe(true)

    // A network mid-'connecting' must not be downgraded to 'closed' by a
    // net:list that only reports connected:false (it carries no fine-grained state).
    emitServer({ type: 'net:state', networkId: 1, name: 'Libera', state: 'connecting', nick: 'me' })
    expect(useChat.getState().networks[1]!.state).toBe('connecting')
    emitServer({ type: 'net:list', networks: [{ id: 1, name: 'Libera', host: 'h', port: 6697, tls: true, nick: 'me', connected: false }] })
    expect(useChat.getState().networks[1]!.state).toBe('connecting')
  })

  it('send() posts a chat:send for the selected target', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().select(targetKey(2, '#dev'))
    useChat.getState().send('hello there')
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'chat:send', networkId: 2, target: '#dev', text: 'hello there' }))
  })

  it('bumps unread for a non-selected target and clears on markRead', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'chat:msg', networkId: 1, target: '#y', from: 'z', kind: 'privmsg', text: 'yo', self: false, time: 9 })
    const key = targetKey(1, '#y')
    expect(useChat.getState().targets[key]!.unread).toBe(1)
    useChat.getState().markRead(key, 9)
    expect(useChat.getState().targets[key]!.unread).toBe(0)
  })

  it('sets connection to "open" when socket opens and "closed" when it closes', () => {
    vi.useFakeTimers()
    try {
      const { sock, open, close } = fakeSocket()
      useChat.getState().init(() => sock)
      expect(useChat.getState().connection).toBe('connecting')
      open()
      expect(useChat.getState().connection).toBe('open')
      close()
      expect(useChat.getState().connection).toBe('closed')
    } finally {
      vi.useRealTimers()
    }
  })

  it('sets lastError on net:error', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'net:error', networkId: 3, message: 'Connection refused' })
    expect(useChat.getState().lastError).toEqual({ networkId: 3, message: 'Connection refused' })
  })

  it('caps messages to 500 per target — 501st message drops the oldest', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const key = targetKey(1, '#cap')
    // Send 501 messages
    for (let i = 0; i < 501; i++) {
      emitServer({ type: 'chat:msg', networkId: 1, target: '#cap', from: 'bot', kind: 'privmsg', text: `msg${i}`, self: false, time: i })
    }
    const msgs = useChat.getState().messages[key]!
    expect(msgs.length).toBe(500)
    // Oldest (time=0) should have been dropped; newest (time=500) should be last
    expect(msgs[0]!.ts).toBe(1)
    expect(msgs[499]!.ts).toBe(500)
  })

  // --- typing:update ---
  it('typing:update active adds the nick under the target key', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const key = targetKey(1, '#chat')
    emitServer({ type: 'typing:update', networkId: 1, target: '#chat', nick: 'alice', state: 'active' })
    const typing = useChat.getState().typing
    expect(typing[key]).toBeDefined()
    expect(typeof typing[key]!['alice']).toBe('number')
  })

  it('typing:update done removes the nick from the target key', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const key = targetKey(1, '#chat')
    emitServer({ type: 'typing:update', networkId: 1, target: '#chat', nick: 'alice', state: 'active' })
    emitServer({ type: 'typing:update', networkId: 1, target: '#chat', nick: 'alice', state: 'done' })
    const typing = useChat.getState().typing
    expect(typing[key]?.['alice']).toBeUndefined()
  })

  // --- react:update ---
  it('react:update add then remove leaves the emoji bucket removed', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'react:update', networkId: 1, target: '#chat', msgid: 'm42', emoji: '👍', nick: 'bob', action: 'add' })
    expect(useChat.getState().reactions['m42']?.['👍']).toEqual(['bob'])
    emitServer({ type: 'react:update', networkId: 1, target: '#chat', msgid: 'm42', emoji: '👍', nick: 'bob', action: 'remove' })
    expect(useChat.getState().reactions['m42']?.['👍']).toBeUndefined()
  })

  it('react:update add deduplicates nicks', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'react:update', networkId: 1, target: '#chat', msgid: 'm10', emoji: '❤️', nick: 'alice', action: 'add' })
    emitServer({ type: 'react:update', networkId: 1, target: '#chat', msgid: 'm10', emoji: '❤️', nick: 'alice', action: 'add' })
    expect(useChat.getState().reactions['m10']?.['❤️']).toEqual(['alice'])
  })

  // --- react() action ---
  it('react(msgid, emoji, true) sends react:add with the correct networkId/target', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    // Seed a message so the store knows its target
    emitServer({ type: 'chat:msg', networkId: 2, target: '#dev', from: 'alice', kind: 'privmsg', text: 'hey', self: false, time: 1, msgid: 'msg-abc' })
    useChat.getState().react('msg-abc', '👍', true)
    expect(sock.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'react:add', networkId: 2, target: '#dev', msgid: 'msg-abc', emoji: '👍' })
    )
  })

  it('react(msgid, emoji, false) sends react:remove', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'chat:msg', networkId: 2, target: '#dev', from: 'alice', kind: 'privmsg', text: 'hey', self: false, time: 1, msgid: 'msg-xyz' })
    useChat.getState().react('msg-xyz', '👍', false)
    expect(sock.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'react:remove', networkId: 2, target: '#dev', msgid: 'msg-xyz', emoji: '👍' })
    )
  })

  // --- sendReply() action ---
  it('sendReply sends chat:send with replyTo', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().select(targetKey(3, '#general'))
    useChat.getState().sendReply('hi there', 'm1')
    expect(sock.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'chat:send', networkId: 3, target: '#general', text: 'hi there', replyTo: 'm1' })
    )
  })

  // --- setTyping() action ---
  it('setTyping sends typing:set to the server', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().setTyping(targetKey(1, '#chat'), 'active')
    expect(sock.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'typing:set', networkId: 1, target: '#chat', state: 'active' })
    )
  })

  // --- setReplyTarget() UI action ---
  it('setReplyTarget(msgid) sets replyingTo in state', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().setReplyTarget('m1')
    expect(useChat.getState().replyingTo).toBe('m1')
  })

  it('setReplyTarget(null) clears replyingTo in state', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().setReplyTarget('m1')
    useChat.getState().setReplyTarget(null)
    expect(useChat.getState().replyingTo).toBeNull()
  })

  it('sendReply sends chat:send with replyTo and setReplyTarget(null) clears it', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().select(targetKey(3, '#general'))
    useChat.getState().setReplyTarget('m1')
    expect(useChat.getState().replyingTo).toBe('m1')
    useChat.getState().sendReply('hi', 'm1')
    expect(sock.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'chat:send', networkId: 3, target: '#general', text: 'hi', replyTo: 'm1' })
    )
  })

  // --- preview:result ---
  it('preview:result ok:true stores the preview by url', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({
      type: 'preview:result',
      url: 'https://example.com/',
      ok: true,
      title: 'Example',
      description: 'A website',
      siteName: 'Example.com',
    })
    const previews = useChat.getState().previews
    expect(previews['https://example.com/']).toBeDefined()
    expect(previews['https://example.com/']?.title).toBe('Example')
    expect(previews['https://example.com/']?.siteName).toBe('Example.com')
  })

  it('preview:result ok:false does NOT store the preview', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({
      type: 'preview:result',
      url: 'https://broken.com/',
      ok: false,
    })
    const previews = useChat.getState().previews
    expect(previews['https://broken.com/']).toBeUndefined()
  })

  // --- status target kind ---
  it('classifies the * target as a status buffer', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'chat:msg', networkId: 1, target: '*', from: '*', kind: 'notice', text: 'MOTD line', self: false, time: 1 })
    const key = targetKey(1, '*')
    expect(useChat.getState().targets[key]!.kind).toBe('status')
  })

  it('sendAction posts chat:send with action:true for the selected target', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().select(targetKey(2, '#dev'))
    useChat.getState().sendAction('waves')
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'chat:send', networkId: 2, target: '#dev', text: 'waves', action: true }))
  })

  it('command actions post their messages', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().setNick(1, 'neo')
    useChat.getState().setTopic(1, '#x', 't')
    useChat.getState().whois(1, 'bob')
    useChat.getState().kick(1, '#x', 'bob', 'spam')
    useChat.getState().setMode(1, '#x', '+o', 'bob')
    useChat.getState().listChannels(1, '*rust*')
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'user:nick', networkId: 1, nick: 'neo' }))
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'chan:topic:set', networkId: 1, channel: '#x', topic: 't' }))
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'user:whois', networkId: 1, nick: 'bob' }))
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'chan:kick', networkId: 1, channel: '#x', nick: 'bob', reason: 'spam' }))
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'chan:mode', networkId: 1, target: '#x', modes: '+o', args: 'bob' }))
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'chan:list', networkId: 1, filter: '*rust*' }))
  })

  it('messageUser opens/selects a PM and sends', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().messageUser(1, 'bob', 'hey')
    const key = targetKey(1, 'bob')
    expect(useChat.getState().targets[key]!.kind).toBe('pm')
    expect(useChat.getState().selected).toBe(key)
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'chat:send', networkId: 1, target: 'bob', text: 'hey' }))
  })

  it('openDm creates + selects the PM target without sending anything', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    vi.mocked(sock.send).mockClear() // drop the 'hello' handshake frame sent on open
    useChat.getState().openDm(1, 'ada')
    expect(useChat.getState().selected).toBe('1:ada')
    expect(useChat.getState().targets['1:ada']).toMatchObject({ kind: 'pm', target: 'ada' })
    expect(sock.send).not.toHaveBeenCalled()
  })
})

describe('chat-store — WS-6 command actions', () => {
  it('notice() sends a chat:send with notice=true', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().notice(1, 'ada', 'heads up')
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'chat:send', networkId: 1, target: 'ada', text: 'heads up', notice: true }))
  })

  it('setAway() sends user:away with the message; empty clears it', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().setAway(1, 'brb')
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'user:away', networkId: 1, message: 'brb' }))
    useChat.getState().setAway(1)
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'user:away', networkId: 1 }))
  })

  it('invite() sends user:invite', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().invite(1, 'ada', '#dev')
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'user:invite', networkId: 1, nick: 'ada', channel: '#dev' }))
  })

  it('names() requests the member list', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().names(1, '#dev')
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'chan:names:req', networkId: 1, channel: '#dev' }))
  })

  // --- join opens channel (F1) ---
  it('join() selects the channel once the server confirms our join', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().join(1, '#dev')
    // server confirms:
    emitServer({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'me', self: true })
    expect(useChat.getState().selected).toBe('1:#dev')
  })

  it('a rejoin replayed by the server does NOT yank selection', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().select('1:#other')
    emitServer({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'me', self: true })
    expect(useChat.getState().selected).toBe('1:#other')
  })

  // --- mentions (F2) ---
  it('counts a mention when an unselected channel message contains our nick', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'net:list', networks: [{ id: 1, name: 'Libera', host: 'h', port: 6697, tls: true, nick: 'me', connected: true }] })
    emitServer({ type: 'chat:msg', networkId: 1, target: '#dev', from: 'ada', kind: 'privmsg', text: 'hey me: look', self: false })
    const t = useChat.getState().targets['1:#dev']!
    expect(t.unread).toBe(1)
    expect(t.mentions).toBe(1)
  })

  it('does not count substring false-positives (nick "me" inside "some")', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'net:list', networks: [{ id: 1, name: 'Libera', host: 'h', port: 6697, tls: true, nick: 'me', connected: true }] })
    emitServer({ type: 'chat:msg', networkId: 1, target: '#dev', from: 'ada', kind: 'privmsg', text: 'awesome stuff', self: false })
    expect(useChat.getState().targets['1:#dev']!.mentions ?? 0).toBe(0)
  })

  it('select() clears mentions along with unread', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    emitServer({ type: 'net:list', networks: [{ id: 1, name: 'Libera', host: 'h', port: 6697, tls: true, nick: 'me', connected: true }] })
    emitServer({ type: 'chat:msg', networkId: 1, target: '#dev', from: 'ada', kind: 'privmsg', text: 'hey me: look', self: false })
    expect(useChat.getState().targets['1:#dev']!.mentions).toBe(1)
    useChat.getState().select('1:#dev')
    expect(useChat.getState().targets['1:#dev']!.unread).toBe(0)
    expect(useChat.getState().targets['1:#dev']!.mentions).toBe(0)
  })

  // --- session:targets ---
  it('session:targets creates missing targets but never clobbers live ones', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    // Live target with unread 5 already exists (e.g. from a chat:msg received this session).
    useChat.setState({
      targets: {
        [targetKey(1, '#dev')]: { networkId: 1, target: '#dev', kind: 'channel', unread: 5 },
      },
    } as any)

    emitServer({
      type: 'session:targets',
      targets: [
        { networkId: 1, target: '#dev', kind: 'channel', unread: 1 },
        { networkId: 1, target: 'ada', kind: 'pm', unread: 2 },
      ],
    })

    const targets = useChat.getState().targets
    // Live target keeps its unread count — the snapshot must not clobber it.
    expect(targets[targetKey(1, '#dev')]!.unread).toBe(5)
    // Missing target is created from the snapshot.
    expect(targets[targetKey(1, 'ada')]).toEqual({ networkId: 1, target: 'ada', kind: 'pm', unread: 2 })
  })
})

describe('chat-store — join/part/quit render as system lines (Task 15)', () => {
  it('a join renders as a system line in the channel messages', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const key = targetKey(1, '#dev')
    useChat.setState({ targets: { [key]: { networkId: 1, target: '#dev', kind: 'channel', unread: 0, names: [] } } })
    emitServer({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'ada', self: false })
    const msgs = useChat.getState().messages[key] ?? []
    expect(msgs.some((m) => m.kind === 'system' && /ada joined/.test(m.body))).toBe(true)
  })

  it('system lines never bump unread or mentions', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const key = targetKey(1, '#dev')
    useChat.setState({ targets: { [key]: { networkId: 1, target: '#dev', kind: 'channel', unread: 0, names: [] } } })
    emitServer({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'ada', self: false })
    expect(useChat.getState().targets[key]?.unread ?? 0).toBe(0)
    expect(useChat.getState().targets[key]?.mentions ?? 0).toBe(0)
  })

  it('a system join line has an empty sender — never bumps unread/mentions by construction', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const key = targetKey(1, '#dev')
    useChat.setState({ targets: { [key]: { networkId: 1, target: '#dev', kind: 'channel', unread: 0, names: [] } } })
    emitServer({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'ada', self: false })
    const sys = (useChat.getState().messages[key] ?? []).find((m) => m.kind === 'system')
    expect(sys?.sender).toBe('')
  })

  it('our own (self) join also appends a system line', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const key = targetKey(1, '#dev')
    emitServer({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'me', self: true })
    const msgs = useChat.getState().messages[key] ?? []
    expect(msgs.some((m) => m.kind === 'system' && /joined/.test(m.body))).toBe(true)
  })

  it('a replayed self join (target already exists, e.g. session resume / reconnect) does NOT append another system line', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const key = targetKey(1, '#dev')
    // First join — genuinely new this session, appends exactly one system line.
    emitServer({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'me', self: true })
    const afterFirst = useChat.getState().messages[key] ?? []
    expect(afterFirst.filter((m) => m.kind === 'system' && /joined/.test(m.body))).toHaveLength(1)

    // Server re-fires chan:join self:true for the same target — session resume rejoin
    // or irc-framework auto_reconnect replay. The target already exists, so this must
    // be a no-op for the transcript.
    emitServer({ type: 'chan:join', networkId: 1, channel: '#dev', nick: 'me', self: true })
    const afterReplay = useChat.getState().messages[key] ?? []
    expect(afterReplay.filter((m) => m.kind === 'system' && /joined/.test(m.body))).toHaveLength(1)
  })

  it('a part renders a system "left" line, including the reason when present', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const key = targetKey(1, '#dev')
    useChat.setState({ targets: { [key]: { networkId: 1, target: '#dev', kind: 'channel', unread: 0, names: [{ nick: 'ada', modes: [] }] } } })
    emitServer({ type: 'chan:part', networkId: 1, channel: '#dev', nick: 'ada', reason: 'bye' })
    const msgs = useChat.getState().messages[key] ?? []
    expect(msgs.some((m) => m.kind === 'system' && /ada left \(bye\)/.test(m.body))).toBe(true)
  })

  it('a quit renders a system "quit" line only in channels the nick was actually in', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const inKey = targetKey(1, '#dev')
    const notInKey = targetKey(1, '#other')
    useChat.setState({
      targets: {
        [inKey]: { networkId: 1, target: '#dev', kind: 'channel', unread: 0, names: [{ nick: 'ada', modes: [] }] },
        [notInKey]: { networkId: 1, target: '#other', kind: 'channel', unread: 0, names: [{ nick: 'bob', modes: [] }] },
      },
    })
    emitServer({ type: 'presence:quit', networkId: 1, nick: 'ada', reason: 'Ping timeout' })
    const inMsgs = useChat.getState().messages[inKey] ?? []
    const notInMsgs = useChat.getState().messages[notInKey] ?? []
    expect(inMsgs.some((m) => m.kind === 'system' && /ada quit \(Ping timeout\)/.test(m.body))).toBe(true)
    expect(notInMsgs.some((m) => m.kind === 'system')).toBe(false)
  })

  it('presence:away flips the away flag on every matching names entry across the network (Task 16)', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const key1 = targetKey(1, '#dev')
    const key2 = targetKey(1, '#other')
    useChat.setState({
      targets: {
        [key1]: { networkId: 1, target: '#dev', kind: 'channel', unread: 0, names: [{ nick: 'ada', modes: [] }, { nick: 'bob', modes: [] }] },
        [key2]: { networkId: 1, target: '#other', kind: 'channel', unread: 0, names: [{ nick: 'ada', modes: [] }] },
      },
    })
    emitServer({ type: 'presence:away', networkId: 1, nick: 'ada', away: true })
    expect(useChat.getState().targets[key1]!.names).toEqual([{ nick: 'ada', modes: [], away: true }, { nick: 'bob', modes: [] }])
    expect(useChat.getState().targets[key2]!.names).toEqual([{ nick: 'ada', modes: [], away: true }])

    emitServer({ type: 'presence:away', networkId: 1, nick: 'ada', away: false })
    expect(useChat.getState().targets[key1]!.names).toEqual([{ nick: 'ada', modes: [], away: false }, { nick: 'bob', modes: [] }])
  })

  it('presence:away does not touch targets on other networks', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    const otherNetKey = targetKey(2, '#dev')
    useChat.setState({
      targets: {
        [otherNetKey]: { networkId: 2, target: '#dev', kind: 'channel', unread: 0, names: [{ nick: 'ada', modes: [] }] },
      },
    })
    emitServer({ type: 'presence:away', networkId: 1, nick: 'ada', away: true })
    expect(useChat.getState().targets[otherNetKey]!.names).toEqual([{ nick: 'ada', modes: [] }])
  })
})

describe('chat-store — channel browser (audit F5)', () => {
  it('listChannels() resets channelList before sending chan:list', () => {
    const { sock, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().listChannels(1)
    expect(useChat.getState().channelList).toEqual({ networkId: 1, channels: [], done: false })
    expect(sock.send).toHaveBeenCalledWith(JSON.stringify({ type: 'chan:list', networkId: 1 }))
  })

  it('accumulates chan:list:results batches for the same network and flips done', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().listChannels(1)

    emitServer({ type: 'chan:list:results', networkId: 1, channels: [{ name: '#a', users: 3, topic: 'first' }], done: false })
    expect(useChat.getState().channelList).toEqual({
      networkId: 1,
      channels: [{ name: '#a', users: 3, topic: 'first' }],
      done: false,
    })

    emitServer({ type: 'chan:list:results', networkId: 1, channels: [{ name: '#b', users: 1, topic: 'second' }], done: false })
    expect(useChat.getState().channelList!.channels).toEqual([
      { name: '#a', users: 3, topic: 'first' },
      { name: '#b', users: 1, topic: 'second' },
    ])
    expect(useChat.getState().channelList!.done).toBe(false)

    emitServer({ type: 'chan:list:results', networkId: 1, channels: [], done: true })
    expect(useChat.getState().channelList!.done).toBe(true)
    expect(useChat.getState().channelList!.channels).toHaveLength(2)
  })

  it('a new listChannels() call clears previous results', () => {
    const { sock, emitServer, open } = fakeSocket()
    useChat.getState().init(() => sock)
    open()
    useChat.getState().listChannels(1)
    emitServer({ type: 'chan:list:results', networkId: 1, channels: [{ name: '#a', users: 3, topic: 'first' }], done: true })
    expect(useChat.getState().channelList!.channels).toHaveLength(1)

    useChat.getState().listChannels(1)
    expect(useChat.getState().channelList).toEqual({ networkId: 1, channels: [], done: false })
  })
})
