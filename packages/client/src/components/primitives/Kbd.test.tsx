// packages/client/src/components/primitives/Kbd.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Kbd } from './Kbd.js'

describe('Kbd', () => {
  it('renders each key inside a <kbd> element', () => {
    render(<Kbd keys={['⌘', 'K']} />)
    const kbds = screen.getAllByText(/⌘|K/)
    expect(kbds.length).toBe(2)
    kbds.forEach((el) => expect(el.tagName.toLowerCase()).toBe('kbd'))
  })
})
