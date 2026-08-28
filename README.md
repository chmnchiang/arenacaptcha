# ArenaCaptcha

A small, self-contained prototype of a reCAPTCHA-style widget whose questions are
easy for people and unreliable for bots and LLMs. Everything — challenge
generation, rendering, scoring, rate limiting — runs in the browser. No server,
no site keys, no network calls.

## Run it

```bash
npm install
npm run dev        # dev server on http://localhost:5173
```

Other scripts: `npm run build` (type-check + production bundle), `npm run preview`
(serve the built bundle), `npm test` (Vitest), `npm run typecheck`.

## The flow

1. **Start demo** — the page shows a single button; clicking it mounts the widget.
2. **Checking your browser** — a ~0.9s beat, then the card expands with the classic
   `_I'm not a robot_` checkbox row (the box acts as the status indicator: spinner →
   check / alert).
3. **The question** — one random puzzle, drawn into a `<canvas>`, plus a text box.
4. **Submit** — `Verify` (or Enter) scores the answer, with a short "verifying" beat.
5. **The result** — a green verified panel with a fake session token, or a red
   failure panel. Wrong answers burn one of 3 attempts; the 3rd triggers a 30s
   cool-down that then hands out a fresh puzzle.

Extra controls in the widget: ↻ *new puzzle*, 🔊 *read the question aloud*
(Web Speech API), and on the page a **Prototype inspector** that can reveal the
expected answer so you can exercise both the pass and the fail path without guessing.

## Why these questions

Every puzzle is generated at runtime from a seeded PRNG and painted onto a canvas,
so **the answer exists only as pixels** — never in the DOM, an attribute, or a
response body. Scraping the page yields nothing; solving it means doing computer
vision on adversarial imagery.

| Puzzle | What a human does | What breaks the bot |
| --- | --- | --- |
| **Distorted text** — 6 glyphs from an unambiguous alphabet (no `0/O`, `1/I/l`) | reads it | overlapping baselines, smudges, strikethroughs, speckles and a strip-by-strip sine warp; lenient *input* rules but an exact *match* requirement |
| **Exact counting** — 3–7 target glyphs scattered among look-alike distractors, random scale + tilt | points and counts | instance counting with occlusion/near-duplicates is where detectors double-count, merge, or hallucinate |
| **Orientation odd-one-out** — a 3×3 grid of one letter, eight upright, one tilted 25–70° | glances at it | recognition normalises rotation away; the task asks about geometry, not identity |

Answer checking is deliberately forgiving about *how* a person types (`Six`, `6.`,
`3KQ2-MB`) and strict about *what* they type, so friction lands on machines rather
than people.

## Honest limits of a front-end-only prototype

- Scoring and the answer live in the page's memory, so a determined script can read
  them. The **Prototype inspector** demonstrates that gap on purpose.
- Challenge space is small for two of the three puzzles (1-in-9, 1-in-5); only the
  cool-down keeps repeated guessing unprofitable.
- Distorted text is the strongest type here; modern VLMs still occasionally fail it,
  but a purpose-trained OCR will get a decent share — which is why real systems score
  *behaviour* (pointer path, timing, focus, past interactions), not the image.
- The counting puzzle paints emoji, so it depends on a color-emoji font; the other two
  use ordinary text glyphs and always render.

To make this real: mint challenges server-side, keep the answer there, add behaviour
signals, sign a single-use token with an expiry, and bind it to IP + site key.

## Layout

```
src/
  App.tsx                     page: Start demo, status, inspector, notes
  components/
    CaptchaWidget.tsx         the state machine: verifying → challenge → checking → result
    ChallengeCanvas.tsx       paints one challenge into a <canvas>
    icons.tsx
  lib/
    challenges.ts             seeded generation + answer normalisation/scoring
    render.ts                 canvas drawing (warp, scatter, tilted grid)
    session.ts                attempt budget, cool-down, demo token
    audio.ts                  Web Speech fallback for the question
  styles/global.css
```

Tests (Vitest, `npm test`) cover the generator invariants, answer normalisation, and —
through a mock 2D context — that the painted artwork actually encodes the answer
(6 glyphs = the code, exactly `count` targets spaced far enough to count, one and only
one tilted tile at the position that is the answer). The widget and page flows are
covered in jsdom via Testing Library.
