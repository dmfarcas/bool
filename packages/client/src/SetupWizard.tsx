import { useState } from 'react'
import { Field } from './components/primitives/Field.js'
import { authClient } from './auth-client.js'
import { OnboardingThemeStep } from './OnboardingThemeStep.js'

const cardStyle: React.CSSProperties = {
  width: 'min(380px, 92vw)', margin: '48px auto', background: 'var(--bg-1)',
  border: '1px solid var(--line-2)', borderRadius: 14, padding: '28px 26px',
  boxShadow: '0 30px 80px -30px var(--shadow-overlay)',
}

function validateUsername(v: string): string | null {
  if (v.trim().length < 2) return 'Username must be at least 2 characters'
  return null
}
function validateEmail(v: string): string | null {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return 'Enter a valid email address'
  return null
}
function validatePassword(v: string): string | null {
  if (v.length < 8) return 'Password must be at least 8 characters'
  return null
}

export function SetupWizard({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = useState<'admin' | 'vibe'>('admin')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function createAdmin(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (validateUsername(username) || validateEmail(email) || validatePassword(password)) {
      setError('Please fix the errors above before continuing')
      return
    }
    setBusy(true)
    const res = await authClient.signUp.email({ email, password, name: username, username })
    setBusy(false)
    if (res.error) {
      setError(res.error.message ?? 'Could not create the admin account')
      return
    }
    setStep('vibe')
  }

  if (step === 'vibe') {
    return (
      <main style={cardStyle}>
        <div style={{ fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 22, color: 'var(--green)', marginBottom: 6 }}>
          bool<span style={{ color: 'var(--ink-0)' }}>_</span>
        </div>
        <OnboardingThemeStep onDone={onComplete} />
      </main>
    )
  }

  return (
    <main style={cardStyle}>
      <div style={{ fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 22, color: 'var(--green)', marginBottom: 6 }}>
        bool<span style={{ color: 'var(--ink-0)' }}>_</span>
      </div>
      <p style={{ margin: '0 0 20px', fontSize: 13, color: 'var(--ink-2)' }}>
        Welcome. Create the admin account — no config files.
      </p>
      <form onSubmit={createAdmin} aria-label="Create admin account">
        <h1 style={{ fontSize: 17, fontWeight: 600, marginBottom: 16 }}>Create your admin account</h1>
        <Field label="Username" value={username} onChange={setUsername} autoComplete="username"
               required validate={validateUsername} />
        <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email"
               required validate={validateEmail} />
        <Field label="Password" type="password" value={password} onChange={setPassword}
               autoComplete="new-password" required passwordToggle validate={validatePassword} />
        <p style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-2)', margin: '2px 0 14px' }}>
          At least 8 characters. Paste and password managers are welcome.
        </p>
        {error && (
          <p role="alert" style={{ display: 'flex', alignItems: 'center', gap: 6,
             fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--red)', margin: '0 0 12px' }}>
            <span aria-hidden>⚠</span>{error}
          </p>
        )}
        <button type="submit" disabled={busy}
          style={{ width: '100%', fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 600,
                   padding: '10px 16px', minHeight: 44, borderRadius: 'var(--radius-sm)',
                   border: '1px solid var(--green)', background: 'var(--green)',
                   color: 'var(--on-accent)', cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Creating…' : 'Create admin & continue'}
        </button>
      </form>
    </main>
  )
}
