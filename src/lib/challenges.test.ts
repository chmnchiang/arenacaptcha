import { describe, expect, it } from 'vitest'
import {
  checkAnswer,
  createChallenge,
  createCountChallenge,
  createOddOneOutChallenge,
  createTextChallenge,
  makeRng,
  normaliseAnswer,
} from './challenges'

describe('makeRng', () => {
  it('is deterministic for a seed and stays in [0, 1)', () => {
    const a = makeRng(42)
    const b = makeRng(42)
    const values = Array.from({ length: 200 }, () => a())
    expect(values).toEqual(Array.from({ length: 200 }, () => b()))
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})

describe('challenge generation', () => {
  it('rebuilds the identical challenge from the same seed', () => {
    expect(createTextChallenge(7)).toEqual(createTextChallenge(7))
    expect(createCountChallenge(7)).toEqual(createCountChallenge(7))
    expect(createOddOneOutChallenge(7)).toEqual(createOddOneOutChallenge(7))
  })

  it('uses a different seed for a different challenge', () => {
    expect(createTextChallenge(1).code).not.toEqual(createTextChallenge(2).code)
  })

  it('only uses unambiguous characters and the fixed length', () => {
    for (let seed = 0; seed < 400; seed++) {
      const { code } = createTextChallenge(seed)
      expect(code).toHaveLength(6)
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXY3456789]{6}$/)
    }
  })

  it('keeps the count answer consistent with the generated puzzle', () => {
    for (let seed = 0; seed < 400; seed++) {
      const c = createCountChallenge(seed)
      const n = Number(c.answer)
      expect(n).toBe(c.count)
      expect(n).toBeGreaterThanOrEqual(3)
      expect(n).toBeLessThanOrEqual(7)
      expect(c.distractors).not.toContain(c.target)
      expect(new Set(c.distractors).size).toBe(c.distractors.length)
    }
  })

  it('always tilts the odd glyph enough to be visible', () => {
    for (let seed = 0; seed < 400; seed++) {
      const c = createOddOneOutChallenge(seed)
      expect(c.index).toBeGreaterThanOrEqual(1)
      expect(c.index).toBeLessThanOrEqual(9)
      expect(Math.abs(c.tilt)).toBeGreaterThanOrEqual(25)
      expect(Math.abs(c.tilt)).toBeLessThanOrEqual(70)
      expect(c.answer).toBe(String(c.index))
    }
  })

  it('creates a well-formed challenge of a random kind', () => {
    for (let seed = 0; seed < 200; seed++) {
      const c = createChallenge(seed)
      expect(['text', 'count', 'odd-one-out']).toContain(c.kind)
      expect(c.prompt.length).toBeGreaterThan(10)
      expect(c.hint.length).toBeGreaterThan(5)
      expect(c.placeholder.length).toBeGreaterThan(3)
    }
  })
})

describe('normaliseAnswer', () => {
  it.each([
    ['  6 ', '6'],
    ['6.', '6'],
    ['six', '6'],
    ['SIX', '6'],
    ['  Seven!! ', '7'],
    ['3kq2mb', '3kq2mb'],
    ['3KQ2-MB', '3kq2mb'],
    ['“7”', '7'],
    ['', ''],
    ['   ', ''],
  ])('normalises %j to %j', (input, expected) => {
    expect(normaliseAnswer(input)).toBe(expected)
  })
})

describe('checkAnswer', () => {
  it('accepts an exact text answer regardless of case, spaces and punctuation', () => {
    const c = createTextChallenge(11)
    expect(checkAnswer(c, c.code).correct).toBe(true)
    expect(checkAnswer(c, ` ${c.code.toLowerCase()}!! `).correct).toBe(true)
    expect(checkAnswer(c, `${c.code.slice(0, 5)}?`).correct).toBe(false)
  })

  it('accepts digits and number words for the counting puzzle', () => {
    const c = createCountChallenge(3)
    expect(checkAnswer(c, String(c.count)).correct).toBe(true)
    expect(checkAnswer(c, normaliseAnswer('  ' + c.count + '  ')).correct).toBe(true)
    expect(checkAnswer(c, c.count === 3 ? 'three' : String(c.count + 1)).correct).toBe(
      c.count === 3,
    )
  })

  it('only accepts the tilted tile position for the orientation puzzle', () => {
    const c = createOddOneOutChallenge(5)
    expect(checkAnswer(c, String(c.index)).correct).toBe(true)
    const other = c.index === 1 ? 2 : c.index - 1
    expect(checkAnswer(c, String(other)).correct).toBe(false)
  })

  it('reports empty input separately from a wrong answer', () => {
    const c = createTextChallenge(9)
    for (const blank of ['', '   ', '!!!']) {
      const result = checkAnswer(c, blank)
      expect(result.empty).toBe(true)
      expect(result.correct).toBe(false)
    }
  })

  it('compares normalised values on both sides', () => {
    const c = createTextChallenge(9)
    const result = checkAnswer(c, 'ZZ ZZ ZZ')
    expect(result.given).toBe('zzzzzz')
    expect(result.expected).toBe(normaliseAnswer(c.code))
    expect(result.correct).toBe(result.expected === 'zzzzzz')
  })
})
