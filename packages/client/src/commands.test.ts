import { describe, it, expect } from 'vitest'
import { parseCommand, normalizeChannel } from './commands.js'

const chanCtx = { activeTarget: '1:#dev', isChannel: true }
const pmCtx = { activeTarget: '1:bob', isChannel: false }

describe('normalizeChannel', () => {
  it('prefixes # when missing', () => expect(normalizeChannel('dev')).toBe('#dev'))
  it('keeps existing # or &', () => {
    expect(normalizeChannel('#dev')).toBe('#dev')
    expect(normalizeChannel('&local')).toBe('&local')
  })
})

describe('parseCommand', () => {
  it('plain text is text', () => expect(parseCommand('hi there', chanCtx)).toEqual({ kind: 'text', text: 'hi there' }))
  it('// escapes a leading slash', () => expect(parseCommand('//not a cmd', chanCtx)).toEqual({ kind: 'text', text: '/not a cmd' }))
  it('/me -> action', () => expect(parseCommand('/me waves', chanCtx)).toEqual({ kind: 'action', text: 'waves' }))
  it('/join normalizes channel', () => expect(parseCommand('/join dev', chanCtx)).toEqual({ kind: 'join', channel: '#dev' }))
  it('/join without arg errors', () => expect(parseCommand('/join', chanCtx).kind).toBe('error'))
  it('/part with reason on a channel', () => expect(parseCommand('/part bye all', chanCtx)).toEqual({ kind: 'part', reason: 'bye all' }))
  it('/part off-channel errors', () => expect(parseCommand('/part', pmCtx).kind).toBe('error'))
  it('/msg splits nick and text', () => expect(parseCommand('/msg bob hey you', chanCtx)).toEqual({ kind: 'msg', nick: 'bob', text: 'hey you' }))
  it('/query is an alias for /msg', () => expect(parseCommand('/query bob hi', chanCtx)).toEqual({ kind: 'msg', nick: 'bob', text: 'hi' }))
  it('/nick', () => expect(parseCommand('/nick newnick', chanCtx)).toEqual({ kind: 'nick', nick: 'newnick' }))
  it('/topic on a channel', () => expect(parseCommand('/topic new topic', chanCtx)).toEqual({ kind: 'topic', topic: 'new topic' }))
  it('/topic off-channel errors', () => expect(parseCommand('/topic x', pmCtx).kind).toBe('error'))
  it('/whois', () => expect(parseCommand('/whois bob', chanCtx)).toEqual({ kind: 'whois', nick: 'bob' }))
  it('/kick with reason', () => expect(parseCommand('/kick bob spamming', chanCtx)).toEqual({ kind: 'kick', nick: 'bob', reason: 'spamming' }))
  it('/kick off-channel errors', () => expect(parseCommand('/kick bob', pmCtx).kind).toBe('error'))
  it('/mode flags and args', () => expect(parseCommand('/mode +o bob', chanCtx)).toEqual({ kind: 'mode', modes: '+o', args: 'bob' }))
  it('/mode flags only', () => expect(parseCommand('/mode +m', chanCtx)).toEqual({ kind: 'mode', modes: '+m' }))
  it('/list with filter', () => expect(parseCommand('/list *rust*', chanCtx)).toEqual({ kind: 'list', filter: '*rust*' }))
  it('/list no filter', () => expect(parseCommand('/list', chanCtx)).toEqual({ kind: 'list' }))
  it('unknown command errors', () => expect(parseCommand('/frobnicate x', chanCtx).kind).toBe('error'))
})

const chan = { activeTarget: '#dev', isChannel: true }
const pm = { activeTarget: 'ada', isChannel: false }

describe('parseCommand — extended IRC command set (WS-6)', () => {
  it('/notice needs a target and text', () => {
    expect(parseCommand('/notice ada hi there', chan)).toEqual({
      kind: 'notice', target: 'ada', text: 'hi there',
    })
    expect(parseCommand('/notice ada', chan)).toEqual({
      kind: 'error', message: expect.stringContaining('/notice'),
    })
  })

  it('/away sets a message; /back clears it', () => {
    expect(parseCommand('/away brb lunch', chan)).toEqual({ kind: 'away', message: 'brb lunch' })
    expect(parseCommand('/away', chan)).toEqual({ kind: 'away' })
    expect(parseCommand('/back', chan)).toEqual({ kind: 'back' })
  })

  it('/invite needs a nick (channel defaults to the active channel)', () => {
    expect(parseCommand('/invite ada', chan)).toEqual({ kind: 'invite', nick: 'ada', channel: '#dev' })
    expect(parseCommand('/invite ada #other', chan)).toEqual({ kind: 'invite', nick: 'ada', channel: '#other' })
    expect(parseCommand('/invite', chan)).toEqual({ kind: 'error', message: expect.stringContaining('/invite') })
  })

  it('/names lists members (channel-only)', () => {
    expect(parseCommand('/names', chan)).toEqual({ kind: 'names', channel: '#dev' })
    expect(parseCommand('/names #other', chan)).toEqual({ kind: 'names', channel: '#other' })
    expect(parseCommand('/names', pm)).toEqual({ kind: 'error', message: expect.stringContaining('/names') })
  })

  it('mode-shortcut commands compile to a /mode dispatch', () => {
    expect(parseCommand('/op ada', chan)).toEqual({ kind: 'mode', modes: '+o', args: 'ada' })
    expect(parseCommand('/deop ada', chan)).toEqual({ kind: 'mode', modes: '-o', args: 'ada' })
    expect(parseCommand('/voice ada', chan)).toEqual({ kind: 'mode', modes: '+v', args: 'ada' })
    expect(parseCommand('/devoice ada', chan)).toEqual({ kind: 'mode', modes: '-v', args: 'ada' })
    expect(parseCommand('/ban ada!*@*', chan)).toEqual({ kind: 'mode', modes: '+b', args: 'ada!*@*' })
    expect(parseCommand('/unban ada!*@*', chan)).toEqual({ kind: 'mode', modes: '-b', args: 'ada!*@*' })
  })

  it('mode-shortcut commands require a channel and an argument', () => {
    expect(parseCommand('/op', chan)).toEqual({ kind: 'error', message: expect.stringContaining('/op') })
    expect(parseCommand('/op ada', pm)).toEqual({ kind: 'error', message: expect.stringContaining('channel') })
  })

  it('/query still parses to a msg (existing behavior preserved)', () => {
    expect(parseCommand('/query ada hello', chan)).toEqual({ kind: 'msg', nick: 'ada', text: 'hello' })
  })
})
