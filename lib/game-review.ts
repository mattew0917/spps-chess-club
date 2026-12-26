import { Chess, DEFAULT_POSITION, type Move } from 'chess.js'
import { assess, explain, ideaFor, type Report } from './review.ts'
import { bookFor } from './book.ts'
import type { Game, TournamentGame } from './club.ts'

export type Source = 'chesscom' | 'club'
export type Choice = Game | TournamentGame
export type ReviewPage = { games: Choice[]; more: boolean; coaching: boolean; limit: number }
export type Lesson = { summary: string; strength: string; practice: string }
export const drills = {
  clock: [
    'Clock management',
    'Play two games with increment. Check your clock at moves 10 and 20 and save time for the endgame.',
  ],
  king: [
    'King safety',
    'Before moving a pawn near your king, list every check your opponent would have. Find a safe escape square or a defender for each.',
  ],
  material: [
    'Loose pieces',
    'Before each move, look for pieces that will lose a defender. Calculate the opponent’s best capture and your recapture.',
  ],
  forcing: [
    'Forcing moves',
    'Pause at the critical position. Start with checks, captures and threats for both sides, then calculate two replies before moving.',
  ],
  opening: [
    'Opening plans',
    'Replay the first ten moves. For each move, identify the center square it controls, the piece it develops or the danger it prevents.',
  ],
  finish: [
    'Converting an advantage',
    'Replay the position with the advantage. Compare a simplifying exchange with keeping tension and check the resulting pawn ending.',
  ],
  endgame: [
    'Endgame technique',
    'Set up the ending again. Mark the passed pawns and count how many king moves it takes to stop each one.',
  ],
  plan: [
    'Choosing a plan',
    'Pause before the highlighted move. Name your least active piece and compare two ways to improve it against the strongest reply.',
  ],
} as const
export type Theme = keyof typeof drills
export type Ending =
  | 'checkmate'
  | 'time'
  | 'resignation'
  | 'abandonment'
  | 'stalemate'
  | 'repetition'
  | 'agreement'
  | 'material'
  | 'fifty'
  | 'unknown'

export function readGame(pgn: string) {
  const board = new Chess()
  board.loadPgn(pgn.trim())
  const moves = board.history({ verbose: true })
  if (!moves.length || moves.some((m) => m.san === '--'))
    throw Error('The PGN has no playable main line.')
  const header = board.getHeaders()
  const reason = header.Termination || ''
  const ending: Ending = board.isCheckmate()
    ? 'checkmate'
    : board.isStalemate()
      ? 'stalemate'
      : /on time|timeout|time forfeit/i.test(reason)
        ? 'time'
        : /resign/i.test(reason)
          ? 'resignation'
          : /abandon/i.test(reason)
            ? 'abandonment'
            : /repetition/i.test(reason) || board.isThreefoldRepetition()
              ? 'repetition'
              : /agreement/i.test(reason)
                ? 'agreement'
                : board.isInsufficientMaterial() || /insufficient/i.test(reason)
                  ? 'material'
                  : board.isDrawByFiftyMoves()
                    ? 'fifty'
                    : 'unknown'
  let opening: string | undefined,
    book = 0
  if (moves[0].before === DEFAULT_POSITION) {
    const sans: string[] = []
    for (const m of moves.slice(0, 40)) {
      sans.push(m.san)
      const entry = bookFor(sans)
      if (entry) {
        opening = entry.name
        book = sans.length
      }
    }
  }
  return { moves, ending, opening, book, board }
}

function endingText(result: Game['result'], ending: Ending, last: Report, sign: number) {
  const won = result === 'Win',
    draw = result === 'Draw'
  const by = {
    checkmate: won ? 'You delivered checkmate.' : 'Your opponent delivered checkmate.',
    time: draw
      ? 'The clock ran out, but the game was drawn.'
      : won
        ? 'Your opponent ran out of time.'
        : 'You ran out of time.',
    resignation: won ? 'Your opponent resigned.' : 'You resigned.',
    abandonment: won ? 'Your opponent abandoned the game.' : 'The record shows a loss by abandonment.',
    stalemate: 'The game ended in stalemate.',
    repetition: 'The position repeated and the game ended in a draw.',
    agreement: 'Both players agreed to a draw.',
    material: 'There was insufficient material for checkmate.',
    fifty: 'The fifty-move rule applied.',
    unknown: draw ? 'The game was recorded as a draw.' : 'The record does not say how the game ended.',
  }[ending]
  if (ending === 'checkmate' || last.depth === 0) return by
  const v = last.value * sign
  const state =
    v > 9000
      ? 'you had a forced mate'
      : v < -9000
        ? 'your opponent had a forced mate'
        : v > 100
          ? 'you had the better position'
          : v < -100
            ? 'your opponent had the better position'
            : 'the position was close'
  return by + ' At the last recorded move, ' + state + ' according to Stockfish.'
}
const names = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }
function tacticFor(m: Move, after: Chess) {
  const targets = after
    .board()
    .flat()
    .filter(
      (p) =>
        p &&
        p.color !== m.color &&
        ('kqr'.includes(p.type) || ('bn'.includes(p.type) && m.piece === 'p')) &&
        after.attackers(p.square, m.color).includes(m.to),
    )
  if (after.isCheckmate()) {
    const king = after
      .board()
      .flat()
      .find((p) => p?.type === 'k' && p.color !== m.color)
    const guard = after.attackers(m.to, m.color)[0]
    const touch =
      king &&
      Math.abs(king.square.charCodeAt(0) - m.to.charCodeAt(0)) <= 1 &&
      Math.abs(+king.square[1] - +m.to[1]) <= 1
    if (touch && guard && targets.some((p) => p?.square === king.square))
      return (
        'The ' +
        names[after.get(guard)!.type] +
        ' on ' +
        guard +
        ' guards ' +
        m.to +
        ', so the king cannot take the ' +
        names[m.piece] +
        '.'
      )
    return ''
  }
  if (targets.length >= 2) {
    const [a, b] = targets
    return (
      'The ' +
      names[m.piece] +
      ' on ' +
      m.to +
      ' forks the ' +
      names[a!.type] +
      ' on ' +
      a!.square +
      ' and the ' +
      names[b!.type] +
      ' on ' +
      b!.square +
      '.'
    )
  }
  return ''
}
function point(m: Move) {
  return m.before.split(' ')[5] + (m.color === 'w' ? '. ' : '... ') + m.san
}
const chances = (value: number) => 1 / (1 + Math.exp(-value / 275))
function positionTheme(m: Move, before: Report, after: Report, side: number): Theme {
  const reply = after.variation[0] || ''
  if ((after.mate !== undefined && after.value * side < 0) || m.san.endsWith('#')) return 'king'
  if (before.value * side > 180 && after.value * side < 100) return 'finish'
  if (reply.includes('x')) return 'material'
  if (/[+#]/.test(reply) || /[+#x]/.test(before.variation[0] || '')) return 'forcing'
  if (Number(m.before.split(' ')[5]) <= 10) return 'opening'
  if ((m.before.split(' ')[0].match(/[nbrq]/gi) || []).length <= 4) return 'endgame'
  return 'plan'
}

export function reviewGame(game: Game, parsed: ReturnType<typeof readGame>, reports: Report[]) {
  const { moves, ending, opening, book } = parsed
  const us = game.color === 'white' ? 'w' : 'b'
  const sign = us === 'w' ? 1 : -1
  const rows = moves.map((m, i) => {
    const before = reports[i],
      after = reports[i + 1]
    const s = m.color === 'w' ? 1 : -1
    const grade = assess(before, after, m.san)
    const loss =
      grade === 'best' || grade === 'forced'
        ? 0
        : Math.max(0, chances(before.value * s) - chances(after.value * s))
    return { m, i, grade, loss, before, after, ours: m.color === us }
  })
  type Row = (typeof rows)[number]
  const rank = (set: Row[], weight: (r: Row) => number) =>
    set.slice().sort((a, b) => weight(b) - weight(a))[0] as Row | undefined
  const own = rows.filter((r) => r.ours)
  const worst = rank(own, (r) => r.loss)
  const last = reports[reports.length - 1]
  // Prefer a lasting swing. A blunder that was immediately returned should
  // not be presented as the reason a player lost later in the game.
  const direction = game.result === 'Win' ? sign : game.result === 'Loss' ? -sign : 0
  let swing: Row | undefined
  for (const row of rows) {
    if (row.loss < 0.05 || (direction && (row.m.color === 'w' ? 1 : -1) === direction)) continue
    if (direction && (row.after.value * direction < 60 || last.value * direction < 60)) continue
    if (
      direction &&
      (!swing ||
        row.before.value * direction < 80 ||
        (row.after.value * direction >= 9000 &&
          swing.after.value * direction < 9000 &&
          row.before.value * direction < 300))
    )
      swing = row
    if (!direction && (!swing || row.loss > swing.loss)) swing = row
  }
  const turn = swing || rank(rows, (r) => r.loss) || rows[rows.length - 1]
  function highlight(ours: boolean) {
    const options = rows.filter((r) => r.ours === ours)
    const pick = rank(options, ({ m, i, grade, loss, before, after }) => {
      const side = m.color === 'w' ? 1 : -1
      return (
        (m.san.endsWith('#') ? 200 : 0) +
        (grade === 'best' ? 15 : grade === 'excellent' ? 8 : 0) +
        (m.promotion ? 15 : 0) +
        (m.san.endsWith('+') ? 6 : 0) +
        (m.captured ? 5 : 0) +
        (i > 0 && rows[i - 1].loss > 0.1 && after.value * side > 60 ? 12 : 0) +
        (before.value * side < 9000 && after.value * side >= 9000 ? 10 : 0) -
        (i < book ? 8 : 0) -
        (before.forced ? 18 : 0) -
        loss * 180
      )
    })
    if (!pick) return null
    const { m, i, loss, before, after } = pick
    const tactic = tacticFor(m, new Chess(m.after))
    const position = explain(before, after, m.san)
    const style = tactic || ideaFor(m.before, m.san)
    const text = m.san.endsWith('#')
      ? [position.detail, tactic].filter(Boolean).join(' ')
      : loss >= 0.055
        ? style + ' ' + position.text
        : [style, position.detail].filter(Boolean).join(' ')
    return { ply: i + 1, label: point(m), text, strong: loss < 0.055 }
  }

  const pivot = turn.loss >= 0.05 ? turn : rows[rows.length - 1]
  const { m, i, before, after } = pivot
  const detail = explain(before, after, m.san)
  const reason = endingText(game.result, ending, last, sign)
  const phrase = (pivot.ours ? 'You played ' : 'Your opponent played ') + point(m) + '. '
  const reply = moves[i + 1]
  const follow =
    reply && pivot.loss >= 0.05 && (reply.san === after.variation[0] || reply.san.endsWith('#'))
      ? (pivot.ours ? 'Your opponent found ' : 'You found ') + point(reply) + '.'
      : ''
  const lasting =
    direction && pivot === swing && rows.slice(i).every((r) => r.after.value * direction >= 60)
  const effect =
    lasting &&
    direction * after.value >= 100 &&
    direction * before.value < 100 &&
    reply &&
    !reply.san.endsWith('#')
      ? game.result === 'Win'
        ? 'You kept the advantage from there.'
        : 'Your opponent kept the advantage from there.'
      : ''
  const insight = phrase + [detail.text, detail.detail, follow, effect].filter(Boolean).join(' ')
  const theme: Theme =
    ending === 'time' && game.result === 'Loss'
      ? 'clock'
      : worst && worst.loss >= 0.05
        ? positionTheme(worst.m, worst.before, worst.after, sign)
        : game.result === 'Loss' && ending === 'checkmate'
          ? 'king'
          : last.value * sign > 165
            ? 'finish'
            : book >= moves.length
              ? 'opening'
              : 'plan'
  const fix =
    worst && worst.loss >= 0.05 && worst.before.variation[0] && worst.before.variation[0] !== worst.m.san
      ? {
          ply: worst.i + 1,
          label: point(worst.m),
          move: worst.before.variation[0],
          idea: ideaFor(worst.m.before, worst.before.variation[0]),
        }
      : null
  return {
    game,
    ending,
    opening,
    reason,
    insight,
    theme,
    fix,
    ours: highlight(true),
    theirs: highlight(false),
    focus: {
      ply: i + 1,
      label: point(m),
      before: before.fen,
      san: m.san,
      score: [before.score, after.score],
      line: before.variation.slice(0, 4),
      reply: after.variation.slice(0, 4),
    },
    critical: pivot.loss >= 0.05,
    mistakes: own.filter((r) => r.grade === 'blunder' || r.grade === 'mistake').length,
    plies: moves.length,
  }
}
export type GameReport = ReturnType<typeof reviewGame>
export function practicePlan(reports: GameReport[]) {
  const groups = new Map<Theme, GameReport[]>()
  for (const report of reports) {
    const group = groups.get(report.theme) || []
    group.push(report)
    groups.set(report.theme, group)
  }
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 3)
}
