import { useEffect, useState, type ReactNode } from 'react'
import { useSession } from './auth-client.js'
import { LoginForm } from './LoginForm.js'
import { SetupWizard } from './SetupWizard.js'
import { fetchSetupStatus } from './setup-client.js'

export function AuthGate({ children }: { children: ReactNode }) {
  const { data: session, isPending } = useSession()
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null)

  useEffect(() => {
    let alive = true
    fetchSetupStatus()
      .then((s) => { if (alive) setNeedsSetup(s.needsSetup) })
      .catch(() => { if (alive) setNeedsSetup(false) })
    return () => { alive = false }
  }, [])

  if (isPending || needsSetup === null) return <main>Loading…</main>
  if (session) return <>{children}</>
  if (needsSetup) return <SetupWizard onComplete={() => setNeedsSetup(false)} />
  return <LoginForm />
}
