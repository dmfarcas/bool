import '../styles/app.css'
import { useState, useEffect, useRef } from 'react'
import { useChat } from '../store/chat-store.js'
import { MessageList } from './MessageList.js'
import { Composer } from './Composer.js'
import { AppearanceMenu } from './AppearanceMenu.js'
import { ConnDot } from './ConnDot.js'
import { TypingLine } from './TypingLine.js'
import { EmptyState } from './primitives/EmptyState.js'

export interface MainPaneProps {
  drawerOpen?: boolean
  onToggleDrawer?: () => void
  onOpenNetworkSettings?: () => void
}

export function MainPane({ drawerOpen = false, onToggleDrawer, onOpenNetworkSettings }: MainPaneProps = {}) {
  const selected = useChat((s) => s.selected)
  const targets = useChat((s) => s.targets)
  const networks = useChat((s) => s.networks)
  const send = useChat((s) => s.send)
  const [showAppearance, setShowAppearance] = useState(false)
  const appearanceRef = useRef<HTMLDivElement>(null)
  const appearanceBtnRef = useRef<HTMLButtonElement>(null)

  // Close appearance popup on click-outside or Escape
  useEffect(() => {
    if (!showAppearance) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setShowAppearance(false)
    }
    function onPointerDown(e: PointerEvent) {
      const inPopup = appearanceRef.current?.contains(e.target as Node)
      const inBtn = appearanceBtnRef.current?.contains(e.target as Node)
      if (!inPopup && !inBtn) setShowAppearance(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [showAppearance])

  const target = selected != null ? targets[selected] : null
  const isChannel = target?.kind === 'channel'
  const name = target?.target ?? null
  const topic = target?.topic ?? null
  const memberCount = target?.names?.length ?? null

  const KNOWN_CAPS = ['echo-message', 'message-tags', 'away-notify', 'labeled-response']
  const netId = selected != null ? Number(selected.slice(0, selected.indexOf(':'))) : null
  const caps = netId != null ? networks[netId]?.caps : undefined
  const shownCaps = caps?.filter((c) => KNOWN_CAPS.includes(c)) ?? []

  // Channel sigils can be more than one character (e.g. "##bool-audit"); match
  // the full run of #/& so the header renders one glyph group, not "# #name".
  const sigil = isChannel && name ? (name.match(/^[#&]+/)?.[0] ?? '') : ''
  const bareName = isChannel && name ? name.slice(sigil.length) : name

  return (
    <main className="main">
      <header className="topbar">
        {/* Mobile drawer toggle — hidden on wide screens via CSS */}
        <button
          type="button"
          className="tb-btn drawer-toggle"
          aria-label="Channels"
          aria-expanded={drawerOpen}
          onClick={onToggleDrawer}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <div className="ch">
          {name != null ? (
            <h1>
              {isChannel && <span className="hash">{sigil}</span>}
              {bareName}
            </h1>
          ) : (
            <h1 style={{ color: 'var(--ink-3)', fontWeight: 400 }}>bool</h1>
          )}
        </div>
        {topic && (
          <div className="topic" title={topic}>
            {topic}
          </div>
        )}
        <div className="spacer" />
        {isChannel && shownCaps.length > 0 && (
          <div className="stat-caps">{shownCaps.join(' · ')}</div>
        )}
        {memberCount != null && (
          <div className="topbar-stat" title={`${memberCount} members`}>
            <span style={{ fontFamily: 'var(--mono)', fontSize: '11px', color: 'var(--ink-2)' }}>
              <b style={{ color: 'var(--ink-0)', fontWeight: 500 }}>{memberCount}</b> online
            </span>
          </div>
        )}
        <ConnDot />
        <button
          ref={appearanceBtnRef}
          type="button"
          className="tb-btn"
          title="Appearance (theme / density)"
          aria-label="Appearance settings"
          aria-expanded={showAppearance}
          onClick={() => setShowAppearance((v) => !v)}
        >
          {/* Half-moon icon for theme */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" />
          </svg>
        </button>
      </header>

      {showAppearance && (
        <div ref={appearanceRef} className="appearance-popup" role="dialog" aria-label="Appearance settings">
          <AppearanceMenu />
        </div>
      )}


      {name != null ? (
        <div
          style={{
            flex: 1,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
          id="message-pane"
        >
          <MessageList />
          <TypingLine />
          <Composer onSend={send} placeholder={`Message ${name} · / for commands`} />
        </div>
      ) : (
        <div className="msgs-empty-wrap">
          {Object.keys(networks).length === 0 ? (
            <EmptyState
              title="Connect to a network to get started"
              description="bool talks to IRC networks — communities full of channels. Pick one from the directory and you'll be chatting in under a minute."
              action={onOpenNetworkSettings
                ? { label: 'Browse networks', onClick: onOpenNetworkSettings }
                : undefined}
            />
          ) : (
            <EmptyState
              title="Pick a channel to start chatting"
              description="Choose a channel or direct message from the sidebar, or press ⌘K to jump anywhere."
            />
          )}
        </div>
      )}
    </main>
  )
}
