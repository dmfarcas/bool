// packages/client/src/components/primitives/Kbd.tsx
export function Kbd({ keys }: { keys: string[] }) {
  return (
    <span style={{ display: 'inline-flex', gap: 3 }}>
      {keys.map((k, i) => (
        <kbd key={i} style={{ fontFamily: 'var(--mono)', fontSize: 10, lineHeight: 1,
             padding: '2px 5px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-4)',
             border: '1px solid var(--line-2)', color: 'var(--ink-1)' }}>
          {k}
        </kbd>
      ))}
    </span>
  )
}
