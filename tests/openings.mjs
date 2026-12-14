import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { openings, notation, normalizeQuery } from '../lib/openings.ts'
import variations from '../lib/variations.json' with { type: 'json' }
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
