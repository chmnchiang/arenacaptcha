import { vi } from 'vitest'

/**
 * jsdom ships no canvas backend. `renderChallenge` already bails out when
 * `getContext('2d')` returns null (a browser without 2D support behaves the
 * same way), so stubbing the method keeps the flow tests focused on the UI
 * instead of on jsdom's "not implemented" noise.
 */
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = vi
    .fn()
    .mockReturnValue(null) as unknown as typeof HTMLCanvasElement.prototype.getContext
}

// Required by React's act() used internally by @testing-library/react.
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
