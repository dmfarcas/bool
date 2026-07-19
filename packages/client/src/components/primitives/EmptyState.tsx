// packages/client/src/components/primitives/EmptyState.tsx
export interface EmptyStateProps {
  title: string
  description?: string
  icon?: React.ReactNode
  action?: { label: string; onClick: () => void }
}

export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center',
                  justifyContent: 'center', gap: 8, padding: '48px 24px', textAlign: 'center' }}>
      {icon && <div aria-hidden style={{ color: 'var(--ink-2)', marginBottom: 4 }}>{icon}</div>}
      <h2 style={{ margin: 0, fontFamily: 'var(--sans)', fontSize: 15, color: 'var(--ink-0)' }}>{title}</h2>
      {description && (
        <p style={{ margin: 0, maxWidth: 340, fontFamily: 'var(--sans)', fontSize: 13, color: 'var(--ink-2)' }}>
          {description}
        </p>
      )}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          style={{ marginTop: 8, fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 600,
                   padding: '8px 16px', minHeight: 24, borderRadius: 'var(--radius-sm)',
                   border: '1px solid var(--green)', background: 'var(--green)',
                   color: 'var(--on-accent)', cursor: 'pointer' }}
        >
          {action.label}
        </button>
      )}
    </div>
  )
}
