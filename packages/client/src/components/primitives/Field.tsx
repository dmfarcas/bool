// packages/client/src/components/primitives/Field.tsx
import { useState, useId } from 'react'

export interface FieldProps {
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
  validate?: (v: string) => string | null
  required?: boolean
  autoComplete?: string
  placeholder?: string
  passwordToggle?: boolean
  id?: string
}

export function Field({
  label, value, onChange, type = 'text', validate,
  required, autoComplete, placeholder, passwordToggle, id,
}: FieldProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  const errId = `${inputId}-err`
  const [touched, setTouched] = useState(false)
  const [reveal, setReveal] = useState(false)
  const error = touched && validate ? validate(value) : null
  const effectiveType = passwordToggle ? (reveal ? 'text' : 'password') : type

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <label
          htmlFor={inputId}
          style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '0.06em',
                   textTransform: 'uppercase', color: 'var(--ink-1)' }}
        >
          {label}
        </label>
        {required && <span aria-hidden style={{ color: 'var(--red)', fontFamily: 'var(--mono)', fontSize: 11 }}>*</span>}
      </div>
      <div style={{ position: 'relative', display: 'flex' }}>
        <input
          id={inputId}
          type={effectiveType}
          value={value}
          required={required}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errId : undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setTouched(true)}
          style={{
            flex: 1, fontFamily: 'var(--mono)', fontSize: 13, color: 'var(--ink-0)',
            background: 'var(--bg-3)', border: `1px solid ${error ? 'var(--red)' : 'var(--line-2)'}`,
            borderRadius: 'var(--radius-sm)', padding: '8px 9px', outline: 'none', width: '100%',
            boxSizing: 'border-box', minHeight: 24,
          }}
        />
        {passwordToggle && (
          <button
            type="button"
            aria-label={reveal ? 'Hide password' : 'Show password'}
            onClick={() => setReveal((r) => !r)}
            style={{ position: 'absolute', right: 4, top: 0, bottom: 0, background: 'none',
                     border: 'none', color: 'var(--ink-2)', cursor: 'pointer', fontSize: 12,
                     fontFamily: 'var(--mono)', padding: '0 6px' }}
          >
            {reveal ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {error && (
        <p id={errId} role="alert"
           style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0,
                    fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--red)' }}>
          <span aria-hidden>⚠</span>{error}
        </p>
      )}
    </div>
  )
}
