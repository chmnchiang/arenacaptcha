import { makeRng, type Challenge, type CountChallenge, type OddOneOutChallenge, type Rng, type TextChallenge } from './challenges'

/**
 * All challenge artwork is drawn on a <canvas> at runtime from the seeded RNG.
 * That is the point: the answer never appears in the DOM, in a data attribute,
 * or in a network response — it only exists as pixels. A scrapers' "solve"
 * path therefore has to include real computer vision.
 */

export const CHALLENGE_SIZE: Record<Challenge['kind'], { width: number; height: number }> = {
  text: { width: 320, height: 118 },
  count: { width: 320, height: 200 },
  'odd-one-out': { width: 300, height: 216 },
}

const EMOJI_FONT = '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", "Twemoji Mozilla", sans-serif'
const SERIF = 'Georgia, "Times New Roman", serif'
const SANS = 'Verdana, Geneva, Tahoma, sans-serif'
const MONO = '"Courier New", Courier, monospace'
const IMPACT = 'Impact, Haettenschweiler, "Arial Black", sans-serif'
const TEXT_FONTS = [SERIF, SANS, MONO, IMPACT]

function grey(rng: Rng, min = 20, max = 110, alpha = 1): string {
  const c = Math.round(min + rng() * (max - min))
  return `rgba(${c},${c},${Math.round(c * 1.15)},${alpha})`
}

function speckles(ctx: CanvasRenderingContext2D, rng: Rng, w: number, h: number, n: number): void {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = grey(rng, 60, 230, 0.55)
    ctx.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2)
  }
}

function smudge(ctx: CanvasRenderingContext2D, rng: Rng, w: number, h: number, n: number): void {
  for (let i = 0; i < n; i++) {
    ctx.beginPath()
    ctx.ellipse(rng() * w, rng() * h, 6 + rng() * 26, 4 + rng() * 16, rng() * Math.PI, 0, Math.PI * 2)
    ctx.fillStyle = grey(rng, 200, 250, 0.5)
    ctx.fill()
  }
}

function strikeLines(ctx: CanvasRenderingContext2D, rng: Rng, w: number, h: number, n: number): void {
  for (let i = 0; i < n; i++) {
    ctx.beginPath()
    ctx.moveTo(-10, rng() * h)
    ctx.quadraticCurveTo(w * 0.5, rng() * h, w + 10, rng() * h)
    ctx.lineWidth = 1 + rng() * 2
    ctx.strokeStyle = grey(rng, 40, 150, 0.85)
    ctx.stroke()
  }
}

/* ------------------------------- text ------------------------------- */

function drawTextCode(ctx: CanvasRenderingContext2D, challenge: TextChallenge, w: number, h: number, rng: Rng): void {
  const chars = [...challenge.code]
  const marginX = 14
  const step = (w - marginX * 2) / chars.length
  chars.forEach((ch, i) => {
    ctx.save()
    ctx.translate(marginX + step * (i + 0.5) + (rng() - 0.5) * 6, h / 2 + (rng() - 0.5) * 16)
    ctx.rotate((rng() - 0.5) * 0.7)
    ctx.font = `700 ${Math.round(30 + rng() * 14)}px ${TEXT_FONTS[Math.floor(rng() * TEXT_FONTS.length)]}`
    ctx.fillStyle = grey(rng, 10, 70)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(ch, 0, 0)
    ctx.restore()
  })
}

/** Redraw `source` onto `ctx` in horizontal strips with a sine offset (warp). */
function warpStrips(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  scale: number,
  rng: Rng,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, source.width, source.height)
  const strip = Math.max(1, Math.round(2 * scale))
  const amp = 5.5 * scale
  const period = 21 * scale
  const phase = rng() * Math.PI * 2
  for (let y = 0; y < source.height; y += strip) {
    const dx = Math.sin(y / period + phase) * amp
    const dy = Math.cos(y / (period * 1.6) + phase) * amp * 0.35
    ctx.drawImage(source, 0, y, source.width, strip, dx, y + dy, source.width, strip)
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
}

/* ------------------------------- count ------------------------------- */

interface Placed {
  glyph: string
  x: number
  y: number
  size: number
  rotate: number
}

/** Rejection sampling: keep glyphs readable but deliberately untidy. */
function placeGlyphs(rng: Rng, w: number, h: number, glyphs: string[], minGap: number): Placed[] {
  const pad = 22
  const out: Placed[] = []
  for (const glyph of glyphs) {
    let placed = false
    for (let attempt = 0; attempt < 250 && !placed; attempt++) {
      const candidate: Placed = {
        glyph,
        x: pad + rng() * (w - pad * 2),
        y: pad + rng() * (h - pad * 2),
        size: Math.round(26 + rng() * 12),
        rotate: (rng() - 0.5) * 0.7,
      }
      if (out.every((p) => Math.hypot(p.x - candidate.x, p.y - candidate.y) > minGap)) {
        out.push(candidate)
        placed = true
      }
    }
    if (!placed) {
      out.push({ glyph, x: pad + rng() * (w - pad * 2), y: pad + rng() * (h - pad * 2), size: 30, rotate: 0 })
    }
  }
  return out
}

function drawPlaced(ctx: CanvasRenderingContext2D, items: Placed[]): void {
  for (const item of items) {
    ctx.save()
    ctx.translate(item.x, item.y)
    ctx.rotate(item.rotate)
    ctx.font = `${item.size}px ${EMOJI_FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(item.glyph, 0, 0)
    ctx.restore()
  }
}

/* --------------------------- odd one out --------------------------- */

function drawTiltedGrid(
  ctx: CanvasRenderingContext2D,
  challenge: OddOneOutChallenge,
  w: number,
  h: number,
  rng: Rng,
): void {
  const cols = 3
  const rows = 3
  const cellW = w / cols
  const cellH = h / rows

  ctx.strokeStyle = 'rgba(120,130,150,0.25)'
  ctx.lineWidth = 1
  for (let c = 1; c < cols; c++) {
    ctx.beginPath()
    ctx.moveTo(c * cellW, 0)
    ctx.lineTo(c * cellW, h)
    ctx.stroke()
  }
  for (let r = 1; r < rows; r++) {
    ctx.beginPath()
    ctx.moveTo(0, r * cellH)
    ctx.lineTo(w, r * cellH)
    ctx.stroke()
  }

  for (let i = 0; i < cols * rows; i++) {
    const col = i % cols
    const row = Math.floor(i / cols)
    const isOdd = i + 1 === challenge.index
    ctx.save()
    ctx.translate(col * cellW + cellW / 2, row * cellH + cellH / 2)
    ctx.rotate(((isOdd ? challenge.tilt : (rng() - 0.5) * 7) * Math.PI) / 180)
    ctx.font = `700 ${Math.round(46 + rng() * 6)}px ${TEXT_FONTS[Math.floor(rng() * TEXT_FONTS.length)]}`
    ctx.fillStyle = grey(rng, 15, 60)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(challenge.glyph, 0, 0)
    ctx.restore()
  }
}

/* ------------------------------- entry ------------------------------- */

export function renderChallenge(canvas: HTMLCanvasElement, challenge: Challenge, dpr = 1): void {
  const { width, height } = CHALLENGE_SIZE[challenge.kind]
  const scale = Math.max(1, Math.min(dpr || 1, 3))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const rng = makeRng(challenge.seed)
  ctx.setTransform(scale, 0, 0, scale, 0, 0)

  if (challenge.kind === 'text') {
    // Draw on a scratch canvas first, then warp it strip-by-strip so the
    // characters are not on a straight baseline.
    const scratch = document.createElement('canvas')
    scratch.width = canvas.width
    scratch.height = canvas.height
    const sctx = scratch.getContext('2d')
    if (!sctx) return
    sctx.setTransform(scale, 0, 0, scale, 0, 0)
    sctx.fillStyle = '#f2f3f6'
    sctx.fillRect(0, 0, width, height)
    smudge(sctx, rng, width, height, 10)
    drawTextCode(sctx, challenge, width, height, rng)
    strikeLines(sctx, rng, width, height, 4)
    speckles(sctx, rng, width, height, 260)
    ctx.drawImage(scratch, 0, 0, width, height)
    warpStrips(ctx, scratch, scale, rng)
    return
  }

  ctx.fillStyle = challenge.kind === 'count' ? '#ffffff' : '#fbfbfd'
  ctx.fillRect(0, 0, width, height)

  if (challenge.kind === 'count') {
    const c: CountChallenge = challenge
    const glyphs: string[] = Array.from({ length: c.count }, () => c.target)
    for (const distractor of c.distractors) {
      for (let n = 0, extra = 1 + Math.floor(rng() * 2); n < extra; n++) glyphs.push(distractor)
    }
    // Interleave so the target glyphs are not all drawn first (and thus spaced
    // more evenly than the distractors).
    const shuffled = glyphs.map((g) => ({ g, k: rng() })).sort((a, b) => a.k - b.k)
    const items = placeGlyphs(rng, width, height, shuffled.map((x) => x.g), 34)
    drawPlaced(ctx, items)
    strikeLines(ctx, rng, width, height, 2)
    speckles(ctx, rng, width, height, 90)
    ctx.strokeStyle = 'rgba(120,130,150,0.35)'
    ctx.lineWidth = 1
    ctx.strokeRect(0.5, 0.5, width - 1, height - 1)
    return
  }

  if (challenge.kind === 'odd-one-out') {
    drawTiltedGrid(ctx, challenge, width, height, rng)
    speckles(ctx, rng, width, height, 120)
    ctx.strokeStyle = 'rgba(120,130,150,0.35)'
    ctx.lineWidth = 1
    ctx.strokeRect(0.5, 0.5, width - 1, height - 1)
    return
  }
}
