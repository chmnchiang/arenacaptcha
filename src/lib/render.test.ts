import { afterEach, describe, expect, it } from 'vitest'
import { CHALLENGE_SIZE, renderChallenge } from './render'
import { createCountChallenge, createOddOneOutChallenge, createTextChallenge } from './challenges'

/**
 * The renderer is the security boundary: if the artwork does not faithfully
 * encode the answer, nobody can solve it. These tests drive renderChallenge
 * with a mock 2D context that records `fillText` calls together with the
 * active transform, so we can assert on *what is painted* without a browser.
 */

type Matrix = [number, number, number, number, number, number]

interface Paint {
  text: string
  x: number
  y: number
  rotation: number
  scale: number
  font: string
}

class MockContext {
  paints: Paint[] = []
  private m: Matrix = [1, 0, 0, 1, 0, 0]
  private stack: Matrix[] = []
  font = '10px sans-serif'
  fillStyle = ''
  strokeStyle = ''
  lineWidth = 1
  textAlign = 'start'
  textBaseline = 'alphabetic'

  save() {
    this.stack.push([...this.m] as Matrix)
  }
  restore() {
    const top = this.stack.pop()
    if (top) this.m = top
  }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
    this.m = [a, b, c, d, e, f]
  }
  scale(sx: number, sy: number) {
    const [a, b, c, d, e, f] = this.m
    this.m = [a * sx, b * sx, c * sy, d * sy, e, f]
  }
  translate(x: number, y: number) {
    const [a, b, c, d, e, f] = this.m
    this.m = [a, b, c, d, a * x + c * y + e, b * x + d * y + f]
  }
  rotate(rad: number) {
    const [a, b, c, d, e, f] = this.m
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    this.m = [a * cos + c * sin, b * cos + d * sin, -a * sin + c * cos, -b * sin + d * cos, e, f]
  }
  fillText(text: string, x: number, y: number) {
    const [a, b, c, d, e, f] = this.m
    // Uniform scale (devicePixelRatio); divide it out so tests can reason in
    // logical CSS pixels regardless of the dpr passed to renderChallenge.
    const unit = Math.hypot(a, b) || 1
    this.paints.push({
      text,
      x: (a * x + c * y + e) / unit,
      y: (b * x + d * y + f) / unit,
      rotation: (Math.atan2(b, a) * 180) / Math.PI,
      scale: unit,
      font: this.font,
    })
  }
  // Everything below is accepted and ignored: it only affects texture, not truth.
  beginPath() {}
  closePath() {}
  moveTo() {}
  lineTo() {}
  quadraticCurveTo() {}
  bezierCurveTo() {}
  ellipse() {}
  rect() {}
  fill() {}
  stroke() {}
  clip() {}
  fillRect() {}
  clearRect() {}
  strokeRect() {}
  drawImage() {}
}

function makeCanvas() {
  const ctx = new MockContext()
  return {
    ctx,
    canvas: {
      width: 0,
      height: 0,
      style: {} as Record<string, string>,
      getContext: (kind: string) => (kind === '2d' ? ctx : null),
    },
  }
}

const originals: [string, unknown][] = []

/**
 * The distorted-text pass paints onto a scratch canvas (`document.createElement('canvas')`)
 * and only composites it afterwards, so the fake document keeps a registry of
 * every scratch context for assertions.
 */
function installFakeDocument() {
  const scratch: MockContext[] = []
  const fake = {
    createElement: () => {
      const made = makeCanvas()
      scratch.push(made.ctx)
      return made.canvas
    },
  }
  originals.push(['document', (globalThis as Record<string, unknown>).document])
  ;(globalThis as Record<string, unknown>).document = fake
  return scratch
}

afterEach(() => {
  for (const [key, value] of originals.splice(0).reverse()) {
    ;(globalThis as Record<string, unknown>)[key] = value
  }
})

describe('renderChallenge', () => {
  it('paints exactly the six characters of the text challenge, scaled and sized', () => {
    const scratch = installFakeDocument()
    const challenge = createTextChallenge(21)
    const { canvas, ctx } = makeCanvas()
    renderChallenge(canvas as unknown as HTMLCanvasElement, challenge, 2)

    expect(canvas.width).toBe(CHALLENGE_SIZE.text.width * 2)
    expect(canvas.height).toBe(CHALLENGE_SIZE.text.height * 2)

    // The glyphs are drawn on the scratch canvas, then warped onto the visible
    // one strip by strip, so the visible context only sees drawImage calls.
    const painted = [...ctx.paints, ...scratch.flatMap((c) => c.paints)]
    const glyphPaints = painted.filter((p) => p.text.length === 1)
    expect(glyphPaints).toHaveLength(6)
    expect(glyphPaints.map((p) => p.text).join('')).toBe(challenge.code)

    // All glyphs must sit inside the artwork and use a readable size.
    const { width } = CHALLENGE_SIZE.text
    for (const p of glyphPaints) {
      expect(p.x).toBeGreaterThan(4)
      expect(p.x).toBeLessThan(width - 4)
      expect(p.scale).toBeCloseTo(2, 6) // rendered at 2x for devicePixelRatio
      expect(p.font).toMatch(/ (3[0-9]|4[0-4])px /)
    }
  })

  it('paints exactly `count` target glyphs for the counting challenge, spaced far apart', () => {
    installFakeDocument()
    const challenge = createCountChallenge(5)
    const { canvas, ctx } = makeCanvas()
    renderChallenge(canvas as unknown as HTMLCanvasElement, challenge, 1)

    const targets = ctx.paints.filter((p) => p.text === challenge.target)
    const distractors = ctx.paints.filter((p) => p.text !== challenge.target && p.text.length > 0)
    expect(targets).toHaveLength(challenge.count)
    expect(challenge.distractors.length).toBeGreaterThanOrEqual(1)
    expect(distractors.length).toBeGreaterThanOrEqual(challenge.distractors.length)

    const { width, height } = CHALLENGE_SIZE.count
    for (const p of ctx.paints) {
      expect(p.x).toBeGreaterThan(8)
      expect(p.x).toBeLessThan(width - 8)
      expect(p.y).toBeGreaterThan(8)
      expect(p.y).toBeLessThan(height - 8)
    }

    // Nothing may overlap so a human can always count the items exactly.
    for (let i = 0; i < ctx.paints.length; i++) {
      for (let j = i + 1; j < ctx.paints.length; j++) {
        const d = Math.hypot(ctx.paints[i].x - ctx.paints[j].x, ctx.paints[i].y - ctx.paints[j].y)
        expect(d).toBeGreaterThanOrEqual(30)
      }
    }
  })

  it('paints a 3x3 grid where exactly one glyph is tilted by the answer tilt', () => {
    installFakeDocument()
    const challenge = createOddOneOutChallenge(12)
    const { canvas, ctx } = makeCanvas()
    renderChallenge(canvas as unknown as HTMLCanvasElement, challenge, 1)

    const glyphPaints = ctx.paints.filter((p) => p.text === challenge.glyph)
    expect(glyphPaints).toHaveLength(9)

    const tilted = glyphPaints.filter((p) => Math.abs(p.rotation) > 10)
    expect(tilted).toHaveLength(1)
    expect(tilted[0].rotation).toBeCloseTo(challenge.tilt, 3)

    // The tilted tile must be the one whose position is the answer.
    const { width, height } = CHALLENGE_SIZE['odd-one-out']
    const col = Math.floor(tilted[0].x / (width / 3))
    const row = Math.floor(tilted[0].y / (height / 3))
    expect(row * 3 + col + 1).toBe(challenge.index)
  })
})
