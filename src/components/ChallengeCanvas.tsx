import { useEffect, useRef } from 'react'
import { CHALLENGE_SIZE, renderChallenge } from '../lib/render'
import type { Challenge } from '../lib/challenges'

interface Props {
  challenge: Challenge
  /** Blur the artwork (used while the answer is being checked / on lockout). */
  hidden?: boolean
}

/**
 * Paints the challenge into a canvas. Nothing about the answer is in the DOM —
 * `aria-label` describes the interaction, never the content.
 */
export function ChallengeCanvas({ challenge, hidden = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = CHALLENGE_SIZE[challenge.kind]

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    renderChallenge(canvas, challenge, window.devicePixelRatio ?? 1)
  }, [challenge])

  return (
    <div className={`artwork ${hidden ? 'artwork--hidden' : ''}`}>
      <canvas
        ref={ref}
        className="artwork__canvas"
        style={{ width: `${width}px`, maxWidth: '100%', aspectRatio: `${width} / ${height}` }}
        role="img"
        aria-label="Puzzle image. The answer is shown only in this image — use the audio button if you cannot see it."
      />
      {hidden ? <span className="artwork__veil">locked</span> : null}
    </div>
  )
}
