// packages/client/src/components/primitives/Field.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Field } from './Field.js'

describe('Field', () => {
  it('associates the label with the input', () => {
    render(<Field label="Username" value="" onChange={() => {}} />)
    expect(screen.getByLabelText('Username')).toBeInTheDocument()
  })

  it('shows an inline error with text (not color-only) after blur when validation fails', () => {
    render(
      <Field
        label="Username"
        value="a"
        onChange={() => {}}
        validate={(v) => (v.length < 3 ? 'Must be at least 3 characters' : null)}
      />,
    )
    const input = screen.getByLabelText('Username')
    fireEvent.blur(input)
    const err = screen.getByText('Must be at least 3 characters')
    expect(err).toBeInTheDocument()
    // error is wired to the input for screen readers
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input.getAttribute('aria-describedby')).toBe(err.getAttribute('id'))
  })

  it('does not show the error before blur', () => {
    render(
      <Field label="Username" value="a" onChange={() => {}} validate={() => 'bad'} />,
    )
    expect(screen.queryByText('bad')).not.toBeInTheDocument()
  })

  it('toggles password visibility when passwordToggle is set', () => {
    render(<Field label="Password" type="password" value="secret" onChange={() => {}} passwordToggle />)
    const input = screen.getByLabelText('Password')
    expect(input).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: /show password/i }))
    expect(input).toHaveAttribute('type', 'text')
  })
})
