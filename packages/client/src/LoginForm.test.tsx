import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { LoginForm } from './LoginForm.js'
import * as setupClient from './setup-client.js'

const mockSignIn = vi.fn().mockResolvedValue({ data: {}, error: null })
const mockSignUp = vi.fn().mockResolvedValue({ data: {}, error: null })

vi.mock('./auth-client.js', () => ({
  authClient: {
    signIn: { username: (...args: unknown[]) => mockSignIn(...args) },
    signUp: { email: (...args: unknown[]) => mockSignUp(...args) },
    signOut: vi.fn(),
  },
  useSession: () => ({ data: null, isPending: false }),
}))

beforeEach(() => {
  vi.restoreAllMocks()
  mockSignIn.mockResolvedValue({ data: {}, error: null })
  mockSignUp.mockResolvedValue({ data: {}, error: null })
})

describe('LoginForm', () => {
  it('renders a branded sign-in card with real labels (no placeholder-only inputs)', () => {
    render(<LoginForm />)
    expect(screen.getByLabelText('Username')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^sign in$/i })).toBeInTheDocument()
  })

  it('does not block paste in the password field (WCAG 2.2 §3.3.8)', () => {
    render(<LoginForm />)
    const pw = screen.getByLabelText('Password') as HTMLInputElement
    const evt = new Event('paste', { bubbles: true, cancelable: true })
    expect(pw.dispatchEvent(evt)).toBe(true) // not prevented
  })

  it('signs in via authClient.signIn.username', async () => {
    render(<LoginForm />)
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'kai' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'hunter2hunter' } })
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }))
    await waitFor(() =>
      expect(mockSignIn).toHaveBeenCalledWith({ username: 'kai', password: 'hunter2hunter' }),
    )
  })

  it('register mode requires an invite code and shows an icon+text error when invalid', async () => {
    vi.spyOn(setupClient, 'validateInvite').mockResolvedValue({ valid: false })
    render(<LoginForm />)
    fireEvent.click(screen.getByRole('button', { name: /create an account/i }))
    const invite = screen.getByLabelText('Invite code')
    fireEvent.change(invite, { target: { value: 'BAD1-BAD2-BAD3' } })
    fireEvent.blur(invite)
    expect(await screen.findByText(/invite code is not valid/i)).toBeInTheDocument()
    // The error must be programmatically associated with the input (a11y):
    // aria-invalid set and aria-describedby points at the element holding the error text.
    expect(invite).toHaveAttribute('aria-invalid', 'true')
    const describedBy = invite.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    expect(document.getElementById(describedBy!)).toHaveTextContent(/invite code is not valid/i)
  })

  it('register with a valid invite calls signUp.email with the invite code', async () => {
    vi.spyOn(setupClient, 'validateInvite').mockResolvedValue({ valid: true })
    render(<LoginForm />)
    fireEvent.click(screen.getByRole('button', { name: /create an account/i }))
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'newbie' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'n@example.com' } })
    fireEvent.change(screen.getByLabelText('Invite code'), { target: { value: 'GOOD-GOOD-GOOD' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correcthorse' } })
    fireEvent.click(screen.getByRole('button', { name: /create account/i }))
    await waitFor(() =>
      expect(mockSignUp).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'n@example.com', username: 'newbie', inviteCode: 'GOOD-GOOD-GOOD' }),
      ),
    )
  })
})
