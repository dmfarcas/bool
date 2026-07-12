// packages/client/src/components/primitives/EmptyState.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { EmptyState } from './EmptyState.js'

describe('EmptyState', () => {
  it('renders title and description', () => {
    render(<EmptyState title="No networks yet" description="Connect one to start chatting" />)
    expect(screen.getByRole('heading', { name: 'No networks yet' })).toBeInTheDocument()
    expect(screen.getByText('Connect one to start chatting')).toBeInTheDocument()
  })

  it('renders a single primary CTA and calls its handler', () => {
    const onClick = vi.fn()
    render(<EmptyState title="No networks yet" action={{ label: 'Connect a network', onClick }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Connect a network' }))
    expect(onClick).toHaveBeenCalledOnce()
  })
})
