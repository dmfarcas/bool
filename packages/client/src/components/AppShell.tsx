import '../styles/app.css'
import { useState, useEffect, useCallback } from 'react'
import { useChat } from '../store/chat-store.js'
import { Sidebar } from './Sidebar.js'
import { MainPane } from './MainPane.js'
import { CommandPalette, usePaletteShortcut } from './CommandPalette.js'
import { SearchPanel } from './SearchPanel.js'
import { ShortcutCheatsheet, useCheatsheetShortcut } from './ShortcutCheatsheet.js'
import { MemberList } from './MemberList.js'
import { Dialog } from './Dialog.js'
import { NetworkDirectory } from './NetworkDirectory.js'
import { ConnectionBanner } from './ConnectionBanner.js'

/** Hook: Cmd/Ctrl-Shift-F and bool:open-search event open the search panel */
function useSearchShortcut(): [boolean, () => void] {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'F') {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    function onOpenSearch() {
      setOpen(true)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('bool:open-search', onOpenSearch)
    // Also listen on document for compatibility with CommandPalette which dispatches on document
    document.addEventListener('bool:open-search', onOpenSearch)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('bool:open-search', onOpenSearch)
      document.removeEventListener('bool:open-search', onOpenSearch)
    }
  }, [])

  const close = useCallback(() => setOpen(false), [])
  return [open, close]
}

export function AppShell() {
  const [paletteOpen, closePalette] = usePaletteShortcut()
  const [searchOpen, closeSearch] = useSearchShortcut()
  const [cheatOpen, , closeCheat] = useCheatsheetShortcut()
  const [networkSettingsOpen, setNetworkSettingsOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [membersCollapsed, setMembersCollapsed] = useState(false)

  const openNetworkSettings = useCallback(() => setNetworkSettingsOpen(true), [])
  const closeNetworkSettings = useCallback(() => setNetworkSettingsOpen(false), [])

  // bool:open-network-dir mirrors bool:open-search — CommandPalette's "Add a
  // network" action (and the zero-state CTA) dispatch it on document.
  useEffect(() => {
    const onOpenDir = () => setNetworkSettingsOpen(true)
    document.addEventListener('bool:open-network-dir', onOpenDir)
    return () => document.removeEventListener('bool:open-network-dir', onOpenDir)
  }, [])

  const selected = useChat((s) => s.selected)

  // Close the mobile drawer whenever a channel is selected
  useEffect(() => {
    setDrawerOpen(false)
  }, [selected])

  // Tab-title unread/mention counts (F2/F3) — server/status noise is excluded.
  const unreadTotal = useChat((s) =>
    Object.values(s.targets).reduce((n, t) => (t.kind === 'status' ? n : n + t.unread), 0))
  const mentionTotal = useChat((s) =>
    Object.values(s.targets).reduce((n, t) => (t.kind === 'status' ? n : n + (t.mentions ?? 0)), 0))

  useEffect(() => {
    document.title = mentionTotal > 0 ? `(${mentionTotal}) • bool`
      : unreadTotal > 0 ? `(${unreadTotal}) bool` : 'bool'
  }, [unreadTotal, mentionTotal])

  const onToggleDrawer = useCallback(() => setDrawerOpen((v) => !v), [])
  const onToggleMembers = useCallback(() => setMembersCollapsed((v) => !v), [])

  return (
    <div className={`app${drawerOpen ? ' drawer-open' : ''}`}>
      {/* Connection error / reconnecting banner */}
      <ConnectionBanner />

      {/* Global Cmd-K command palette */}
      <CommandPalette open={paletteOpen} onClose={closePalette} />

      {/* Global Cmd-Shift-F / bool:open-search search panel */}
      <SearchPanel open={searchOpen} onClose={closeSearch} />

      {/* Global "?" / bool:open-cheatsheet keyboard shortcuts overlay */}
      <ShortcutCheatsheet open={cheatOpen} onClose={closeCheat} />

      {/* Add-network dialog — directory is the front door; advanced form lives inside it */}
      <Dialog open={networkSettingsOpen} onClose={closeNetworkSettings} title="Add a network">
        <NetworkDirectory onClose={closeNetworkSettings} />
      </Dialog>

      {/* Sidebar renders the rail + channel sidebar as two grid columns */}
      <Sidebar onOpenNetworkSettings={openNetworkSettings} />

      {/* Center message pane */}
      <MainPane drawerOpen={drawerOpen} onToggleDrawer={onToggleDrawer} onOpenNetworkSettings={openNetworkSettings} />

      {/* Right member pane */}
      <aside className={`members${membersCollapsed ? ' members-collapsed' : ''}`} aria-label="Members">
        <MemberList collapsed={membersCollapsed} onToggleCollapse={onToggleMembers} />
      </aside>
    </div>
  )
}
