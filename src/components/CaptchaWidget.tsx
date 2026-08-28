import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { checkAnswer, createChallenge, type Challenge } from '../lib/challenges'
import { LOCK_SECONDS, MAX_ATTEMPTS, createSessionToken, remainingSeconds } from '../lib/session'
import { speakChallenge, speechSupported, stopSpeech } from '../lib/audio'
import { ChallengeCanvas } from './ChallengeCanvas'
import { AlertIcon, CheckIcon, RefreshIcon, ShieldLogo, SpeakerIcon, Spinner } from './icons'

export type Phase = 'verifying' | 'challenge' | 'checking' | 'success' | 'locked'

interface Props {
  /** Lets the demo page show which puzzle is live (and its answer, for debugging). */
  onChallengeChange?: (challenge: Challenge | null) => void
  onPhaseChange?: (phase: Phase) => void
  onClose?: () => void
}

const PHASE_CAPTION: Record<Phase, string> = {
  verifying: 'Checking your browser…',
  challenge: 'Answer the puzzle to continue',
  checking: 'Verifying your answer…',
  success: 'Verification passed',
  locked: 'Too many failed attempts',
}

export function CaptchaWidget({ onChallengeChange, onPhaseChange, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>('verifying')
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [answer, setAnswer] = useState('')
  const [attemptsLeft, setAttemptsLeft] = useState(MAX_ATTEMPTS)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lockUntil, setLockUntil] = useState(0)
  const [lockLeft, setLockLeft] = useState(LOCK_SECONDS)
  const [shakeToken, setShakeToken] = useState(0)
  const [receipt, setReceipt] = useState<{ token: string; kind: Challenge['kind']; millis: number } | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const startedAt = useRef(Date.now())
  const timers = useRef<number[]>([])
  const callbacks = useRef({ onChallengeChange, onPhaseChange })

  useEffect(() => {
    callbacks.current = { onChallengeChange, onPhaseChange }
  })

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms)
    timers.current.push(id)
  }, [])

  useEffect(() => {
    return () => {
      timers.current.forEach((id) => window.clearTimeout(id))
      timers.current = []
      stopSpeech()
    }
  }, [])

  const goTo = useCallback(
    (next: Phase) => {
      setPhase(next)
      callbacks.current.onPhaseChange?.(next)
    },
    [],
  )

  const issueChallenge = useCallback(
    (why: string | null = null) => {
      const next = createChallenge()
      setChallenge(next)
      setAnswer('')
      setNotice(why)
      setError(null)
      callbacks.current.onChallengeChange?.(next)
      goTo('challenge')
      window.setTimeout(() => inputRef.current?.focus(), 40)
    },
    [goTo],
  )

  // Boot: a short "verifying your browser" beat, like a real widget, then the puzzle.
  useEffect(() => {
    startedAt.current = Date.now()
    later(() => issueChallenge(), 900)
    return () => stopSpeech()
  }, [issueChallenge, later])

  // Lockout countdown. When it expires the widget recovers on its own, exactly
  // the way a throttled reCAPTCHA hands you a fresh puzzle.
  useEffect(() => {
    if (phase !== 'locked') return
    let id = 0
    const tick = () => {
      const left = remainingSeconds(lockUntil, Date.now())
      setLockLeft(left)
      if (left > 0) return
      window.clearInterval(id)
      setAttemptsLeft(MAX_ATTEMPTS)
      issueChallenge('Cool-down finished — here is a new puzzle.')
    }
    id = window.setInterval(tick, 250)
    tick()
    return () => window.clearInterval(id)
  }, [phase, lockUntil, issueChallenge])

  const canUseSpeech = useMemo(() => speechSupported(), [])
  const attemptsUsed = MAX_ATTEMPTS - attemptsLeft

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!challenge || phase !== 'challenge') return
    if (!answer.trim()) {
      setError('Type your answer first.')
      setShakeToken((n) => n + 1)
      return
    }
    goTo('checking')
    const submitted = answer
    later(() => {
      const result = checkAnswer(challenge, submitted)
      if (result.correct) {
        setReceipt({
          token: createSessionToken({
            startedAt: startedAt.current,
            challengeKind: challenge.kind,
            attemptsUsed,
          }),
          kind: challenge.kind,
          millis: Date.now() - startedAt.current,
        })
        setNotice(null)
        setError(null)
        stopSpeech()
        goTo('success')
        return
      }
      const left = attemptsLeft - 1
      setAttemptsLeft(left)
      setShakeToken((n) => n + 1)
      if (left > 0) {
        // Hand control back to the user: the input and submit button have to be
        // live again for the next attempt.
        goTo('challenge')
        setError(`That is not the answer. ${left} attempt${left === 1 ? '' : 's'} left.`)
        return
      }
      goTo('locked')
      setLockUntil(Date.now() + LOCK_SECONDS * 1000)
      setLockLeft(LOCK_SECONDS)
    }, 700)
  }

  const reset = () => {
    setReceipt(null)
    setAnswer('')
    setNotice(null)
    setError(null)
    setAttemptsLeft(MAX_ATTEMPTS)
    setChallenge(null)
    callbacks.current.onChallengeChange?.(null)
    goTo('verifying')
    later(() => issueChallenge(), 900)
  }

  return (
    <div className={`cap cap--${phase}`} data-phase={phase}>
      <div className="cap__bar">
        <div className={`cap__box cap__box--${phase}`} aria-hidden="true">
          {phase === 'verifying' || phase === 'checking' ? <Spinner className="cap__spin" /> : null}
          {phase === 'success' ? <CheckIcon className="cap__check" /> : null}
          {phase === 'locked' ? <AlertIcon className="cap__alert" /> : null}
        </div>
        <div className="cap__bar-text">
          <span className="cap__label">I&rsquo;m not a robot</span>
          <span className="cap__caption">{notice ?? PHASE_CAPTION[phase]}</span>
        </div>
        <div className="cap__logo">
          <ShieldLogo className="cap__logo-mark" />
          <span>
            Arena<b>Captcha</b>
          </span>
          <small>privacy · terms</small>
        </div>
      </div>

      {(phase === 'challenge' || phase === 'checking' || phase === 'verifying') && (
        <div className="cap__panel" data-error={error && phase !== 'checking' ? 'on' : 'off'}>
          {challenge ? (
            <form className="puzzle" onSubmit={submit}>
              <p className="puzzle__prompt" id={`prompt-${challenge.id}`}>
                {challenge.prompt}
              </p>
              <ChallengeCanvas challenge={challenge} hidden={phase === 'checking'} />
              <div className="puzzle__row">
                <input
                  ref={inputRef}
                  className="puzzle__input"
                  value={answer}
                  onChange={(e) => {
                    setAnswer(e.target.value)
                    if (error) setError(null)
                  }}
                  placeholder={challenge.placeholder}
                  aria-labelledby={`prompt-${challenge.id}`}
                  aria-describedby={`hint-${challenge.id}`}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={phase !== 'challenge'}
                />
                <div className="puzzle__tools">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => issueChallenge('New puzzle issued.')}
                    disabled={phase !== 'challenge'}
                    title="Get a new puzzle"
                    aria-label="Get a new puzzle"
                  >
                    <RefreshIcon />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => (challenge ? speakChallenge(challenge) : undefined)}
                    disabled={!canUseSpeech || phase !== 'challenge'}
                    title={canUseSpeech ? 'Read the question aloud' : 'Speech synthesis is not available in this browser'}
                    aria-label="Read the question aloud"
                  >
                    <SpeakerIcon />
                  </button>
                </div>
              </div>
              {error ? (
                <p className="puzzle__error" role="alert" key={shakeToken}>
                  <AlertIcon className="puzzle__error-icon" />
                  {error}
                </p>
              ) : null}
              <div className="puzzle__foot">
                <p className="puzzle__hint" id={`hint-${challenge.id}`}>
                  {challenge.hint}
                </p>
                <button type="submit" className="btn btn--verify" disabled={phase !== 'challenge'}>
                  {phase === 'checking' ? 'Verifying…' : 'Verify'}
                </button>
              </div>
              <div className="attempts" aria-live="polite">
                {Array.from({ length: MAX_ATTEMPTS }, (_, i) => (
                  <span key={i} className={`attempts__dot ${i < attemptsUsed ? 'attempts__dot--used' : ''}`} />
                ))}
                <span className="attempts__text">
                  {attemptsLeft} of {MAX_ATTEMPTS} attempts left
                </span>
              </div>
            </form>
          ) : (
            <div className="panel-boot">
              <Spinner className="cap__spin cap__spin--lg" />
              <span>Preparing a puzzle that is easy for people and hard for machines…</span>
            </div>
          )}
        </div>
      )}

      {phase === 'success' && receipt ? (
        <div className="cap__panel cap__panel--ok">
          <p className="ok__title">
            <CheckIcon className="ok__icon" /> You look human. Verified in {(receipt.millis / 1000).toFixed(1)}s.
          </p>
          <dl className="ok__meta">
            <div>
              <dt>Method</dt>
              <dd>{receipt.kind === 'text' ? 'distorted text' : receipt.kind === 'count' ? 'visual counting' : 'orientation puzzle'}</dd>
            </div>
            <div>
              <dt>Attempts used</dt>
              <dd>{attemptsUsed === 0 ? 'none' : attemptsUsed}</dd>
            </div>
          </dl>
          <p className="ok__token-label">Demo verification token (client-side only)</p>
          <code className="ok__token">{receipt.token}</code>
          <div className="ok__actions">
            <button type="button" className="btn btn--primary" onClick={reset}>
              Run again
            </button>
            {onClose ? (
              <button type="button" className="btn btn--ghost" onClick={onClose}>
                Close widget
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {phase === 'locked' ? (
        <div className="cap__panel cap__panel--bad">
          <p className="bad__title">
            <AlertIcon className="bad__icon" /> {MAX_ATTEMPTS} wrong answers. New puzzle in {lockLeft}s.
          </p>
          <p className="bad__body">
            Attempt throttling is the one defence a purely client-side captcha really has: it makes brute-forcing a
            1-in-9 or 1-in-5 answer worthless. A production build would also score behaviour and issue challenges
            from a server, so the answer never reaches the browser at all.
          </p>
          <div className="ok__actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Close widget
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
