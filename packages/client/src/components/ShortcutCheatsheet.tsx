// packages/client/src/components/ShortcutCheatsheet.tsx
import { useState, useEffect, useCallback } from 'react'
import { Kbd } from './primitives/Kbd.js'
import { useFocusRestore } from './Dialog.js'
import { PALETTE_COMMANDS } from '../palette-commands.js'

// Global "?" opener (ignored while typing in a field). Also listens for the
// bool:open-cheatsheet document event so the palette's "Keyboard shortcuts"
// row (which dispatches it) opens the same overlay.
export function useCheatsheetShortcut(): [boolean, () => void, () => void] {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== '?') return
      const t = e.target as HTMLElement | null
      const tag = t?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || t?.isContentEditable) return
      e.preventDefault()
      setOpen(true)
    }
    function onOpenCheatsheet() {
      setOpen(true)
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('bool:open-cheatsheet', onOpenCheatsheet)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('bool:open-cheatsheet', onOpenCheatsheet)
    }
  }, [])
  return [open, () => setOpen(true), () => setOpen(false)]
}

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['⌘', 'K'], label: 'Open the command palette' },
  { keys: ['⌘', '⇧', 'F'], label: 'Search all message history' },
  { keys: ['⌘', 'D'], label: 'Toggle density (compact ⇄ comfortable)' },
  { keys: ['?'], label: 'Open this cheatsheet' },
  { keys: ['Esc'], label: 'Close the palette / overlay' },
  { keys: ['↑', '↓'], label: 'Move the highlighted result' },
  { keys: ['↵'], label: 'Run the highlighted result' },
]

export function ShortcutCheatsheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  useFocusRestore(open)
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } },
    [onClose],
  )
  if (!open) return null
  return (
    <>
      <div className="cp-scrim" aria-hidden onClick={onClose} />
      <div
        className="cheat-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        onKeyDown={onKeyDown}
      >
        <h2 className="cheat-title">Keyboard shortcuts</h2>
        <ul className="cheat-list">
          {SHORTCUTS.map((s) => (
            <li key={s.label} className="cheat-row">
              <span className="cheat-desc">{s.label}</span>
              <Kbd keys={s.keys} />
            </li>
          ))}
        </ul>
        <h2 className="cheat-title">Commands</h2>
        <ul className="cheat-list">
          {PALETTE_COMMANDS.map((c) => (
            <li key={c.id} className="cheat-row">
              <span className="cheat-cmd">{c.name}</span>
              <span className="cheat-syntax">{c.syntax}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
