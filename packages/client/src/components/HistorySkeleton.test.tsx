import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HistorySkeleton } from './HistorySkeleton.js'

describe('HistorySkeleton', () => {
  it('is a busy status region announcing that history is loading', () => {
    render(<HistorySkeleton />)
    const status = screen.getByRole('status', { name: /loading/i })
    expect(status).toHaveAttribute('aria-busy', 'true')
  })

  it('renders the requested number of placeholder rows', () => {
    const { container } = render(<HistorySkeleton rows={5} />)
    expect(container.querySelectorAll('.skel-row').length).toBe(5)
  })
})
