import type { ChatMessage } from './api'

// Small helpers shared by the host's and listeners' party screens

// A stable number for a string (same input → same number), used to pick colors and positions
export function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h
}

const NAME_COLORS = ['#e0644b', '#9ec5ff', '#bfe3c0', '#f3c77a', '#d9a7f5', '#ffffff']

// Each person keeps the same name color in chat
export const nameColor = (spotifyUserId: string) => NAME_COLORS[hash(spotifyUserId) % NAME_COLORS.length]

// Q&A questions still waiting for the host. A question counts as answered once its answer
// has arrived, even if our copy of the question is older.
export function openQuestions(messages: ChatMessage[]): ChatMessage[] {
  const answered = new Set(messages.filter((m) => m.kind === 'ANSWER').map((m) => m.replyToId))
  return messages.filter((m) => m.kind === 'QUESTION' && !m.answered && !answered.has(m.id))
}

// The three reaction buttons under the song: what's drawn on the button → the emoji sent
export const REACTION_BUTTONS = [
  { glyph: '♥', emoji: '❤️', label: 'Send a heart' },
  { glyph: '✦', emoji: '✨', label: 'Send sparkles' },
  { glyph: '☺', emoji: '😊', label: 'Send a smile' },
]

// A short two-note chime, so listeners can check their sound is on before the party starts
export function playTestChime() {
  const ctx = new AudioContext()
  const gain = ctx.createGain()
  gain.connect(ctx.destination)
  gain.gain.setValueAtTime(0.0001, ctx.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.03)
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9)
  ;[660, 880].forEach((freq, i) => {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = freq
    osc.connect(gain)
    osc.start(ctx.currentTime + i * 0.18)
    osc.stop(ctx.currentTime + 0.9)
  })
  setTimeout(() => ctx.close(), 1200)
}
