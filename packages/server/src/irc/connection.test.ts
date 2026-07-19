import { describe, it, expect, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { IrcConnection, type IrcClientLike } from './connection.js'
import type { ServerMessage } from '@bool/shared'

function fakeClient() {
  const ee = new EventEmitter() as EventEmitter & IrcClientLike
  ;(ee as any).user = { nick: 'bool' }
  ;(ee as any).network = { name: 'TestNet', cap: { enabled: [], isEnabled: () => false } }
  ee.connect = vi.fn()
  ee.say = vi.fn()
  ee.tagmsg = vi.fn()
  ee.join = vi.fn()
  ee.part = vi.fn()
  ee.quit = vi.fn()
  ee.changeNick = vi.fn()
  ee.raw = vi.fn()
  ee.removeAllListeners = vi.fn((...args: any[]) => {
    // Also call the real EventEmitter removeAllListeners so listeners are actually removed
    EventEmitter.prototype.removeAllListeners.apply(ee, args)
    return ee as any
  })
  return ee
}

function makeConn() {
  const client = fakeClient()
  const out: ServerMessage[] = []
  const conn = new IrcConnection(
    1,
    { name: 'TestNet', host: 'h', port: 6697, tls: true, nick: 'bool' },
    (m) => out.push(m),
    () => client,
  )
  conn.connect()
  return { conn, client, out }
}

describe('IrcConnection', () => {
  it('emits net:state connecting then registered', () => {
    const { client, out } = makeConn()
    client.emit('registered', { nick: 'bool' })
    expect(out[0]).toMatchObject({ type: 'net:state', state: 'connecting' })
    expect(out.some((m) => m.type === 'net:state' && (m as any).state === 'registered')).toBe(true)
  })

  it('maps a channel privmsg to chat:msg (self=false)', () => {
    const { client, out } = makeConn()
    client.emit('message', { type: 'privmsg', nick: 'bob', target: '#x', message: 'hi', tags: { msgid: 'm1' }, time: 99 })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg).toMatchObject({ type: 'chat:msg', target: '#x', from: 'bob', kind: 'privmsg', text: 'hi', self: false, msgid: 'm1', time: 99 })
  })

  it('marks self=true when the sender is our own nick (echo-message)', () => {
    const { client, out } = makeConn()
    client.emit('message', { type: 'privmsg', nick: 'bool', target: '#x', message: 'me', tags: {} })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg.self).toBe(true)
  })

  it('maps join/part/quit/nick/topic/userlist', () => {
    const { client, out } = makeConn()
    client.emit('join', { nick: 'bob', channel: '#x' })
    client.emit('userlist', { channel: '#x', users: [{ nick: 'bob', modes: ['o'] }] })
    client.emit('part', { nick: 'bob', channel: '#x', message: 'bye' })
    client.emit('quit', { nick: 'bob', message: 'zzz' })
    client.emit('nick', { nick: 'bob', new_nick: 'bobby' })
    client.emit('topic', { channel: '#x', topic: 'hello' })
    const types = out.map((m) => m.type)
    expect(types).toEqual(expect.arrayContaining(['chan:join', 'chan:names', 'chan:part', 'presence:quit', 'presence:nick', 'chan:topic']))
  })

  it('say() delegates to the client', () => {
    const { conn, client } = makeConn()
    conn.say('#x', 'hello')
    expect(client.say).toHaveBeenCalledWith('#x', 'hello')
  })

  it('disconnect() calls removeAllListeners and quit on the client', () => {
    const { conn, client } = makeConn()
    conn.disconnect()
    expect(client.removeAllListeners).toHaveBeenCalled()
    expect(client.quit).toHaveBeenCalledWith('bool bouncer')
    expect(conn.isConnected()).toBe(false)
  })

  it('reconnect after disconnect tears down the old client and wires a new one', () => {
    const clients: ReturnType<typeof fakeClient>[] = []
    const out: ServerMessage[] = []
    const conn = new IrcConnection(
      1,
      { name: 'TestNet', host: 'h', port: 6697, tls: true, nick: 'bool' },
      (m) => out.push(m),
      () => {
        const c = fakeClient()
        clients.push(c)
        return c
      },
    )

    // First connect
    conn.connect()
    expect(clients).toHaveLength(1)
    const firstClient = clients[0]

    // Disconnect — should teardown first client
    conn.disconnect()
    expect(firstClient!.removeAllListeners).toHaveBeenCalled()
    expect(firstClient!.quit).toHaveBeenCalledWith('bool bouncer')

    // Reconnect — should create a second client; first client should be torn down
    conn.connect()
    expect(clients).toHaveLength(2)
    // The second client should have connect called on it
    expect(clients[1]!.connect).toHaveBeenCalled()
    // The first client should still have quit called (from disconnect step)
    expect(firstClient!.quit).toHaveBeenCalledTimes(1)
  })

  it('calling connect() twice tears down the first client before wiring the second', () => {
    const clients: ReturnType<typeof fakeClient>[] = []
    const out: ServerMessage[] = []
    const conn = new IrcConnection(
      1,
      { name: 'TestNet', host: 'h', port: 6697, tls: true, nick: 'bool' },
      (m) => out.push(m),
      () => {
        const c = fakeClient()
        clients.push(c)
        return c
      },
    )

    conn.connect()
    const firstClient = clients[0]!
    conn.connect()

    // First client must have been torn down
    expect(firstClient.removeAllListeners).toHaveBeenCalled()
    expect(firstClient.quit).toHaveBeenCalledWith('bool bouncer')
    // Second client was created
    expect(clients).toHaveLength(2)
    expect(clients[1]!.connect).toHaveBeenCalled()
  })

  it('routes numeric replies into the * status buffer', () => {
    const { client, out } = makeConn()
    client.emit('raw', { line: ':server 322 bool #chan 42 :a topic', from_server: true })
    const msg = out.find((m) => m.type === 'chat:msg' && (m as any).target === '*') as any
    expect(msg).toMatchObject({ target: '*', from: '*', kind: 'notice', text: '#chan 42 a topic' })
  })

  // audit F4: post-registration numerics (001-005 welcome, 372/375/376 MOTD,
  // 251-255 LUSERS) never reached the `*` status buffer in production even
  // though formatNumeric handles them. Root cause: irc-framework requests
  // message-tags + server-time by default and virtually every modern server
  // grants them, so the 'raw' event's `line` carries a leading IRCv3
  // "@key=val;... " tag blob that formatNumeric didn't strip — verified live
  // against a synthetic ircd with CAP negotiation, which delivered exactly
  // this shape on client.on('raw', ...). This is the exact event shape observed.
  it('routes a tagged welcome/MOTD numeric into the * status buffer (audit F4)', () => {
    const { client, out } = makeConn()
    client.emit('raw', {
      line: '@time=2026-07-18T12:00:00.000Z;msgid=abc123 :server 001 bool :Welcome to the Network bool\r\n',
      from_server: true,
    })
    const msg = out.find((m) => m.type === 'chat:msg' && (m as any).target === '*') as any
    expect(msg).toMatchObject({ target: '*', from: '*', kind: 'notice', text: 'Welcome to the Network bool' })
  })

  it('ignores client-originated raw lines', () => {
    const { client, out } = makeConn()
    client.emit('raw', { line: ':server 322 bool #chan 42 :a topic', from_server: false })
    expect(out.some((m) => m.type === 'chat:msg' && (m as any).target === '*')).toBe(false)
  })

  it('strips CR/LF from interpolated arguments in raw command methods', () => {
    const { conn, client } = makeConn()
    conn.setTopic('#x', 'hi\r\nJOIN #evil')
    expect(client.raw).toHaveBeenCalledWith('TOPIC #x :hiJOIN #evil')
    conn.whois('bob\r\nQUIT')
    expect(client.raw).toHaveBeenCalledWith('WHOIS bobQUIT')
    conn.kick('#x', 'bad\rnick', 'sp\nam')
    expect(client.raw).toHaveBeenCalledWith('KICK #x badnick :spam')
  })

  it('sends command methods through the client', () => {
    const { conn, client } = makeConn()
    conn.setNick('neo')
    conn.setTopic('#x', 'hello world')
    conn.kick('#x', 'bob', 'spam')
    conn.setMode('#x', '+o', 'bob')
    conn.whois('bob')
    conn.listChannels('*rust*')
    conn.action('#x', 'waves')
    expect(client.changeNick).toHaveBeenCalledWith('neo')
    expect(client.raw).toHaveBeenCalledWith('TOPIC #x :hello world')
    expect(client.raw).toHaveBeenCalledWith('KICK #x bob :spam')
    expect(client.raw).toHaveBeenCalledWith('MODE #x +o bob')
    expect(client.raw).toHaveBeenCalledWith('WHOIS bob')
    expect(client.raw).toHaveBeenCalledWith('LIST *rust*')
    expect(client.say).toHaveBeenCalledWith('#x', '\x01ACTION waves\x01')
  })
})

describe('IrcConnection — DM target normalization (audit B1)', () => {
  it('keys an incoming PM by the sender, not by our own nick', () => {
    const { client, out } = makeConn()
    // boolprobe717 sends us a PM: raw PRIVMSG target is OUR nick.
    client.emit('message', { type: 'privmsg', nick: 'ada', target: 'bool', message: 'psst', tags: {} })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg.target).toBe('ada')     // thread key = counterparty
    expect(msg.from).toBe('ada')
    expect(msg.self).toBe(false)
  })

  it('keys our own echoed PM by the recipient (unchanged)', () => {
    const { client, out } = makeConn()
    // echo-message: we sent a PM to ada; server echoes it back to us.
    client.emit('message', { type: 'privmsg', nick: 'bool', target: 'ada', message: 'hi', tags: {} })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg.target).toBe('ada')
    expect(msg.self).toBe(true)
  })

  it('normalizes case-insensitively (IRC nicks are caseless)', () => {
    const { client, out } = makeConn()
    client.emit('message', { type: 'privmsg', nick: 'ada', target: 'BOOL', message: 'yo', tags: {} })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg.target).toBe('ada')
  })

  it('leaves channel messages untouched', () => {
    const { client, out } = makeConn()
    client.emit('message', { type: 'privmsg', nick: 'ada', target: '#x', message: 'hi', tags: {} })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg.target).toBe('#x')
  })

  it('keys a NickServ notice by the service nick', () => {
    const { client, out } = makeConn()
    client.emit('message', { type: 'notice', nick: 'NickServ', target: 'bool', message: 'identify pls', tags: {} })
    const msg = out.find((m) => m.type === 'chat:msg') as any
    expect(msg.target).toBe('NickServ')
    expect(msg.kind).toBe('notice')
  })
})

describe('IrcConnection — notice/away/invite/names (audit B6)', () => {
  it('notice() sends a NOTICE, not a PRIVMSG', () => {
    const { conn, client } = makeConn()
    conn.notice('ada', 'heads up')
    expect(client.raw).toHaveBeenCalledWith('NOTICE ada :heads up')
    expect(client.say).not.toHaveBeenCalled()
  })
  it('setAway() sends AWAY with and without a message', () => {
    const { conn, client } = makeConn()
    conn.setAway('brb lunch')
    expect(client.raw).toHaveBeenCalledWith('AWAY :brb lunch')
    conn.setAway()
    expect(client.raw).toHaveBeenCalledWith('AWAY')
  })
  it('invite() sends INVITE nick channel', () => {
    const { conn, client } = makeConn()
    conn.invite('ada', '#dev')
    expect(client.raw).toHaveBeenCalledWith('INVITE ada #dev')
  })
  it('requestNames() sends NAMES channel', () => {
    const { conn, client } = makeConn()
    conn.requestNames('#dev')
    expect(client.raw).toHaveBeenCalledWith('NAMES #dev')
  })
  it('CRLF is stripped from all raw args (no command injection)', () => {
    const { conn, client } = makeConn()
    conn.notice('ada\r\nQUIT', 'x\r\ny')
    expect(client.raw).toHaveBeenCalledWith('NOTICE adaQUIT :xy')
    conn.setAway('a\r\nb')
    expect(client.raw).toHaveBeenCalledWith('AWAY :ab')
    conn.invite('a\rb', '#c\nd')
    expect(client.raw).toHaveBeenCalledWith('INVITE ab #cd')
  })
})

describe('IrcConnection — channel list (audit F5)', () => {
  it('forwards a channel list batch as chan:list:results with done:false', () => {
    const { client, out } = makeConn()
    client.emit('channel list', [{ channel: '#a', num_users: 42, topic: 't' }])
    const msg = out.find((m) => m.type === 'chan:list:results') as any
    expect(msg).toMatchObject({
      type: 'chan:list:results',
      networkId: 1,
      channels: [{ name: '#a', users: 42, topic: 't' }],
      done: false,
    })
  })

  it('forwards channel list end as an empty done:true message', () => {
    const { client, out } = makeConn()
    client.emit('channel list', [{ channel: '#a', num_users: 42, topic: 't' }])
    client.emit('channel list end')
    const msgs = out.filter((m) => m.type === 'chan:list:results')
    expect(msgs).toHaveLength(2)
    expect(msgs[1]).toMatchObject({ type: 'chan:list:results', networkId: 1, channels: [], done: true })
  })

  it('defaults missing channel list fields', () => {
    const { client, out } = makeConn()
    client.emit('channel list', [{}])
    const msg = out.find((m) => m.type === 'chan:list:results') as any
    expect(msg.channels).toEqual([{ name: '', users: 0, topic: '' }])
  })
})

describe('IrcConnection — away-notify presence + caps (Task 16)', () => {
  it('forwards an away event as presence:away with away:true', () => {
    const { client, out } = makeConn()
    client.emit('away', { nick: 'ada' })
    const msg = out.find((m) => m.type === 'presence:away') as any
    expect(msg).toMatchObject({ type: 'presence:away', networkId: 1, nick: 'ada', away: true })
  })

  it('forwards a back event as presence:away with away:false', () => {
    const { client, out } = makeConn()
    client.emit('back', { nick: 'ada' })
    const msg = out.find((m) => m.type === 'presence:away') as any
    expect(msg).toMatchObject({ type: 'presence:away', networkId: 1, nick: 'ada', away: false })
  })

  it('skips away/back events for our own nick', () => {
    const { client, out } = makeConn()
    client.emit('away', { nick: 'bool' })
    client.emit('back', { nick: 'bool' })
    expect(out.some((m) => m.type === 'presence:away')).toBe(false)
  })

  it('includes negotiated caps in net:state on registered', () => {
    const { client, out } = makeConn()
    client.network.cap.enabled = ['away-notify', 'server-time', 'message-tags']
    client.emit('registered', { nick: 'bool' })
    const msg = out.find((m) => m.type === 'net:state' && (m as any).state === 'registered') as any
    expect(msg).toMatchObject({ caps: ['away-notify', 'server-time', 'message-tags'] })
  })
})
