import { DEFAULT_POSITION } from 'chess.js'
import { openings } from './openings.ts'
import variations from './variations.json' with { type: 'json' }
import type { Tree } from './review.ts'

export type Entry = { name: string; idea?: string; id?: string }
type Branch = { children: Map<string, Branch>; entry?: Entry }
const root: Branch = { children: new Map() }
function add(line: string, entry: Entry) {
  let branch = root
  for (const san of line.split(' ')) {
    if (!branch.children.has(san)) branch.children.set(san, { children: new Map() })
    branch = branch.children.get(san)!
  }
  branch.entry = entry
}
for (const [, eco, name, line] of variations) add(line, { name: name + ' · ' + eco })
for (const { id, eco, name, moves, idea } of openings) add(moves, { name: name + ' · ' + eco, id, idea })
add('e4', {
  name: 'King’s Pawn Opening',
  idea: 'The pawn controls d5 and f5. Vacating e2 opens diagonals for the bishop on f1 and the queen on d1. White can develop the knight to f3 next and prepare to castle.',
})
add('d4', {
  name: 'Queen’s Pawn Opening',
  idea: 'The queen on d1 backs the pawn on d4, which controls c5 and e5. Moving the pawn frees the c1 bishop and prepares to challenge Black’s center with c4.',
})
add('e4 e5', {
  name: 'Open Game',
  idea: 'Black claims the same amount of space and opens the f8 bishop’s diagonal. The e5 pawn is undefended for now, so Nf3 develops with a threat.',
})
add('e4 e5 Nf3', {
  name: 'King’s Knight Opening',
  idea: 'The knight attacks e5, controls d4 and clears g1 for castling. Black can defend e5 with Nc6 or counterattack e4 with Nf6.',
})
add('e4 e5 Nf3 Nc6', {
  name: 'King’s Knight Opening',
  idea: 'The knight defends e5 and fights for d4. White can put pressure on that defender with Bb5 or aim at f7 with Bc4.',
})
add('d4 d5', {
  name: 'Closed Game',
  idea: 'Black guards the d5 pawn with the queen and controls e4. White can play c4 to draw that pawn away from the center.',
})
add('d4 Nf6', {
  name: 'Indian Game',
  idea: 'The knight controls e4 without committing a central pawn. Black keeps the choice of a kingside fianchetto or a pawn break in the center.',
})
add('g3', {
  name: 'King’s Fianchetto Opening',
  idea: 'The pawn clears g2 for the bishop. From there it can put pressure on the long diagonal through f3, e4 and d5.',
})
add('b3', {
  name: 'Nimzo-Larsen Attack',
  idea: 'White prepares Bb2 to put pressure on e5 and the kingside from the long diagonal. Black has time to occupy the center.',
})

// Only actual opening prefixes count. A later move with the same notation is not a book hit.
export function bookEntries(tree: Tree) {
  const hits: (Entry | undefined)[] = []
  if (tree[0].fen !== DEFAULT_POSITION) return hits
  const paths: (Branch | undefined)[] = [root]
  for (let i = 1; i < tree.length; i++) {
    const node = tree[i],
      match = paths[node.parent]?.children.get(node.san)
    if (!match) continue
    paths[i] = match
    hits[i] = match.entry ?? { name: hits[node.parent]?.name || 'Opening theory' }
  }
  return hits
}
export function bookFor(moves: string[]) {
  let link: Branch | undefined = root
  for (const move of moves) link = link?.children.get(move)
  return link?.entry
}
