import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { openings, notation, normalizeQuery } from '../lib/openings.ts'
import variations from '../lib/variations.json' with { type: 'json' }
// Stop each guide before a specific reply or variation is chosen.
const positions = {
  italian: 'e4 e5 Nf3 Nc6 Bc4',
  'ruy-lopez': 'e4 e5 Nf3 Nc6 Bb5',
  scotch: 'e4 e5 Nf3 Nc6 d4',
  'kings-gambit': 'e4 e5 f4',
  vienna: 'e4 e5 Nc3',
  'four-knights': 'e4 e5 Nf3 Nc6 Nc3 Nf6',
  sicilian: 'e4 c5',
  french: 'e4 e6',
  'caro-kann': 'e4 c6',
  scandinavian: 'e4 d5',
  pirc: 'e4 d6',
  alekhine: 'e4 Nf6',
  'queens-gambit': 'd4 d5 c4',
  london: 'd4 d5 Nf3 Nf6 Bf4',
  slav: 'd4 d5 c4 c6',
  'kings-indian': 'd4 Nf6 c4 g6',
  'nimzo-indian': 'd4 Nf6 c4 e6 Nc3 Bb4',
  dutch: 'd4 f5',
  grunfeld: 'd4 Nf6 c4 g6 Nc3 d5',
  catalan: 'd4 Nf6 c4 e6 g3',
  english: 'c4',
  reti: 'Nf3',
  bird: 'f4',
  petrov: 'e4 e5 Nf3 Nf6',
}
assert.deepEqual(Object.fromEntries(openings.map((o) => [o.id, o.moves])), positions)
assert.equal(
  variations.find((v) => v[2] === 'Italian Game: Giuoco Piano')[3],
  positions.italian + ' Bc5',
)
assert.equal(
  variations.find((v) => v[2] === 'Italian Game: Giuoco Pianissimo')[3],
  positions.italian + ' Bc5 d3',
)
const names = new Set()
const ids = new Set(openings.map((o) => o.id))
assert.equal(ids.size, openings.length)
assert.ok(variations.length > 2000)
assert.equal(normalizeQuery('Grünfeld Defense'), normalizeQuery('Grunfeld defense'))
assert.equal(normalizeQuery('1. e4 c5 2.Nf3'), normalizeQuery('e4 c5 Nf3'))
function validate(moves) {
  const c = new Chess()
  for (const m of moves.split(' ')) c.move(m, { strict: true })
  return c
}
for (const o of openings) {
  const c = validate(o.moves)
  const replay = new Chess()
  replay.loadPgn(notation(o.moves.split(' ')))
  assert.equal(c.fen(), replay.fen())
  assert.ok(
    o.idea && o.white && o.black && o.history && o.source.startsWith('https://www.chess.com/openings/'),
  )
  assert.ok(variations.some((v) => v[0] === o.id))
}
for (const [id, code, title, moves] of variations) {
  assert.ok(ids.has(id), id)
  assert.match(code, /^[A-E]\d\d$/)
  const slug = id + '-' + normalizeQuery(title).replace(/[^a-z0-9]/g, '') + '-' + code.toLowerCase()
  assert.ok(!names.has(slug), slug)
  names.add(slug)
  validate(moves)
}
console.log(
  'PASS',
  openings.length,
  'opening guides,',
  variations.length,
  'legal lines, unique links and replay',
)
