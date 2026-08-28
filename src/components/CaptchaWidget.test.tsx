/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CaptchaWidget } from './CaptchaWidget'
import type { Challenge } from '../lib/challenges'
import { LOCK_SECONDS } from '../lib/session'

/**
 * End-to-end coverage of the demo flow: the checkbox card appears, "checking
 * your browser" gives way to a puzzle with a text box, a wrong answer burns an
 * attempt, and the right answer produces a verified result.
 *
 * The puzzle is random on purpose, so the test captures the live challenge
 * through the same `onChallengeChange` hook the demo page uses.
 */

function mountWidget() {
  const live: { challenge: Challenge | null } = { challenge: null }
  render(<CaptchaWidget onChallengeChange={(c) => (live.challenge = c)} />)
  return live
}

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

describe('CaptchaWidget', () => {
  it('shows the checkbox card, then the puzzle with an answer box', () => {
    const live = mountWidget()

    expect(screen.getByText(/I’m not a robot/i)).toBeTruthy()
    expect(screen.getByText('Checking your browser…')).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()

    advance(1200) // boot delay -> first challenge

    expect(live.challenge).not.toBeNull()
    expect(screen.getByRole('textbox')).toBeTruthy()
    expect(screen.getByText(live.challenge!.prompt)).toBeTruthy()
    expect(screen.getByRole('button', { name: /verify/i })).toBeTruthy()
    // The artwork is a canvas, so the answer must not be readable from the DOM.
    // (Only asserted for the text puzzle: a numeric answer like "3" would
    // trivially collide with copy such as "3 of 3 attempts left".)
    expect(screen.getByRole('img')).toBeTruthy()
    expect(document.querySelector('canvas')).toBeTruthy()
    if (live.challenge!.kind === 'text') {
      expect(document.body.textContent).not.toContain(live.challenge!.answer)
    }
    expect(screen.getByText('3 of 3 attempts left')).toBeTruthy()
  })

  it('verifies a correct answer and shows the result with a token', () => {
    const live = mountWidget()
    advance(1200)
    const challenge = live.challenge!

    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: `  ${challenge.answer}!` } })
    fireEvent.click(screen.getByRole('button', { name: /verify/i }))

    expect(screen.getByText('Verifying your answer…')).toBeTruthy()
    advance(900)

    expect(screen.getByText(/You look human/i)).toBeTruthy()
    expect(screen.getByText(/Verified in/)).toBeTruthy()
    expect(screen.getByText(/^AC\./)).toBeTruthy()
    expect(screen.getByRole('button', { name: /run again/i })).toBeTruthy()
  })

  it('locks the widget after three wrong answers and recovers on the cool-down', () => {
    const live = mountWidget()
    advance(1200)
    const first = live.challenge!

    const submitWrong = () => {
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'not-the-answer' } })
      fireEvent.click(screen.getByRole('button', { name: /verify/i }))
      advance(900)
    }

    submitWrong()
    expect(screen.getByText('That is not the answer. 2 attempts left.')).toBeTruthy()
    expect(screen.getByText('2 of 3 attempts left')).toBeTruthy()

    submitWrong()
    expect(screen.getByText('That is not the answer. 1 attempt left.')).toBeTruthy()

    submitWrong()
    expect(screen.getByText(/Too many failed attempts/i)).toBeTruthy()
    expect(screen.getByText(new RegExp(`${LOCK_SECONDS}s`))).toBeTruthy()

    advance(LOCK_SECONDS * 1000 + 400)

    expect(screen.getByText('Cool-down finished — here is a new puzzle.')).toBeTruthy()
    expect(screen.getByText('3 of 3 attempts left')).toBeTruthy()
    expect(live.challenge!.id).not.toBe(first.id)
  })

  it('re-issues a puzzle when the user asks for a new one', () => {
    const live = mountWidget()
    advance(1200)
    const before = live.challenge!

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'typo' } })
    fireEvent.click(screen.getByRole('button', { name: /new puzzle/i }))
    advance(120)

    expect(live.challenge!.id).not.toBe(before.id)
    expect(screen.getByRole('textbox')).toBeTruthy()
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('')
    expect(screen.getByText('New puzzle issued.')).toBeTruthy()
  })
})
