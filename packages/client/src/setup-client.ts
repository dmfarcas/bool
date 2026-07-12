export async function fetchSetupStatus(): Promise<{ needsSetup: boolean }> {
  const res = await fetch('/api/setup-status', { credentials: 'include' })
  if (!res.ok) return { needsSetup: false }
  return res.json()
}

export async function validateInvite(code: string): Promise<{ valid: boolean }> {
  const res = await fetch(`/api/invites/${encodeURIComponent(code)}`, { credentials: 'include' })
  if (!res.ok) return { valid: false }
  return res.json()
}

export async function createInvite(): Promise<{ code: string }> {
  const res = await fetch('/api/invites', { method: 'POST', credentials: 'include' })
  if (!res.ok) throw new Error('Could not create invite')
  return res.json()
}
