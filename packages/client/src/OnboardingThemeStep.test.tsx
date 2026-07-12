import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { OnboardingThemeStep } from './OnboardingThemeStep.js'
import { useAppearance } from './theme.js'

beforeEach(() => {
  useAppearance.getState().setTheme('a')
})

describe('OnboardingThemeStep', () => {
  it('offers the three vibes as selectable radios', () => {
    render(<OnboardingThemeStep onDone={() => {}} />)
    expect(screen.getByRole('radio', { name: /friendly/i })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /terminal/i })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /editorial/i })).toBeInTheDocument()
  })

  it('applies the theme live when a vibe is chosen (Friendly → c)', () => {
    render(<OnboardingThemeStep onDone={() => {}} />)
    fireEvent.click(screen.getByRole('radio', { name: /friendly/i }))
    expect(useAppearance.getState().theme).toBe('c')
  })

  it('Terminal maps to a, Editorial maps to b', () => {
    render(<OnboardingThemeStep onDone={() => {}} />)
    fireEvent.click(screen.getByRole('radio', { name: /editorial/i }))
    expect(useAppearance.getState().theme).toBe('b')
    fireEvent.click(screen.getByRole('radio', { name: /terminal/i }))
    expect(useAppearance.getState().theme).toBe('a')
  })

  it('calls onDone when "Enter bool" is pressed', () => {
    const onDone = vi.fn()
    render(<OnboardingThemeStep onDone={onDone} />)
    fireEvent.click(screen.getByRole('button', { name: /enter bool/i }))
    expect(onDone).toHaveBeenCalledOnce()
  })
})
