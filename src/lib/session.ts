import type { Challenge } from './challenges'

/**
 * Prototype-only "verification session".
 *
 * A real deployment would mint this token on a server after scoring the answer
 * and would bind it to the site key + remote IP. Here we only need something
 * that *looks* like a signed payload in the UI, and something that is
 * reproducible for the tests, so the shape lives in one small pure module.
 */

export const MAX_ATTEMPTS = 3
export const LOCK_SECONDS = 30

export interface VerifySession {
  startedAt: number
  challengeKind: Challenge['kind']
  attemptsUsed: number
}

export function remainingSeconds(lockUntil: number, now: number): number {
  return Math.max(0, Math.ceil((lockUntil - now) / 1000))
}

export function createSessionToken(session: VerifySession): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : Math.random().toString(36).slice(2).padEnd(24, '0').slice(0, 32)
  const head = random.slice(0, 16)
  const tail = random.slice(16, 32).padEnd(16, '0')
  return `AC.${session.startedAt.toString(36)}.${session.challengeKind.slice(0, 4)}-${session.attemptsUsed}.${head}${tail}`
}
