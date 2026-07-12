import { useState } from 'react'
import { Field } from './components/primitives/Field.js'
import { authClient } from './auth-client.js'
import { validateInvite as checkInvite } from './setup-client.js'

const cardStyle: React.CSSProperties = {
  width: 'min(380px, 92vw)', margin: '48px auto', background: 'var(--bg-1)',
  border: '1px solid var(--line-2)', borderRadius: 14, padding: '28px 26px',
  boxShadow: '0 30px 80px -30px var(--shadow-overlay)',
}

export function LoginForm() {
  const [mode, setMode] = useState<'signin' | 'register'>('signin')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [invite, setInvite] = useState('')
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function verifyInvite() {
    if (!invite.trim()) return
    const { valid } = await checkInvite(invite.trim())
    setInviteError(valid ? null : 'That invite code is not valid')
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    let res
    if (mode === 'signin') {
      res = await authClient.signIn.username({ username, password })
    } else {
      const { valid } = await checkInvite(invite.trim())
      if (!valid) {
        setInviteError('That invite code is not valid')
        setBusy(false)
        return
      }
      res = await authClient.signUp.email({
        email, password, name: username, username, inviteCode: invite.trim(),
      } as never)
    }
    setBusy(false)
    if (res.error) setError(res.error.message ?? 'Authentication failed')
  }

  return (
    <main style={cardStyle}>
      <div style={{ fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 22, color: 'var(--green)', marginBottom: 6 }}>
        bool<span style={{ color: 'var(--ink-0)' }}>_</span>
      </div>
      <p style={{ margin: '0 0 20px', fontSize: 13, color: 'var(--ink-2)' }}>
        {mode === 'signin' ? 'Sign in to your server.' : 'Create an account with your invite.'}
      </p>
      <form onSubmit={submit} aria-label={mode === 'signin' ? 'Sign in' : 'Create account'}>
        <Field label="Username" value={username} onChange={setUsername} autoComplete="username" required
               validate={(v) => (v.trim().length < 2 ? 'Username must be at least 2 characters' : null)} />
        {mode === 'register' && (
          <>
            <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" required
                   validate={(v) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? null : 'Enter a valid email address')} />
            <div onBlur={verifyInvite}>
              <Field label="Invite code" value={invite} onChange={setInvite} required
                     placeholder="XXXX-XXXX-XXXX" />
            </div>
            {inviteError && (
              <p role="alert" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: -6, marginBottom: 12,
                 fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--red)' }}>
                <span aria-hidden>⚠</span>{inviteError}
              </p>
            )}
          </>
        )}
        <Field label="Password" type="password" value={password} onChange={setPassword} passwordToggle required
               autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
               validate={(v) => (v.length < 8 ? 'Password must be at least 8 characters' : null)} />
        {error && (
          <p role="alert" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '0 0 12px',
             fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--red)' }}>
            <span aria-hidden>⚠</span>{error}
          </p>
        )}
        <button type="submit" disabled={busy}
          style={{ width: '100%', fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 600,
                   padding: '10px 16px', minHeight: 44, borderRadius: 'var(--radius-sm)',
                   border: '1px solid var(--green)', background: 'var(--green)',
                   color: 'var(--on-accent)', cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
          {mode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--ink-2)', marginTop: 14 }}>
        <button type="button" onClick={() => { setMode(mode === 'signin' ? 'register' : 'signin'); setError(null); setInviteError(null) }}
          style={{ background: 'none', border: 'none', color: 'var(--green)', cursor: 'pointer',
                   fontFamily: 'var(--sans)', fontSize: 12, minHeight: 24 }}>
          {mode === 'signin' ? 'Have an invite? Create an account' : 'Have an account? Sign in'}
        </button>
      </p>
    </main>
  )
}
