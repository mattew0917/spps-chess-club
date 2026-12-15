import { Chess, DEFAULT_POSITION } from 'chess.js'

export const notationLimit = 64000
export function moveNumber(start: string, ply: number) {
  const fields = start.split(' ')
  const offset = ply + (fields[1] === 'b' ? 1 : 0)
  return { number: Number(fields[5]) + Math.floor(offset / 2), black: !!(offset % 2) }
}
export function fenHeader(start: string) {
  return start === DEFAULT_POSITION ? '' : '[SetUp "1"]\n[FEN "' + start + '"]\n'
}

export function resultCode(winner: number, white: number) {
  return winner === 0 ? '1/2-1/2' : winner === white ? '1-0' : '0-1'
}

// Only export the legal main line and a canonical starting FEN. Raw PGN may
// contain names, school information, links, clock tags or private comments.
export function parseRecord(text: string) {
  if (!text.trim() || text.length > notationLimit)
    throw Error('Use a single PGN of up to 64,000 characters.')
  const chess = new Chess()
  try {
    chess.loadPgn(text.trim().replace(/^\uFEFF/, ''))
  } catch {
    throw Error('Check that the file contains one standard game with legal moves.')
  }
  const headers = chess.getHeaders()
  const moves = chess.history()
  if (!moves.length || moves.length > 800 || moves.includes('--'))
    throw Error('Use one game with 1 to 800 legal moves.')
  const start = headers.FEN ? new Chess(headers.FEN).fen() : DEFAULT_POSITION
  const body = moves
    .map((san, ply) => {
      const { number, black } = moveNumber(start, ply)
      return (black ? (ply === 0 ? number + '... ' : '') : number + '. ') + san
    })
    .join(' ')
  const result = chess.isCheckmate()
    ? chess.turn() === 'b'
      ? '1-0'
      : '0-1'
    : chess.isStalemate() || chess.isInsufficientMaterial()
      ? '1/2-1/2'
      : headers.Result
  return { body, start, result, count: moves.length, white: headers.White, black: headers.Black }
}

export function gameNotation(
  record: Pick<ReturnType<typeof parseRecord>, 'body' | 'start'>,
  result: string,
  white = 'White',
  black = 'Black',
) {
  const safe = (s: string) => s.replace(/[\u0000-\u001f"\\[\]]/g, ' ').trim()
  return (
    '[White "' +
    safe(white) +
    '"]\n[Black "' +
    safe(black) +
    '"]\n[Result "' +
    result +
    '"]\n' +
    fenHeader(record.start) +
    '\n' +
    record.body +
    ' ' +
    result
  )
}
