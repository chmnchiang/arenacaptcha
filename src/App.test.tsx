/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

/** The page-level flow from the brief: a Start demo button that mounts the card. */

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('<App />', () => {
  it('mounts the captcha only after Start demo, then tears it down again', () => {
    render(<App />)

    expect(screen.getByText('The verification card mounts here.')).toBeTruthy()
    expect(screen.queryByText(/I’m not a robot/i)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /start demo/i }))

    expect(screen.queryByText('The verification card mounts here.')).toBeNull()
    expect(screen.getByText(/I’m not a robot/i)).toBeTruthy()
    expect(screen.queryByText('widget not mounted')).toBeNull()
    expect(screen.getByText('checking browser')).toBeTruthy()

    advance(1200)
    expect(screen.getByRole('textbox')).toBeTruthy()
    expect(screen.getByText('awaiting human answer')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /reset demo/i }))
    expect(screen.getByText('The verification card mounts here.')).toBeTruthy()
    expect(screen.getByRole('button', { name: /start demo/i })).toBeTruthy()
  })

  it('keeps the expected answer hidden until the inspector switch is used', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /start demo/i }))
    advance(1200)

    const hidden = screen.getByText('••••••')
    expect(hidden.className).toContain('inspector__answer--hidden')

    fireEvent.click(screen.getByRole('checkbox', { name: /reveal expected answer/i }))
    expect(screen.queryByText('••••••')).toBeNull()

    const revealed = document.querySelector('.inspector__answer')?.textContent ?? ''
    expect(revealed.length).toBeGreaterThan(0)
    // Whatever the puzzle type, the answer the inspector shows is the one the
    // widget scores against.
    const input = screen.getByRole('textbox') as HTMLInputElement
    fireEvent.change(input, { target: { value: revealed } })
    fireEvent.click(screen.getByRole('button', { name: /verify/i }))
    advance(900)
    expect(screen.getByText(/You look human/i)).toBeTruthy()
  })
})
