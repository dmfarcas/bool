import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import React from 'react'
import { parseIrcText, linkify, parseIrc } from './irc-format.js'
import { MessageRow } from './MessageRow.js'
import type { StoredMsg } from '@bool/shared'

describe('parseIrcText', () => {
  it('returns plain text segment for plain string', () => {
    const result = parseIrcText('hello world')
    expect(result).toEqual([{ text: 'hello world' }])
  })

  it('parses a mIRC color code 4 (red) into a red segment', () => {
    const result = parseIrcText('\x034red text\x03')
    // At least one segment with the colored text; trailing empty reset segment may not be emitted
    expect(result.length).toBeGreaterThanOrEqual(1)
    const seg = result.find((s) => s.text === 'red text')
    expect(seg).toBeDefined()
    expect(seg?.color).toBe('var(--m-red)')
  })

  it('parses mIRC color code 3 (green)', () => {
    const result = parseIrcText('\x033green\x03')
    const colored = result.find((s) => s.text === 'green')
    expect(colored).toBeDefined()
    expect(colored?.color).toBe('var(--m-green)')
  })

  it('parses bold control code \\x02', () => {
    const result = parseIrcText('\x02bold\x02')
    const bold = result.find((s) => s.bold)
    expect(bold).toBeDefined()
    expect(bold?.text).toBe('bold')
  })

  it('parses underline control code \\x1f', () => {
    const result = parseIrcText('\x1funderlined\x1f')
    const ul = result.find((s) => s.underline)
    expect(ul).toBeDefined()
    expect(ul?.text).toBe('underlined')
  })

  it('resets formatting on \\x0f', () => {
    const result = parseIrcText('\x02bold\x0fplain')
    const plain = result.find((s) => s.text === 'plain')
    expect(plain).toBeDefined()
    expect(plain?.bold).toBeFalsy()
  })

  it('handles nested bold + color', () => {
    const result = parseIrcText('\x034\x02red bold\x03')
    const seg = result.find((s) => s.text === 'red bold')
    expect(seg).toBeDefined()
    expect(seg?.bold).toBe(true)
    expect(seg?.color).toBe('var(--m-red)')
  })

  it('returns RAW text — angle brackets are NOT HTML-escaped', () => {
    const result = parseIrcText('<world>')
    const allText = result.map((s) => s.text).join('')
    // Raw text passes through; React will escape when rendering
    expect(allText).toBe('<world>')
    expect(allText).not.toContain('&lt;')
    expect(allText).not.toContain('&gt;')
  })

  it('returns RAW text — ampersand is NOT HTML-escaped', () => {
    const result = parseIrcText('a & b')
    const allText = result.map((s) => s.text).join('')
    expect(allText).toBe('a & b')
    expect(allText).not.toContain('&amp;')
  })

  it('handles empty string', () => {
    const result = parseIrcText('')
    expect(result).toEqual([])
  })
})

describe('linkify', () => {
  it('linkifies https URLs', () => {
    const result = linkify('check https://x.com out')
    const link = result.find((s) => s.url)
    expect(link).toBeDefined()
    expect(link?.url).toBe('https://x.com')
    expect(link?.text).toBe('https://x.com')
  })

  it('splits text around a URL into [text, link, text] segments', () => {
    const result = linkify('before https://example.com after')
    expect(result.length).toBeGreaterThanOrEqual(3)
    const link = result.find((s) => s.url)
    expect(link).toBeDefined()
  })

  it('returns single text segment when no URLs present', () => {
    const result = linkify('no links here')
    expect(result).toEqual([{ text: 'no links here' }])
  })

  it('returns RAW text in text segments — no HTML escaping', () => {
    const result = linkify('<b>hello</b>')
    const allText = result.map((s) => s.text).join('')
    expect(allText).toBe('<b>hello</b>')
    expect(allText).not.toContain('&lt;')
  })

  it('does NOT linkify javascript: URLs — rendered as plain text', () => {
    const result = linkify('javascript:alert(1)')
    // Should have no url property (treated as plain text)
    const link = result.find((s) => s.url)
    expect(link).toBeUndefined()
  })
})

describe('parseIrc — inline mentions (Task 15)', () => {
  it('wraps our nick in a mention segment', () => {
    const segs = parseIrc('hey dmf: look at this', { selfNick: 'dmf' })
    expect(segs.some((s) => s.kind === 'mention' && s.text === 'dmf')).toBe(true)
  })

  it('does not treat a nick-like substring as a mention (boundary check)', () => {
    const segs = parseIrc('dmfoo said hi', { selfNick: 'dmf' })
    expect(segs.some((s) => s.kind === 'mention')).toBe(false)
  })

  it('with no selfNick, never emits a mention segment', () => {
    const segs = parseIrc('hey dmf: look at this')
    expect(segs.some((s) => s.kind === 'mention')).toBe(false)
  })

  it('preserves the surrounding text around the mention', () => {
    const segs = parseIrc('hey dmf: look', { selfNick: 'dmf' })
    const text = segs.map((s) => s.text).join('')
    expect(text).toBe('hey dmf: look')
  })
})

describe('parseIrc — code fences (Task 15)', () => {
  it('parses a triple-backtick fence into a code segment with language', () => {
    const segs = parseIrc('```python\nprint(1)\n```')
    const code = segs.find((s) => s.kind === 'code') as any
    expect(code.lang).toBe('python')
    expect(code.text).toBe('print(1)')
    expect(code.block).toBe(true)
  })

  it('inline `code` spans become code segments', () => {
    const segs = parseIrc('use `git rebase` carefully')
    const code = segs.find((s) => s.kind === 'code' && s.text === 'git rebase') as any
    expect(code).toBeDefined()
    expect(code.block).toBeFalsy()
    expect(code.lang).toBeUndefined()
  })

  it('surrounding plain text around a fence is preserved as text/link segments', () => {
    const segs = parseIrc('before\n```\ncode here\n```\nafter')
    const before = segs.find((s) => s.kind === 'text' && s.text.includes('before'))
    const after = segs.find((s) => s.kind === 'text' && s.text.includes('after'))
    expect(before).toBeDefined()
    expect(after).toBeDefined()
  })
})

describe('parseIrc — link + mIRC color parity with linkify/parseIrcText', () => {
  it('still linkifies URLs as link segments', () => {
    const segs = parseIrc('check https://x.com out')
    const link = segs.find((s) => s.kind === 'link')
    expect(link).toBeDefined()
    expect((link as any).url).toBe('https://x.com')
  })

  it('still applies mIRC color codes to text segments', () => {
    const segs = parseIrc('\x034red text\x03')
    const seg = segs.find((s) => s.kind === 'text' && s.text === 'red text') as any
    expect(seg?.color).toBe('var(--m-red)')
  })
})

// ---- XSS safety — render-layer tests ----

function makeMsg(body: string): StoredMsg {
  return { id: 1, networkId: 1, target: '#test', sender: 'nick', body, ts: Date.now(), kind: 'privmsg' }
}

describe('IrcBody XSS safety (render layer)', () => {
  it('renders <img src=x onerror=...> as text, not an img element', () => {
    const xss = '<img src=x onerror="alert(1)">'
    const { container } = render(React.createElement(MessageRow, { msg: makeMsg(xss) }))
    // React must NOT create an img element from the body text
    expect(container.querySelector('img')).toBeNull()
    // The literal text should appear as text content (possibly partial)
    expect(container.textContent).toContain('<img')
  })

  it('renders <script>alert(1)</script> as text, not a script element', () => {
    const xss = '<script>alert(1)</script>'
    const { container } = render(React.createElement(MessageRow, { msg: makeMsg(xss) }))
    expect(container.querySelector('script')).toBeNull()
    expect(container.textContent).toContain('<script>')
  })

  it('does not linkify javascript: scheme — no href with javascript:', () => {
    const xss = 'javascript:alert(1)'
    const { container } = render(React.createElement(MessageRow, { msg: makeMsg(xss) }))
    const anchors = Array.from(container.querySelectorAll('a'))
    const hasJsHref = anchors.some((a) => a.href.startsWith('javascript:'))
    expect(hasJsHref).toBe(false)
  })
})
