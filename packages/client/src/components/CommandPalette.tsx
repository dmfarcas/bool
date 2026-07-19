import { useState, useEffect, useCallback, useRef, useId } from 'react'
import {
  CommandInput,
  CommandItem,
  CommandList,
  CommandGroup,
  CommandEmpty,
  CommandRoot,
} from 'cmdk'
import { useChat } from '../store/chat-store.js'
import { useAppearance } from '../theme.js'
import { THEME_CATALOG, type ThemeId } from '../theme-catalog.js'
import { useFocusRestore } from './Dialog.js'
import { Kbd } from './primitives/Kbd.js'
import { signOut } from '../auth-client.js'
import { normalizeChannel } from '../commands.js'
import { PALETTE_COMMANDS } from '../palette-commands.js'
import type { PaletteRunContext } from '../palette-commands.js'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CommandPaletteProps {
  open: boolean
  onClose: () => void
  onOpenSearch?: () => void
  onOpenCheatsheet?: () => void
}

type Scope = 'All' | 'Channels' | 'People' | 'Actions' | 'Commands'

// ---------------------------------------------------------------------------
// Icons (inline SVG — no extra dep)
// ---------------------------------------------------------------------------

function IconSearch() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function IconDensity() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M3 6h18M3 12h18M3 18h18" />
    </svg>
  )
}

function IconTheme() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" />
    </svg>
  )
}

function IconConnect() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function optionId(value: string): string {
  return `cp-opt-${value.replace(/[^a-z0-9]+/gi, '-')}`
}

// ---------------------------------------------------------------------------
// Global hook — Cmd/Ctrl-K toggles palette open state
// ---------------------------------------------------------------------------

export function usePaletteShortcut(): [boolean, () => void] {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // Cmd/Ctrl-K toggles the palette; Cmd/Ctrl-P also opens it (and
      // suppresses the browser's print dialog, which would otherwise hijack it).
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'p')) {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const close = useCallback(() => setOpen(false), [])
  return [open, close]
}

// ---------------------------------------------------------------------------
// CommandPalette component
// ---------------------------------------------------------------------------

export function CommandPalette({ open, onClose, onOpenSearch, onOpenCheatsheet }: CommandPaletteProps) {
  // Restore focus to the previously focused element when the palette closes
  useFocusRestore(open)

  const targets = useChat((s) => s.targets)
  const networks = useChat((s) => s.networks)
  const select = useChat((s) => s.select)
  const selected = useChat((s) => s.selected)
  const join = useChat((s) => s.join)
  const { density, setDensity, theme, setTheme } = useAppearance()

  // Controlled search value so we can offer an inline "Join #x" action for
  // channels the user hasn't joined yet.
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<Scope>('All')

  // Reset the query and scope each time the palette opens so it's fresh.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open && !wasOpen.current) {
      setQuery('')
      setScope('All')
    }
    wasOpen.current = open
  }, [open])

  // ARIA combobox: stable id for the listbox, track activedescendant
  const listId = useId()
  const [activeId, setActiveId] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // Update aria-activedescendant after every render by reading cmdk's selected item
  useEffect(() => {
    const el = rootRef.current?.querySelector<HTMLElement>('[cmdk-item][data-selected="true"]')
    setActiveId(el?.id ?? null)
  })

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    },
    [onClose],
  )

  if (!open) return null

  const channelTargets = Object.entries(targets).filter(([, t]) => t.kind === 'channel')
  const pmTargets = Object.entries(targets).filter(([, t]) => t.kind === 'pm')

  // Scope flags
  const showChannels = scope === 'All' || scope === 'Channels'
  const showPeople   = scope === 'All' || scope === 'People'
  const showActions  = scope === 'All' || scope === 'Actions'
  const showCommands = scope === 'All' || scope === 'Commands'

  // Network to join on: the active network (from the selected target), else the first.
  const netList = Object.values(networks)
  const activeNetId = selected ? parseInt(selected.split(':')[0] ?? '', 10) : NaN
  const activeNet = (!isNaN(activeNetId) && networks[activeNetId]) || netList[0] || null

  // Offer an inline join when the user has typed something that isn't already
  // an open channel on the active network.
  const trimmedQuery = query.trim()
  const joinTarget = trimmedQuery ? normalizeChannel(trimmedQuery) : null
  const alreadyOpen =
    joinTarget != null &&
    activeNet != null &&
    channelTargets.some(
      ([, t]) => t.networkId === activeNet.id && t.target.toLowerCase() === joinTarget.toLowerCase(),
    )
  const showJoin = joinTarget != null && activeNet != null && !alreadyOpen && (showChannels || showActions)

  function handleJoin() {
    if (joinTarget && activeNet) join(activeNet.id, joinTarget)
    onClose()
  }

  function handleSelectChannel(key: string) {
    select(key)
    onClose()
  }

  function handleToggleDensity() {
    setDensity(density === 'compact' ? 'comfortable' : 'compact')
    onClose()
  }

  function handleSwitchTheme(id: ThemeId) {
    setTheme(id)
    onClose()
  }

  function handleOpenSearch() {
    if (onOpenSearch) {
      onOpenSearch()
    } else {
      document.dispatchEvent(new CustomEvent('bool:open-search'))
    }
    onClose()
  }

  function handleOpenCheatsheet() {
    if (onOpenCheatsheet) {
      onOpenCheatsheet()
    } else {
      document.dispatchEvent(new CustomEvent('bool:open-cheatsheet'))
    }
    onClose()
  }

  // Derive context for command dispatch
  const nid = selected ? Number(selected.slice(0, selected.indexOf(':'))) : null
  const curTarget = selected ? selected.slice(selected.indexOf(':') + 1) : null
  const isChannel = selected != null && targets[selected]?.kind === 'channel'

  function runCommand(cmd: (typeof PALETTE_COMMANDS)[number]) {
    const ctx: PaletteRunContext = {
      networkId: nid,
      target: curTarget,
      isChannel,
      store: useChat.getState(),
      prefill: (text) => setQuery(text),
      close: onClose,
    }
    cmd.run(ctx)
  }

  return (
    <>
      {/* Scrim */}
      <div className="cp-scrim" aria-hidden onClick={onClose} />

      {/* Palette */}
      <div className="cp-palette" role="dialog" aria-modal aria-label="Command palette">
        <CommandRoot
          ref={rootRef}
          className="cp-command"
          label="Command palette"
          loop
          onKeyDown={handleKeyDown}
        >
          {/* Search input row */}
          <div className="cp-search-row">
            <span className="cp-prompt" aria-hidden>›</span>
            {/* APG combobox ARIA — cmdk passes arbitrary props through to the <input> */}
            <CommandInput
              className="cp-input"
              {...({ role: 'combobox' } as any)}
              aria-expanded={true}
              aria-controls={listId}
              aria-activedescendant={activeId ?? undefined}
              aria-autocomplete="list"
              placeholder="Jump to or join a channel, DM, or run a command…"
              value={query}
              onValueChange={setQuery}
              autoFocus
            />
            <span className="cp-esc-hint" aria-hidden>ESC</span>
          </div>

          {/* Scope chips — functional filter buttons */}
          <div className="cp-scope" role="group" aria-label="Filter scope">
            {(['All', 'Channels', 'People', 'Actions', 'Commands'] as const).map((chip) => (
              <button
                key={chip}
                type="button"
                className={`cp-chip${scope === chip ? ' active' : ''}`}
                aria-pressed={scope === chip}
                onClick={() => setScope(chip)}
              >
                {chip}
              </button>
            ))}
          </div>

          {/* List — role="listbox" for APG combobox pattern */}
          <CommandList
            id={listId}
            {...({ role: 'listbox' } as any)}
            className="cp-list"
          >
            {!showJoin && <CommandEmpty className="cp-empty">No results found.</CommandEmpty>}

            {/* Channels */}
            {showChannels && channelTargets.length > 0 && (
              <CommandGroup heading="Channels" className="cp-group">
                {channelTargets.map(([key, t]) => {
                  const network = networks[t.networkId]
                  return (
                    <CommandItem
                      key={key}
                      id={optionId(`channel:${t.target}:${network?.name ?? ''}`)}
                      {...({ role: 'option' } as any)}
                      value={`channel:${t.target}:${network?.name ?? ''}`}
                      onSelect={() => handleSelectChannel(key)}
                      className="cp-item"
                      keywords={[t.target, network?.name ?? '']}
                    >
                      <span className="cp-icon cp-icon-hash" aria-hidden>#</span>
                      <span className="cp-main">
                        <span className="cp-name">{t.target}</span>
                        {network && (
                          <span className="cp-sub">
                            {network.name}
                            {t.unread > 0 && ` · ${t.unread} unread`}
                          </span>
                        )}
                      </span>
                      {network && <span className="cp-net-tag">{network.name}</span>}
                      {t.unread > 0 && <span className="cp-badge">{t.unread}</span>}
                      <Kbd keys={['↵']} />
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            )}

            {/* People / DMs */}
            {showPeople && pmTargets.length > 0 && (
              <CommandGroup heading="People" className="cp-group">
                {pmTargets.map(([key, t]) => {
                  const initial = t.target[0]?.toUpperCase() ?? '?'
                  return (
                    <CommandItem
                      key={key}
                      id={optionId(`pm:${t.target}`)}
                      {...({ role: 'option' } as any)}
                      value={`pm:${t.target}`}
                      onSelect={() => handleSelectChannel(key)}
                      className="cp-item"
                      keywords={[t.target]}
                    >
                      <span
                        className="cp-icon cp-icon-dm"
                        aria-hidden
                        style={{ background: 'var(--blue)', color: 'var(--bg-0)' }}
                      >
                        {initial}
                      </span>
                      <span className="cp-main">
                        <span className="cp-name">{t.target}</span>
                        <span className="cp-sub">Direct message</span>
                      </span>
                      <Kbd keys={['↵']} />
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            )}

            {/* Inline join — appears when the typed text isn't an open channel */}
            {showJoin && (
              <CommandGroup heading="Join" className="cp-group" forceMount>
                <CommandItem
                  forceMount
                  id={optionId(`join-new:${joinTarget}`)}
                  {...({ role: 'option' } as any)}
                  value={`join-new:${joinTarget}`}
                  onSelect={handleJoin}
                  className="cp-item"
                  keywords={[trimmedQuery, joinTarget!, 'join']}
                >
                  <span className="cp-icon cp-icon-act" aria-hidden><IconConnect /></span>
                  <span className="cp-main">
                    <span className="cp-name">Join {joinTarget}</span>
                    <span className="cp-sub">on {activeNet!.name}</span>
                  </span>
                  <Kbd keys={['↵']} />
                </CommandItem>
              </CommandGroup>
            )}

            {/* Networks — connect / reconnect actions */}
            {showActions && Object.values(networks).length > 0 && (
              <CommandGroup heading="Networks" className="cp-group">
                {Object.values(networks).map((net) => (
                  <CommandItem
                    key={`connect-${net.id}`}
                    id={optionId(`connect-network:${net.name}`)}
                    {...({ role: 'option' } as any)}
                    value={`connect-network:${net.name}`}
                    onSelect={() => {
                      useChat.getState().connectNetwork(net.id)
                      onClose()
                    }}
                    className="cp-item"
                    keywords={[net.name, 'connect', 'network']}
                  >
                    <span className="cp-icon cp-icon-act" aria-hidden>
                      <IconConnect />
                    </span>
                    <span className="cp-main">
                      <span className="cp-name">Connect to {net.name}</span>
                      <span className="cp-sub">
                        {net.host} · {net.connected ? 'connected' : 'disconnected'}
                      </span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {/* Actions */}
            {showActions && (
              <CommandGroup heading="Actions & Commands" className="cp-group">
                {/* Search */}
                <CommandItem
                  id={optionId('search-messages')}
                  {...({ role: 'option' } as any)}
                  value="search-messages"
                  onSelect={handleOpenSearch}
                  className="cp-item"
                  keywords={['search', 'find', 'messages', 'history']}
                >
                  <span className="cp-icon cp-icon-act" aria-hidden>
                    <IconSearch />
                  </span>
                  <span className="cp-main">
                    <span className="cp-name">Search messages…</span>
                    <span className="cp-sub">Full-text search across every network</span>
                  </span>
                  <Kbd keys={['⌘', '⇧', 'F']} />
                </CommandItem>

                {/* Toggle density */}
                <CommandItem
                  id={optionId('toggle-density')}
                  {...({ role: 'option' } as any)}
                  value="toggle-density"
                  onSelect={handleToggleDensity}
                  className="cp-item"
                  keywords={['density', 'compact', 'comfortable', 'layout']}
                >
                  <span className="cp-icon cp-icon-act" aria-hidden>
                    <IconDensity />
                  </span>
                  <span className="cp-main">
                    <span className="cp-name">Toggle density · Compact ⇄ Comfortable</span>
                    <span className="cp-sub">
                      Currently: {density === 'compact' ? 'Compact' : 'Comfortable'}
                    </span>
                  </span>
                  <Kbd keys={['⌘', 'D']} />
                </CommandItem>

                {/* Switch theme — one item per theme */}
                {THEME_CATALOG.map((t) => (
                  <CommandItem
                    key={`theme-${t.id}`}
                    id={optionId(`switch-theme-${t.id}`)}
                    {...({ role: 'option' } as any)}
                    value={`switch-theme-${t.id}`}
                    onSelect={() => handleSwitchTheme(t.id)}
                    className="cp-item"
                    keywords={['theme', 'appearance', t.label, t.id]}
                  >
                    <span className="cp-icon cp-icon-act" aria-hidden>
                      <IconTheme />
                    </span>
                    <span className="cp-main">
                      <span className="cp-name">
                        Switch theme{theme === t.id ? ' ✓' : ''} · {t.label}
                      </span>
                      <span className="cp-sub">Appearance</span>
                    </span>
                  </CommandItem>
                ))}

                {/* Keyboard shortcuts cheatsheet */}
                <CommandItem
                  id={optionId('keyboard-shortcuts')}
                  {...({ role: 'option' } as any)}
                  value="keyboard-shortcuts"
                  onSelect={handleOpenCheatsheet}
                  className="cp-item"
                  keywords={['shortcuts', 'help', 'cheatsheet', 'keyboard']}
                >
                  <span className="cp-icon cp-icon-act" aria-hidden>?</span>
                  <span className="cp-main">
                    <span className="cp-name">Keyboard shortcuts</span>
                    <span className="cp-sub">View all shortcuts and commands</span>
                  </span>
                  <Kbd keys={['?']} />
                </CommandItem>

                {/* Add a network — routes newcomers with zero networks to the directory */}
                <CommandItem
                  id={optionId('add-network')}
                  {...({ role: 'option' } as any)}
                  value="add-network"
                  onSelect={() => { document.dispatchEvent(new CustomEvent('bool:open-network-dir')); onClose() }}
                  className="cp-item"
                  keywords={['add', 'network', 'connect', 'server', 'irc', 'join']}
                >
                  <span className="cp-icon cp-icon-act" aria-hidden>+</span>
                  <span className="cp-main">
                    <span className="cp-name">Add a network</span>
                    <span className="cp-sub">Browse the network directory</span>
                  </span>
                </CommandItem>

                {/* Sign out */}
                <CommandItem
                  id={optionId('sign-out')}
                  {...({ role: 'option' } as any)}
                  value="sign-out"
                  onSelect={() => { void signOut(); onClose() }}
                  className="cp-item"
                  keywords={['sign out', 'logout', 'log out', 'account']}
                >
                  <span className="cp-icon cp-icon-act" aria-hidden><IconConnect /></span>
                  <span className="cp-main">
                    <span className="cp-name">Sign out</span>
                    <span className="cp-sub">End your session</span>
                  </span>
                </CommandItem>
              </CommandGroup>
            )}

            {/* IRC Commands */}
            {showCommands && (
              <CommandGroup heading="Commands" className="cp-group">
                {PALETTE_COMMANDS.map((cmd) => (
                  <CommandItem
                    key={cmd.id}
                    id={optionId(cmd.id)}
                    {...({ role: 'option' } as any)}
                    value={`command:${cmd.name}`}
                    keywords={[cmd.name, ...cmd.keywords]}
                    onSelect={() => runCommand(cmd)}
                    className="cp-item"
                  >
                    <span className="cp-icon cp-icon-act" aria-hidden>/</span>
                    <span className="cp-main">
                      <span className="cp-name">{cmd.name}</span>
                      <span className="cp-sub">{cmd.syntax}</span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </CommandRoot>

        {/* Footer */}
        <div className="cp-footer">
          <span>
            <span className="cp-foot-key">↑</span>
            <span className="cp-foot-key">↓</span>
            {' navigate'}
          </span>
          <span>
            <span className="cp-foot-key">↵</span>
            {' select'}
          </span>
          <span>
            Tab filter scope
          </span>
          <span className="cp-foot-right">fuzzy · powered by cmdk</span>
        </div>
      </div>
    </>
  )
}
