// packages/client/src/components/primitives/Menu.tsx
import { useEffect, useRef, useCallback } from 'react'

export interface MenuProps {
  open: boolean
  onClose: () => void
  trigger: React.RefObject<HTMLElement | null>
  label: string
  children: React.ReactNode
}

export function Menu({ open, onClose, trigger, label, children }: MenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  // Track whether the menu was previously open so we only restore focus on a
  // deliberate open→closed transition, not on unmount from an already-closed state.
  const wasOpen = useRef(false)

  // Focus first item on open; restore focus to trigger on deliberate close.
  useEffect(() => {
    if (open) {
      wasOpen.current = true
      const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]')
      items?.[0]?.focus()
    } else {
      if (wasOpen.current) {
        wasOpen.current = false
        trigger.current?.focus()
      }
    }
  }, [open, trigger])

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const items = Array.from(
        menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
      )
      const idx = items.indexOf(document.activeElement as HTMLElement)
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
      else if (e.key === 'ArrowDown') { e.preventDefault(); items[(idx + 1) % items.length]?.focus() }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(idx - 1 + items.length) % items.length]?.focus() }
    },
    [onClose],
  )

  if (!open) return null
  return (
    <>
      <div aria-hidden onClick={onClose}
           style={{ position: 'fixed', inset: 0, zIndex: 800 }} />
      <div ref={menuRef} role="menu" aria-label={label} onKeyDown={onKeyDown}
           style={{ position: 'absolute', zIndex: 801, minWidth: 200, padding: 4,
                    background: 'var(--bg-2)', border: '1px solid var(--line-2)',
                    borderRadius: 'var(--radius)', boxShadow: '0 8px 40px -8px var(--shadow-overlay)' }}>
        {children}
      </div>
    </>
  )
}
