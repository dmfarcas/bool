// packages/client/src/components/primitives/LiveLog.tsx
export function LiveLog({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="log" aria-label={label} aria-live="polite" aria-relevant="additions">
      {children}
    </div>
  )
}
