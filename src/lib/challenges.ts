/**
 * Challenge generation + scoring.
 *
 * Everything here is pure and front-end only, so it can be unit-tested with
 * Vitest and so the whole demo runs without a server.
 *
 * Design goal: pick questions that a sighted human answers in a couple of
 * seconds, but that break the usual bot/LLM attack paths:
 *
 *  1. `text`     — the answer is only readable as pixels. It never exists in
 *                  the DOM, so `curl`/DOM-scraping yields nothing, and the
 *                  noise/overlap/warp makes naive OCR unreliable.
 *  2. `count`    — tiny emoji scattered at random positions: exact visual
 *                  enumeration (with near-duplicate distractors) is still
 *                  unreliable for vision models, while humans just point and
 *                  count.
 *  3. `odd-one-out` — one letter in a 3x3 grid is tilted off vertical.
 *                  Solving it means resolving glyph *orientation*, which OCR
 *                  and VLM pipelines routinely normalise away.
 *
 * Answers are normalised leniently (see `normaliseAnswer`) so that a tired
 * human typing "six", "6" or "6." is never punished — friction is aimed at
 * machines, not people.
 */

export type ChallengeKind = 'text' | 'count' | 'odd-one-out'

export interface BaseChallenge {
  id: string
  kind: ChallengeKind
  /** Question shown above the image. */
  prompt: string
  /** Placeholder for the answer input. */
  placeholder: string
  /** Short helper under the input. */
  hint: string
  /** Expected answer, kept client-side (a real product would score on a server). */
  answer: string
  /** Deterministic seed so the same challenge can be re-rendered identically. */
  seed: number
}

export interface TextChallenge extends BaseChallenge {
  kind: 'text'
  code: string
}

export interface CountChallenge extends BaseChallenge {
  kind: 'count'
  target: string
  distractors: string[]
  count: number
}

export interface OddOneOutChallenge extends BaseChallenge {
  kind: 'odd-one-out'
  /** The glyph every tile shows. */
  glyph: string
  /** 1-based position of the rotated glyph in the 3x3 grid. */
  index: number
  /** Rotation applied to the odd tile, in degrees. */
  tilt: number
}

export type Challenge = TextChallenge | CountChallenge | OddOneOutChallenge

/* ------------------------------------------------------------------ *
 * Deterministic pseudo-randomness (mulberry32) — a seeded generator
 * lets the canvas renderer redraw the identical image on resize.
 * ------------------------------------------------------------------ */

export type Rng = () => number

export function makeRng(seed: number): Rng {
  let a = seed >>> 0
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]
}

function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

function shuffle<T>(rng: Rng, items: T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Ambiguous glyphs (0/O, 1/I/l, …) are excluded so humans are not punished. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXY3456789'
const CODE_LENGTH = 6

const COUNT_POOL = ['🍎', '🍊', '🍋', '🍇', '🍉', '🍓', '🥝', '🌸', '⭐', '❤️', '🔵', '🟢']
/* Letters with no rotational symmetry, so a tilted one is obvious to a human.
   Drawn from system fonts — no emoji-font dependency. */
const ODD_POOL = ['F', 'R', 'L', 'T', 'P', 'G', 'K', 'Y', 'E', 'J', 'S', 'N']

function newSeed(): number {
  const buf = new Uint32Array(1)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf)
  } else {
    buf[0] = Math.floor(Math.random() * 0xffffffff)
  }
  return buf[0]
}

function makeId(rng: Rng): string {
  let id = ''
  for (let i = 0; i < 10; i++) id += Math.floor(rng() * 36).toString(36)
  return `chg-${id}`
}

export function createTextChallenge(seed = newSeed()): TextChallenge {
  const rng = makeRng(seed)
  const code = Array.from({ length: CODE_LENGTH }, () => pick(rng, [...CODE_ALPHABET])).join('')
  return {
    id: makeId(rng),
    kind: 'text',
    seed,
    code,
    answer: code,
    prompt: 'Type the characters you see in the image.',
    placeholder: 'e.g. 7KQ2MB',
    hint: 'All 6 characters. Case does not matter.',
  }
}

export function createCountChallenge(seed = newSeed()): CountChallenge {
  const rng = makeRng(seed)
  const drawn = shuffle(rng, COUNT_POOL)
  const target = drawn[0]
  // Distractors are visually similar (same palette family) to make exact
  // counting the hard part, rather than "find the red thing".
  const distractors = drawn.slice(1, 1 + randInt(rng, 2, 4))
  const count = randInt(rng, 3, 7)
  return {
    id: makeId(rng),
    kind: 'count',
    seed,
    target,
    distractors,
    count,
    answer: String(count),
    prompt: `How many ${target} do you see?`,
    placeholder: 'Number only',
    hint: 'Type a digit, e.g. 4',
  }
}

export function createOddOneOutChallenge(seed = newSeed()): OddOneOutChallenge {
  const rng = makeRng(seed)
  const glyph = pick(rng, ODD_POOL)
  const index = randInt(rng, 1, 9)
  // Tilt is always clearly non-upright (>= 25deg) so a human can spot it, but
  // the answer space is only 1..9, so this type is paired with throttling.
  const tilt = (rng() < 0.5 ? -1 : 1) * randInt(rng, 25, 70)
  return {
    id: makeId(rng),
    kind: 'odd-one-out',
    seed,
    glyph,
    index,
    tilt,
    answer: String(index),
    prompt: `Every “${glyph}” is upright except one that is tilted. Type the position of the tilted one.`,
    placeholder: 'Position 1–9',
    hint: 'Tiles are numbered left-to-right, top-to-bottom, starting at 1.',
  }
}

/** Pick a random challenge type. */
export function createChallenge(seed = newSeed()): Challenge {
  const rng = makeRng(seed ^ 0x9e3779b9)
  const kind = pick(rng, ['text', 'count', 'odd-one-out'] as const)
  switch (kind) {
    case 'text':
      return createTextChallenge(seed)
    case 'count':
      return createCountChallenge(seed)
    case 'odd-one-out':
      return createOddOneOutChallenge(seed)
  }
}

/* ------------------------------------------------------------------ *
 * Answer checking
 * ------------------------------------------------------------------ */

const NUMBER_WORDS: Record<string, string> = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
}

export function normaliseAnswer(raw: string): string {
  let out = raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // strip accents
    .replace(/[^a-z0-9]/g, '') // drop spaces, punctuation, emoji variation selectors
  const asWord = NUMBER_WORDS[out]
  if (asWord) out = asWord
  return out
}

export interface CheckResult {
  correct: boolean
  expected: string
  given: string
  empty: boolean
}

export function checkAnswer(challenge: Challenge, raw: string): CheckResult {
  const given = normaliseAnswer(raw)
  const expected = normaliseAnswer(challenge.answer)
  if (!given) {
    return { correct: false, expected, given, empty: true }
  }
  // Exact match on purpose: any tolerance (e.g. "one character may be wrong")
  // would hand guessers a large shortcut, since partial matches would be
  // accepted far more often than intended.
  return { correct: given === expected, expected, given, empty: false }
}
