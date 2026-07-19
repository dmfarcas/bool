import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { SetupWizard } from './SetupWizard.js'

const mockSignUpEmail = vi.fn().mockResolvedValue({ data: {}, error: null })

vi.mock('./auth-client.js', () => ({
  authClient: {
    signUp: { email: (...args: unknown[]) => mockSignUpEmail(...args) },
    signIn: { username: vi.fn().mockResolvedValue({ data: {}, error: null }) },
    signOut: vi.fn(),
  },
  useSession: () => ({ data: null, isPending: false }),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mockSignUpEmail.mockResolvedValue({ data: {}, error: null })
})

describe('SetupWizard', () => {
  it('renders a branded admin-creation card with real labels', () => {
    render(<SetupWizard onComplete={() => {}} />)
    expect(screen.getByRole('heading', { name: /admin account/i })).toBeInTheDocument()
    expect(screen.getByLabelText('Username')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
  })

  it('does not block paste in the password field (WCAG 2.2 §3.3.8)', () => {
    render(<SetupWizard onComplete={() => {}} />)
    const pw = screen.getByLabelText('Password') as HTMLInputElement
    const evt = new Event('paste', { bubbles: true, cancelable: true })
    const prevented = !pw.dispatchEvent(evt)
    expect(prevented).toBe(false) // no preventDefault was called
  })

  it('creates the admin via signUp.email then advances to pick-your-vibe', async () => {
    render(<SetupWizard onComplete={() => {}} />)
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'ada' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correcthorse' } })
    fireEvent.click(screen.getByRole('button', { name: /create admin/i }))
    await waitFor(() =>
      expect(mockSignUpEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'ada@example.com', username: 'ada', name: 'ada' }),
      ),
    )
    expect(await screen.findByRole('radiogroup', { name: /theme/i })).toBeInTheDocument()
  })

  it('surfaces a server error as an icon+text alert', async () => {
    mockSignUpEmail.mockResolvedValue({ data: null, error: { message: 'Username taken' } })
    render(<SetupWizard onComplete={() => {}} />)
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'ada' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correcthorse' } })
    fireEvent.click(screen.getByRole('button', { name: /create admin/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Username taken')
  })
})
