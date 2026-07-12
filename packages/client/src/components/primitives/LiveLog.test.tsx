// packages/client/src/components/primitives/LiveLog.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LiveLog } from './LiveLog.js'

describe('LiveLog', () => {
  it('renders a role=log region with an accessible name', () => {
    render(<LiveLog label="Messages"><div>hi</div></LiveLog>)
    const log = screen.getByRole('log', { name: 'Messages' })
    expect(log).toBeInTheDocument()
    // role=log implies aria-live=polite; we set it explicitly for older AT
    expect(log).toHaveAttribute('aria-live', 'polite')
  })
})
