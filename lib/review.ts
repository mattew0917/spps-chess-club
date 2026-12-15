import { Chess, SQUARES, type Move, type Square } from 'chess.js'
import { fenHeader, moveNumber } from './notation.ts'

export type StudyNode = { parent: number; children: number[]; fen: string; san: string; ply: number }
export type Tree = StudyNode[]
export function treeFor(start: string, moves: string[], source = '') {
  const board = new Chess(start)
  const tree: Tree = [{ parent: 0, children: [], fen: start, san: '', ply: 0 }]
  for (const san of moves) {
    const m = board.move(san)
    const id = tree.length
    tree[id - 1].children.push(id)
    tree.push({ parent: id - 1, children: [], fen: m.after, san: m.san, ply: id })
  }
  // chess.js validates the main line. Rebuild PGN recursive annotation
  // variations without treating text in comments or tag values as moves.
  if (!source.includes('(')) return tree
  const tokens =
    source
      .replace(/^\s*\[.*\]\s*$/gm, ' ')
      .replace(/\{[^}]*\}|;[^\n]*|\$\d+/g, ' ')
      .replace(/\d+\.(?:\.\.)?/g, ' ')
      .match(/[()]|[^()\s]+/g) ?? []
  const resume: number[] = []
  let cursor = 0
  for (const token of tokens) {
    if (token === '(') {
      if (!cursor || resume.length >= 40) break
      resume.push(cursor)
      cursor = tree[cursor].parent
    } else if (token === ')') {
      if (!resume.length) break
      cursor = resume.pop()!
    } else if (!/^(?:\*|1-0|0-1|1\/2-1\/2|[!?]+)$/.test(token)) {
      if (!resume.length) {
        const next = tree[cursor].children[0]
        if (!next) break
        cursor = next
        continue
      }
      try {
        const move = new Chess(tree[cursor].fen).move(token)
        const existing = tree[cursor].children.find((id) => tree[id].san === move.san)
        if (existing !== undefined) cursor = existing
        else {
          tree[cursor].children.push(tree.length)
          tree.push({
            parent: cursor,
            children: [],
            fen: move.after,
            san: move.san,
            ply: tree[cursor].ply + 1,
          })
          cursor = tree.length - 1
        }
      } catch {
        break
      }
    }
  }
  return tree
}
export function addMove(tree: Tree, parent: number, move: Move) {
  const node = tree[parent]
  const existing = node.children.find((id) => tree[id].san === move.san)
  if (existing !== undefined) return { tree, id: existing }
  const id = tree.length
  const copy = tree.slice()
  copy[parent] = { ...node, children: [...node.children, id] }
  copy.push({ parent, children: [], fen: move.after, san: move.san, ply: node.ply + 1 })
  return { tree: copy, id }
}
// Navigation follows the selected line through a fork, even after rewinding.
export function pathFor(tree: Tree, selected: number) {
  const path = [selected]
  while (selected) {
    selected = tree[selected].parent
    path.push(selected)
  }
  path.reverse()
  while (tree[path.at(-1)!].children.length) path.push(tree[path.at(-1)!].children[0])
  return path
}
export function sheet(tree: Tree) {
  type Row = { number: number; level: number; white?: number; black?: number }
  const rows: Row[] = []
  function line(first: number, level: number) {
    let id = first
    while (id) {
      const { number, black } = moveNumber(tree[0].fen, tree[id].ply - 1)
      const row: Row = { number, level }
      rows.push(row)
      const forks: number[] = []
      if (!black) {
        row.white = id
        if (id !== first || level === 0) forks.push(...tree[tree[id].parent].children.slice(1))
        id = tree[id].children[0]
      }
      if (id) {
        row.black = id
        if (id !== first || level === 0) forks.push(...tree[tree[id].parent].children.slice(1))
        id = tree[id].children[0]
      }
      forks.forEach((f) => line(f, level + 1))
    }
  }
  line(tree[0].children[0], 0)
  return rows
}
export function exportStudy(tree: Tree, white: string, black: string, result = '*') {
  const start = tree[0].fen
  function line(first: number, variation = false) {
    let id = first
    const tokens: string[] = []
    while (id) {
      const node = tree[id]
      const { number, black } = moveNumber(start, node.ply - 1)
      if (!black || id === first || tokens.at(-1)?.endsWith(')'))
        tokens.push(number + (black ? '...' : '.'))
      tokens.push(node.san)
      if (!variation || id !== first)
        for (const side of tree[node.parent].children.slice(1)) tokens.push('(' + line(side, true) + ')')
      id = node.children[0]
    }
    return tokens.join(' ')
  }
  const safe = (v: string) => v.replace(/["\\\r\n]/g, ' ')
  return (
    '[White "' +
    safe(white) +
    '"]\n[Black "' +
    safe(black) +
    '"]\n[Result "' +
    result +
    '"]\n' +
    fenHeader(start) +
    '\n' +
    line(tree[0].children[0]) +
    ' ' +
    result
  )
}

export type Report = {
  fen: string
  depth: number
  score: string
  variation: string[]
  value: number
  mate?: number
  forced?: boolean
}
export function finalReport(chess: Chess): Report {
  const won = chess.isCheckmate()
  const value = won ? (chess.turn() === 'b' ? 10000 : -10000) : 0
  return {
    fen: chess.fen(),
    score: won ? 'Mate' : 'Draw',
    depth: 0,
    value,
    variation: [],
    mate: won ? 0 : undefined,
  }
}
export const grades = {
  book: ['Book move', ''],
  best: ['Best', '★'],
  excellent: ['Excellent', '✓'],
  good: ['Good', '+'],
  forced: ['Forced', '□'],
  inaccuracy: ['Inaccuracy', '?!'],
  mistake: ['Mistake', '?'],
  blunder: ['Blunder', '??'],
} as const
export type Grade = keyof typeof grades
export function assess(before: Report, after: Report, san: string): Grade {
  const side = before.fen.split(' ')[1] === 'w' ? 1 : -1
  const a = side * before.value,
    b = side * after.value
  if (san.endsWith('#')) return 'best'
  if (before.forced) return 'forced'
  if (san === before.variation[0]) return 'best'
  // Evaluate change in estimated chances from the mover's perspective.
  // A pawn lost in an equal game matters more than one in a won endgame.
  const probability = (cp: number) => 1 / (1 + Math.exp(-cp / 275))
  const drop = probability(a) - probability(b)
  if (drop >= 0.23 || (b <= -9000 && a > -500)) return 'blunder'
  if (drop >= 0.115 || (a >= 9000 && b < 350)) return 'mistake'
  if (drop >= 0.055) return 'inaccuracy'
  if (drop >= 0.022) return 'good'
  return 'excellent'
}
const piece = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const worth = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
function purpose(m: Move, board: Chess) {
  if (m.san.endsWith('#'))
    return 'Checkmate. The king has no escape and the check cannot be blocked or captured.'
  if (m.promotion) return 'The pawn promotes to a ' + piece[m.promotion] + ' on ' + m.to + '.'
  if (m.isKingsideCastle() || m.isQueensideCastle())
    return 'Castling moves the king away from the center and brings the rook into play.'
  if (m.captured)
    return (
      'It takes the ' +
      piece[m.captured] +
      ' on ' +
      (m.isEnPassant() ? m.to[0] + m.from[1] : m.to) +
      (m.san.endsWith('+') ? ' with check.' : '.')
    )
  if (m.san.endsWith('+'))
    return 'Check forces a response before the opponent can carry out another plan.'
  const targets = board
    .board()
    .flat()
    .filter(
      (p) =>
        p &&
        p.color !== m.color &&
        worth[p.type] > worth[m.piece] &&
        board.attackers(p.square, m.color).includes(m.to),
    )
  if (targets.length > 1)
    return (
      'The ' +
      piece[m.piece] +
      ' forks the ' +
      piece[targets[0]!.type] +
      ' on ' +
      targets[0]!.square +
      ' and the ' +
      piece[targets[1]!.type] +
      ' on ' +
      targets[1]!.square +
      '.'
    )
  if (targets[0])
    return (
      'It attacks the ' +
      piece[targets[0].type] +
      ' on ' +
      targets[0].square +
      ' with a less valuable piece.'
    )
  if ('nb'.includes(m.piece) && m.from[1] === (m.color === 'w' ? '1' : '8'))
    return (
      'It develops the ' +
      piece[m.piece] +
      ' from its home rank and brings it into play on ' +
      m.to +
      '.'
    )
  if (m.piece === 'p' && ['e4', 'd4', 'd5', 'e5'].includes(m.to))
    return (
      'The pawn takes space in the center and controls ' +
      String.fromCharCode(m.to.charCodeAt(0) - 1) +
      (Number(m.to[1]) + (m.color === 'w' ? 1 : -1)) +
      ' and ' +
      String.fromCharCode(m.to.charCodeAt(0) + 1) +
      (Number(m.to[1]) + (m.color === 'w' ? 1 : -1)) +
      '.'
    )
  const before = new Chess(m.before)
  if (before.isAttacked(m.from, board.turn()) && !board.isAttacked(m.to, board.turn()))
    return 'The ' + piece[m.piece] + ' leaves an attacked square and reaches safety on ' + m.to + '.'
  return ''
}
function coordinates(list: string[]) {
  return list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list.at(-1) : list[0]
}
// Describe facts about the position independently of the engine score. This
// is also used during practice, without running Stockfish or revealing hints.
export function ideaFor(fen: string, san: string) {
  const previous = new Chess(fen),
    board = new Chess(fen)
  const m = board.move(san)
  const first = purpose(m, board)
  if (board.isCheckmate()) return first
  if (board.isStalemate())
    return 'Stalemate. The side to move has no legal move and the king is not in check, so the game is drawn.'
  if (board.isDraw()) return 'The move leaves a drawn position.'
  const us = m.color,
    them = board.turn()
  const what = 'The ' + piece[m.piece]
  const controls = (square: Square) => board.attackers(square, us).includes(m.to)
  const additions: string[] = []
  if (previous.inCheck())
    additions.push(
      m.piece === 'k'
        ? 'The king steps out of check.'
        : 'This answers the check without moving the king.',
    )
  if (m.isKingsideCastle() || m.isQueensideCastle())
    additions.push(
      'The rook now occupies ' +
        (m.isKingsideCastle() ? 'f' : 'd') +
        m.from[1] +
        ', closer to the central files.',
    )
  if (m.captured && board.isAttacked(m.to, them)) {
    const recapture = board.moves({ verbose: true }).find((r) => r.to === m.to && r.captured)
    if (recapture) additions.push('Watch for ' + recapture.san + ', which recaptures on ' + m.to + '.')
  }
  const hit = board
    .board()
    .flat()
    .filter(
      (p) =>
        p &&
        p.color === them &&
        p.type !== 'k' &&
        controls(p.square) &&
        !previous.attackers(p.square, us).includes(m.from),
    )
    .sort((a, b) => worth[b!.type] - worth[a!.type])[0]
  if (hit && !first.includes(hit.square))
    additions.push(
      what +
        ' now attacks the ' +
        piece[hit.type] +
        ' on ' +
        hit.square +
        (board.isAttacked(hit.square, them) ? '.' : ', which has no defender.'),
    )
  const defended = board
    .board()
    .flat()
    .find(
      (p) =>
        p &&
        p.color === us &&
        p.type !== 'k' &&
        board.isAttacked(p.square, them) &&
        controls(p.square) &&
        !previous.attackers(p.square, us).includes(m.from),
    )
  if (defended)
    additions.push(
      'It adds a defender to the ' +
        piece[defended.type] +
        ' on ' +
        defended.square +
        ', which is under attack.',
    )
  const center = (['d4', 'e4', 'd5', 'e5'] as Square[]).filter(
    (s) => controls(s) && !previous.attackers(s, us).includes(m.from),
  )
  if (center.length && !first.includes('controls'))
    additions.push('From ' + m.to + ' it helps control ' + coordinates(center) + ' in the center.')
  if (m.piece === 'p') {
    const line = board
      .board()
      .flat()
      .find(
        (p) =>
          p &&
          p.color === us &&
          'bqr'.includes(p.type) &&
          board.attackers(m.from, us).includes(p.square),
      )
    if (line) {
      const newReach = SQUARES.filter(
        (s) =>
          board.attackers(s, us).includes(line.square) &&
          !previous.attackers(s, us).includes(line.square),
      )
      if (newReach.length)
        additions.push(
          'Clearing ' +
            m.from +
            ' also opens a line for the ' +
            piece[line.type] +
            ' on ' +
            line.square +
            ' toward ' +
            newReach.at(-1) +
            '.',
        )
    }
  }
  if (
    m.piece === 'r' &&
    !board
      .board()
      .flat()
      .some((p) => p?.type === 'p' && p.square[0] === m.to[0])
  )
    additions.push('There are no pawns on the ' + m.to[0] + '-file, so the rook has an open file.')
  const guards = board.attackers(m.to, us)
  if (guards.length && m.piece !== 'k')
    additions.push(
      'The ' +
        piece[board.get(guards[0])!.type] +
        ' on ' +
        guards[0] +
        ' protects the ' +
        piece[m.piece] +
        ' on ' +
        m.to +
        '.',
    )
  if (!additions.length) {
    const newly = SQUARES.filter((s) => controls(s) && !previous.attackers(s, us).includes(m.from))
    if (newly.length)
      additions.push('The ' + piece[m.piece] + ' now covers ' + coordinates(newly.slice(0, 3)) + '.')
  }
  return (
    [first, ...additions].filter(Boolean).slice(0, 2).join(' ') ||
    what + ' moves from ' + m.from + ' to ' + m.to + '.'
  )
}
function continuation(fen: string, line: string[], side: string) {
  const pos = new Chess(fen)
  let lastTo: Square | undefined
  let balance = 0
  const played: string[] = []
  for (const san of line.slice(0, 5)) {
    const m = pos.move(san)
    lastTo = m.to
    played.push(m.san)
    const gain = (m.captured ? worth[m.captured] : 0) + (m.promotion ? worth[m.promotion] - 1 : 0)
    balance += m.color === side ? gain : -gain
    if (pos.isGameOver()) break
  }
  if (played.length < 2) return ''
  const seq = played.join(' ')
  if (pos.isCheckmate()) return 'The line ' + seq + ' ends in checkmate.'
  if (
    Math.abs(balance) >= 1 &&
    !pos.inCheck() &&
    !pos.moves({ verbose: true }).some((r) => r.captured && r.to === lastTo)
  ) {
    const winner = balance > 0 === (side === 'w') ? 'White' : 'Black'
    return (
      'After ' +
      seq +
      ', ' +
      winner +
      ' has gained about ' +
      Math.abs(balance) +
      ' ' +
      (Math.abs(balance) === 1 ? 'pawn' : 'pawns') +
      ' of material in this line.'
    )
  }
  return 'One line to examine is ' + seq + '.'
}

// Walk the real attack path and test the same threat after the suggested alternative.
function mateDetail(position: Chess, check: Move, initial: string, alternative?: string) {
  const king = position
    .board()
    .flat()
    .find((p) => p?.type === 'k' && p.color === position.turn())
  if (!king) return ''
  const from = position.attackers(king.square, check.color)[0]
  if (!from) return ''
  const checker = position.get(from)!
  const path = [from]
  if ('qrb'.includes(checker.type)) {
    const start = SQUARES.indexOf(from),
      end = SQUARES.indexOf(king.square)
    const step =
      Math.sign((end % 8) - (start % 8)) + 8 * Math.sign(Math.floor(end / 8) - Math.floor(start / 8))
    for (let i = start + step; i !== end; i += step) path.push(SQUARES[i])
  }
  const attack =
    'The ' +
    piece[checker.type] +
    (path.length > 1
      ? ' attacks along ' + [...path, king.square].join('–')
      : ' on ' + from + ' checks the king on ' + king.square) +
    '.'
  if (!alternative) return attack + ' The king has no escape.'
  const other = new Chess(initial)
  other.move(alternative)
  const same = other
    .moves({ verbose: true })
    .find((m) => m.from === check.from && m.to === check.to && m.promotion === check.promotion)
  if (same) {
    other.move(same)
    if (other.inCheck()) {
      const replies = other.moves({ verbose: true })
      const defend =
        replies.find((m) => m.to === from) ?? replies.find((m) => m.piece !== 'k') ?? replies[0]
      if (defend) {
        const plan =
          defend.to === from
            ? 'captures the checking piece'
            : defend.piece === 'k'
              ? 'gets the king out of check'
              : 'blocks the check'
        return attack + ' After ' + alternative + ' ' + same.san + ', ' + defend.san + ' ' + plan + '.'
      }
    } else return attack + ' After ' + alternative + ', ' + same.san + ' would no longer give check.'
  }
  return attack + ' Stockfish recommends ' + alternative + ' instead.'
}

export function explain(before: Report, after: Report, san: string) {
  const game = new Chess(before.fen)
  const forced = game.moves().length === 1
  const move = game.move(san)
  const grade = forced && !san.endsWith('#') ? 'forced' : assess(before, after, san)
  const side = move.color === 'w' ? 1 : -1
  const us = side === 1 ? 'White' : 'Black',
    them = side === 1 ? 'Black' : 'White'
  const best = before.variation[0],
    reply = after.variation[0]
  const bad = ['inaccuracy', 'mistake', 'blunder'].includes(grade)
  const idea = ideaFor(before.fen, san)
  let text = idea
  let detail = ''
  if (game.isGameOver() || after.depth === 0) {
    if (!game.isGameOver()) text = 'The repeated position ends the game in a draw.'
    if (game.isCheckmate()) detail = mateDetail(game, move, before.fen)
    else if (before.value * side > 150)
      detail = us + ' had the advantage. ' + best + ' kept better winning chances.'
  } else if (forced) {
    text = 'This is the only legal move. ' + idea
    detail = continuation(game.fen(), after.variation, move.color)
  } else if (after.mate !== undefined && after.value * side < 0) {
    text =
      (before.value * side <= -9000 ? them + ' still has' : 'This allows ' + them + ' to force') +
      ' mate in ' +
      Math.abs(after.mate) +
      ' with ' +
      reply +
      '.'
    detail = continuation(game.fen(), after.variation, move.color)
    if (reply?.endsWith('#')) {
      const check = game.move(reply)
      detail = mateDetail(game, check, before.fen, best !== san ? best : undefined)
    }
  } else if (after.value * side >= 9000) {
    text = 'This sets up forced mate in ' + Math.abs(after.mate!) + ' even after ' + reply + '.'
    detail = continuation(game.fen(), after.variation, move.color)
  } else if (bad) {
    if (before.value * side >= 9000)
      text = 'This misses a forced mate. ' + best + ' starts the mating line.'
    else if (reply) {
      const answer = new Chess(game.fen()).move(reply)
      text = them + ' can reply with ' + reply + '. ' + ideaFor(game.fen(), reply)
      if (answer.captured && !game.isAttacked(answer.to, move.color) && !answer.isEnPassant())
        text += ' The ' + piece[answer.captured] + ' on ' + answer.to + ' has no defender.'
    }
    if (best && best !== san) detail = 'Instead, ' + best + ' was stronger. ' + ideaFor(before.fen, best)
  } else {
    detail = continuation(game.fen(), after.variation, move.color)
    if (!detail && best && best !== san)
      detail = 'Stockfish also likes ' + best + '. ' + ideaFor(before.fen, best)
  }
  return { grade, text, detail }
}
