import { Chess, type Move, type Square } from 'chess.js'
export type Prediction = { san: string; p: number }
export const levels = Array.from({ length: 18 }, (_, i) => 800 + i * 100)
// Maia3 presents the player to move on ranks 1–2. Reflect ranks, never files.
function squareIndex(s: Square, black: boolean) {
  const rank = Number(s[1]) - 1
  return (black ? 7 - rank : rank) * 8 + s.charCodeAt(0) - 97
}
export function encodeBoard(fen: string) {
  const game = new Chess(fen)
  const tokens = new Float32Array(64 * 12)
  for (const piece of game.board().flat()) {
    if (!piece) continue
    const offset = squareIndex(piece.square, game.turn() === 'b') * 12
    tokens[offset + 'pnbrqk'.indexOf(piece.type) + (piece.color === game.turn() ? 0 : 6)] = 1
  }
  return tokens
}
export function policyIndex(m: Move) {
  const a = squareIndex(m.from, m.color === 'b'),
    b = squareIndex(m.to, m.color === 'b')
  if (m.promotion) return 4096 + ((a % 8) * 8 + (b % 8)) * 4 + 'qrbn'.indexOf(m.promotion)
  return 64 * a + b
}
export function predictions(fen: string, logits: Float32Array): Prediction[] {
  if (logits.length !== 4352) throw Error('Unexpected policy shape')
  const moves = new Chess(fen)
    .moves({ verbose: true })
    .map((m) => ({ san: m.san, p: logits[policyIndex(m)] }))
  if (!moves.length) return []
  const top = Math.max(...moves.map((m) => m.p))
  let total = 0
  for (const m of moves) {
    m.p = Math.exp(m.p - top)
    total += m.p
  }
  if (!Number.isFinite(total) || !total) throw Error('Empty model policy')
  for (const m of moves) m.p /= total
  return moves.sort((a, b) => b.p - a.p)
}
export function sample(moves: Prediction[], random = Math.random()) {
  for (const m of moves) {
    random -= m.p
    if (random <= 0) return m.san
  }
  return moves.at(-1)?.san
}
export const percent = (p: number) => (p < 0.005 ? '<1%' : Math.round(p * 100) + '%')
