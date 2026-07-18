import { parseIrc } from './irc-format.js'

// Renders a message body through the unified parseIrc() pipeline: mIRC colors,
// URL links, code fences/spans, and (when selfNick is supplied) an inline
// @mention highlight — all in one raw-text segment list.
// parseIrc() returns RAW (unescaped) text — React escapes all text content
// automatically; never use dangerouslySetInnerHTML.

interface IrcBodyProps {
  text: string
  /** Our own nick — occurrences at a nick boundary get the mention chip. */
  selfNick?: string
}

export function IrcBody({ text, selfNick }: IrcBodyProps) {
  const segs = parseIrc(text, { selfNick })

  return (
    <>
      {segs.map((seg, i) => {
        if (seg.kind === 'link') {
          return (
            <a key={i} className="link" href={seg.url} target="_blank" rel="noopener noreferrer">
              {seg.text}
            </a>
          )
        }

        if (seg.kind === 'mention') {
          return (
            <span key={i} className="mention-inline">
              {seg.text}
            </span>
          )
        }

        if (seg.kind === 'code') {
          if (seg.block) {
            return (
              <div key={i} className="code">
                {seg.lang && (
                  <div className="code-h">
                    <span className="lang">{seg.lang}</span>
                  </div>
                )}
                <pre>
                  <code>{seg.text}</code>
                </pre>
              </div>
            )
          }
          return (
            <code key={i} className="code-inline">
              {seg.text}
            </code>
          )
        }

        // kind === 'text' — raw text with optional mIRC formatting.
        const style: React.CSSProperties = {}
        if (seg.color) style.color = seg.color
        if (seg.bg) style.backgroundColor = seg.bg
        if (seg.bold) style.fontWeight = 700
        if (seg.italic) style.fontStyle = 'italic'
        if (seg.underline) style.textDecoration = 'underline'
        return (
          <span key={i} style={Object.keys(style).length > 0 ? style : undefined}>
            {seg.text}
          </span>
        )
      })}
    </>
  )
}
