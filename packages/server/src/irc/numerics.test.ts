import { describe, it, expect } from 'vitest'
import { formatNumeric } from './numerics.js'

describe('formatNumeric', () => {
  it('formats a WHOIS reply, dropping our own nick', () =>
    expect(formatNumeric(':server 311 bool alice ~u host * :Real Name', 'bool')).toBe('alice ~u host * Real Name'))
  it('formats a LIST reply', () =>
    expect(formatNumeric(':server 322 bool #chan 42 :a topic', 'bool')).toBe('#chan 42 a topic'))
  it('returns null for non-numeric commands', () =>
    expect(formatNumeric(':bob!u@h PRIVMSG #x :hi', 'bool')).toBeNull())
  it('suppresses NAMES/TOPIC numerics already handled elsewhere', () => {
    expect(formatNumeric(':server 353 bool = #x :bob alice', 'bool')).toBeNull()
    expect(formatNumeric(':server 366 bool #x :End of NAMES', 'bool')).toBeNull()
    expect(formatNumeric(':server 332 bool #x :the topic', 'bool')).toBeNull()
    expect(formatNumeric(':server 333 bool #x setter 12345', 'bool')).toBeNull()
  })
  it('handles a line with no prefix', () =>
    expect(formatNumeric('421 bool FOO :Unknown command', 'bool')).toBe('FOO Unknown command'))

  // audit F4: irc-framework requests message-tags + server-time by default and
  // virtually every modern server (Libera, ergo, ...) grants them, so real
  // inbound lines — including the post-registration welcome/MOTD/LUSERS burst —
  // arrive with a leading "@key=val;... " tag blob. Confirmed live against a
  // synthetic ircd with CAP negotiation: irc-framework's raw event delivers
  // exactly this shape (e.g. "@time=...;msgid=... :server 001 nick :Welcome...").
  it('strips a leading IRCv3 message-tags blob before parsing the numeric (audit F4)', () => {
    expect(
      formatNumeric('@time=2026-07-18T12:00:00.000Z;msgid=abc123 :server 001 bool :Welcome to the Network bool', 'bool'),
    ).toBe('Welcome to the Network bool')
  })

  it('strips tags for MOTD (375/372/376) and LUSERS (251) numerics', () => {
    const tag = '@time=2026-07-18T12:00:00.000Z '
    expect(formatNumeric(`${tag}:server 375 bool :- server Message of the Day -`, 'bool'))
      .toBe('- server Message of the Day -')
    expect(formatNumeric(`${tag}:server 372 bool :- Welcome!`, 'bool')).toBe('- Welcome!')
    expect(formatNumeric(`${tag}:server 376 bool :End of /MOTD command.`, 'bool')).toBe('End of /MOTD command.')
    expect(formatNumeric(`${tag}:server 251 bool :There are 1 users`, 'bool')).toBe('There are 1 users')
  })
})
