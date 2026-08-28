import { useCallback, useState } from 'react'
import { CaptchaWidget, type Phase } from './components/CaptchaWidget'
import { ShieldLogo } from './components/icons'
import type { Challenge } from './lib/challenges'
import { MAX_ATTEMPTS } from './lib/session'

const PHASE_LABEL: Record<Phase, string> = {
  verifying: 'checking browser',
  challenge: 'awaiting human answer',
  checking: 'scoring answer',
  success: 'verified · human',
  locked: `locked · ${MAX_ATTEMPTS} wrong answers`,
}

export default function App() {
  const [open, setOpen] = useState(false)
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [phase, setPhase] = useState<Phase>('verifying')
  const [reveal, setReveal] = useState(false)

  const close = useCallback(() => {
    setOpen(false)
    setChallenge(null)
  }, [])

  return (
    <div className="page">
      <header className="masthead">
        <div className="masthead__brand">
          <ShieldLogo className="masthead__mark" />
          <span>
            Arena<b>Captcha</b>
          </span>
        </div>
        <span className="tag">prototype · front-end only</span>
      </header>

      <main className="layout">
        <section className="intro">
          <h1>
            Prove you are a person,
            <br />
            not a model.
          </h1>
          <p>
            ArenaCaptcha asks one question that a child answers instantly and a vision-language model answers
            unreliably: warped glyphs on a canvas, exact counting among look-alikes, and letter orientation. The
            answer is never in the DOM — only in the pixels.
          </p>
          <div className="intro__actions">
            {open ? (
              <button type="button" className="btn btn--ghost" onClick={close}>
                Reset demo
              </button>
            ) : (
              <button type="button" className="btn btn--start" onClick={() => setOpen(true)}>
                Start demo
              </button>
            )}
            {open ? (
              <span className={`status status--${phase}`}>
                <span className="status__dot" />
                {PHASE_LABEL[phase]}
              </span>
            ) : (
              <span className="status">widget not mounted</span>
            )}
          </div>
        </section>

        <section className={`slot ${open ? 'slot--live' : ''}`}>
          {open ? (
            <CaptchaWidget onChallengeChange={setChallenge} onPhaseChange={setPhase} onClose={close} />
          ) : (
            <div className="slot__empty">
              <span className="slot__empty-box" />
              <p>The verification card mounts here.</p>
            </div>
          )}
        </section>

        {open && challenge ? (
          <section className="inspector">
            <div className="inspector__head">
              <strong>Prototype inspector</strong>
              <label className="switch">
                <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
                <span>Reveal expected answer</span>
              </label>
            </div>
            <p>
              In a real deployment scoring happens server-side and the browser only receives a verdict plus a token.
              Here the answer sits in React state, which is exactly why this is a UI prototype and not a security
              control. Turn the switch on to test the failure path (wrong answer ×{MAX_ATTEMPTS} → cool-down) without
              guessing.
            </p>
            <dl className="inspector__grid">
              <div>
                <dt>kind</dt>
                <dd>{challenge.kind}</dd>
              </div>
              <div>
                <dt>seed</dt>
                <dd>{challenge.seed}</dd>
              </div>
              <div>
                <dt>expected</dt>
                <dd className={reveal ? 'inspector__answer' : 'inspector__answer inspector__answer--hidden'}>
                  {reveal ? challenge.answer : '••••••'}
                </dd>
              </div>
            </dl>
          </section>
        ) : null}

        <section className="notes">
          <article className="note">
            <span className="note__num">01</span>
            <h3>Distorted text, drawn at runtime</h3>
            <p>
              A random 6-character code is painted onto a canvas with overlapping baselines, smudges, strikethroughs
              and a sine-wave warp applied strip by strip. Nothing is fetchable: a bot must do OCR on purpose-degraded
              glyphs, and the ambiguous look-alikes (0/O, 1/I) are excluded so people are not punished.
            </p>
          </article>
          <article className="note">
            <span className="note__num">02</span>
            <h3>Exact counting among look-alikes</h3>
            <p>
              Target glyphs and near-duplicate distractors are scattered at seeded random positions with random scale
              and tilt. Humans simply point and count; detection pipelines must resolve every instance without
              double-counting clipped or overlapping shapes — where they still miss and hallucinate.
            </p>
          </article>
          <article className="note">
            <span className="note__num">03</span>
            <h3>Orientation, not recognition</h3>
            <p>
              Eight upright letters and one tilted 25–70°. Reading the letter is easy; deciding which instance is not
              upright asks a different question, and recognition models answer it by normalising rotation away. The
              answer space is only 1–9, so it is paired with attempt throttling.
            </p>
          </article>
        </section>
      </main>

      <footer className="foot">
        <p>
          ArenaCaptcha · a deliberately small experiment. All verification logic runs in this browser tab; no
          network calls, no telemetry, no site keys.
        </p>
      </footer>
    </div>
  )
}
