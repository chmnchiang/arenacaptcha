import type { Challenge } from './challenges'

/**
 * Audio fallback. It deliberately does not hand the answer to the user for the
 * visual puzzles (that would defeat them): it reads the *question*, and for the
 * distorted-text type it spells the characters, because text has no visual
 * structure to leak.
 */

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

function speak(text: string): void {
  if (!speechSupported()) return
  const synth = window.speechSynthesis
  synth.cancel()
  for (const line of text.split('\n')) {
    const utterance = new SpeechSynthesisUtterance(line)
    utterance.rate = 0.85
    utterance.pitch = 1
    synth.speak(utterance)
  }
}

export function speakChallenge(challenge: Challenge): void {
  switch (challenge.kind) {
    case 'text':
      speak(`Type the characters you hear.\n${[...challenge.code].join('. ')}.`)
      return
    case 'count':
      speak(
        `In the image there are several small pictures. ` +
          `Type how many of them are the same as the one shown in the question: ${challenge.prompt}`,
      )
      return
    case 'odd-one-out':
      speak(
        `In a three by three grid of the letter ${challenge.glyph}, one letter is tilted instead of upright. ` +
          `Type the position of the tilted letter, counting left to right, top to bottom, starting at one.`,
      )
      return
  }
}

export function stopSpeech(): void {
  if (speechSupported()) window.speechSynthesis.cancel()
}
