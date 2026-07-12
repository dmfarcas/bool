import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import * as authClientMod from './auth-client.js'
import * as setupClient from './setup-client.js'

beforeEach(() => {
  vi.restoreAllMocks()
})

import { AuthGate } from './AuthGate.js'

describe('AuthGate', () => {
  it('shows the SetupWizard when unauthenticated and zero users exist', async () => {
    vi.spyOn(authClientMod, 'useSession').mockReturnValue({ data: null, isPending: false } as never)
    vi.spyOn(setupClient, 'fetchSetupStatus').mockResolvedValue({ needsSetup: true })
    render(<AuthGate><div>app</div></AuthGate>)
    expect(await screen.findByRole('heading', { name: /admin account/i })).toBeInTheDocument()
  })

  it('shows the LoginForm when unauthenticated and users already exist', async () => {
    vi.spyOn(authClientMod, 'useSession').mockReturnValue({ data: null, isPending: false } as never)
    vi.spyOn(setupClient, 'fetchSetupStatus').mockResolvedValue({ needsSetup: false })
    render(<AuthGate><div>app</div></AuthGate>)
    expect(await screen.findByRole('button', { name: /^sign in$/i })).toBeInTheDocument()
  })

  it('renders children when authenticated', async () => {
    vi.spyOn(authClientMod, 'useSession').mockReturnValue({ data: { user: {} }, isPending: false } as never)
    vi.spyOn(setupClient, 'fetchSetupStatus').mockResolvedValue({ needsSetup: false })
    render(<AuthGate><div>app-content</div></AuthGate>)
    expect(await screen.findByText('app-content')).toBeInTheDocument()
  })

  it('renders Loading… while session is pending', async () => {
    vi.spyOn(authClientMod, 'useSession').mockReturnValue({ data: null, isPending: true } as never)
    vi.spyOn(setupClient, 'fetchSetupStatus').mockResolvedValue({ needsSetup: false })
    render(<AuthGate><div>INNER</div></AuthGate>)
    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(screen.queryByText('INNER')).not.toBeInTheDocument()
  })
})
