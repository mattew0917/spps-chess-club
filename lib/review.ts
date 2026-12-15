import { Chess, type Move } from 'chess.js'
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
export function explain(before: Report, after: Report, san: string) {
  const game = new Chess(before.fen)
  const forced = game.moves().length === 1
  const move = game.move(san)
  const grade = forced && !san.endsWith('#') ? 'forced' : assess(before, after, san)
  const opponent = game.turn() === 'b' ? 'Black' : 'White'
  const side = move.color === 'w' ? 1 : -1
  const best = before.variation[0]
  const bad = ['inaccuracy', 'mistake', 'blunder'].includes(grade)
  const reply = after.variation[0]
  let text = forced ? 'This is the only legal move in the position.' : ''
  if (!text && after.depth === 0 && after.value === 0 && !game.isGameOver())
    text = 'The repeated position ends the game in a draw.'
  if (!text && game.isGameOver())
    text = game.isCheckmate()
      ? purpose(move, game)
      : game.isStalemate()
        ? 'Stalemate. The opponent has no legal move and is not in check.'
        : 'The position is drawn.'
  if (!text && after.mate !== undefined && after.value * side < 0)
    text =
      'This allows ' + opponent + ' to force mate in ' + Math.abs(after.mate) + ' with ' + reply + '.'
  if (!text && before.value * side >= 9000 && after.value * side < 9000 && bad)
    text = 'This misses a forced mate. ' + best + ' starts the mating line.'
  if (!text && after.value * side >= 9000)
    text = 'This sets up forced mate in ' + Math.abs(after.mate!) + ' even after ' + reply + '.'
  if (!text && bad) {
    const response = reply ? game.move(reply) : null
    if (response?.captured)
      text =
        opponent +
        ' can play ' +
        reply +
        ' and take the ' +
        piece[response.captured] +
        (response.isEnPassant() ? ' en passant.' : ' on ' + response.to + '.')
    else if (response?.san.endsWith('+'))
      text = opponent + ' can force a response with ' + reply + ', taking the initiative.'
    else if (reply)
      text =
        opponent +
        ' gets ' +
        reply +
        '. ' +
        (purpose(response!, game) ||
          'The engine projects ' + after.variation.slice(0, 4).join(' ') + '.')
    if (best) {
      const other = new Chess(before.fen),
        better = other.move(best)
      const goal = purpose(better, other)
      text +=
        ' Try ' +
        best +
        ' instead. ' +
        (goal || 'That line gives ' + (side === 1 ? 'White' : 'Black') + ' a better evaluation.')
    }
  }
  if (!text) {
    text = purpose(move, game)
    if (!text)
      text =
        'After ' +
        after.variation.slice(0, 3).join(' ') +
        ', ' +
        (Math.abs(after.value) < 60
          ? 'the position stays close to equal.'
          : (after.value > 0 ? 'White' : 'Black') + ' has the better position.')
    if (grade !== 'best' && best) text += ' Stockfish rates it close to ' + best + '.'
  }
  return { grade, text }
}
