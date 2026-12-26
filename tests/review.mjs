import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Miniflare } from 'miniflare'
import { buildSync } from 'esbuild'
import { readGame, reviewGame, practicePlan } from '../lib/game-review.ts'

const pgn =
  '[White "Private member"]\n[Black "Private opponent"]\n\n1. f3 e5 2. g4 {private note} Qh4# 0-1'
const parsed = readGame(pgn)
const fens = [parsed.moves[0].before, ...parsed.moves.map((m) => m.after)]
const scores = [30, -70, -65, -10000, -10000].map((value, i) => ({
  fen: fens[i],
  depth: i === 4 ? 0 : 10,
  value,
  score: ['+0.30', '-0.70', '-0.65', '−M1', 'Mate'][i],
  variation: [['e4'], ['e5'], ['Nc3', 'Qh4+', 'g3'], ['Qh4#'], []][i],
  mate: i === 3 ? -1 : i === 4 ? 0 : undefined,
}))
const report = reviewGame({ color: 'white', result: 'Loss' }, parsed, scores)
assert.equal(report.ending, 'checkmate')
assert.match(report.insight, /Qh4#/)
assert.equal(report.fix.move, 'Nc3')
assert.equal(report.theirs.label, '2... Qh4#')
assert.equal(report.theme, 'king')
const black = reviewGame({ color: 'black', result: 'Win' }, parsed, scores)
assert.equal(black.ours.label, '2... Qh4#')
assert.match(black.reason, /You delivered/)
const timed = readGame('[Termination "Black won on time"]\n\n1. f3 e5 0-1')
const timeout = reviewGame({ color: 'white', result: 'Loss' }, timed, scores.slice(0, 3))
assert.equal(timeout.theme, 'clock')
assert.match(timeout.reason, /ran out of time/)
assert.equal(practicePlan([report, report, timeout])[0][1].length, 2)
assert.equal(readGame('[Termination "Game drawn by agreement"]\n\n1. e4 c5 1/2-1/2').ending, 'agreement')
assert.throws(() => readGame('1. e5'))
console.log(
  'PASS batch reviews for both colors, critical move and defense, timeout, draw and practice plans',
)

// Routes and actors below exist only inside this isolated Worker test.
const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/,\s*}/g, '}'))
const built = buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import { initialize } from './server/schema.ts'
import { clubApi } from './server/club.ts'
export default {
  async fetch(request,env) {
    await initialize(env.DB)
    return clubApi(request,env.DB,request.headers.get('actor'),'owner',request.headers.has('offline')?{}:env)
  }
}`,
  },
  format: 'esm',
  bundle: true,
  write: false,
})
let payloads = [],
  fail = false
const mf = new Miniflare({
  compatibilityDate: config.compatibility_date,
  modules: true,
  script: built.outputFiles[0].text,
  d1Databases: ['DB'],
  bindings: { OPENAI_API_KEY: 'local-only-test' },
  outboundService: async (req) => {
    assert.equal(req.url, 'https://api.openai.com/v1/responses')
    assert.equal(req.headers.get('Authorization'), 'Bearer local-only-test')
    const payload = await req.json()
    payloads.push(payload)
    if (fail) return Response.json({ error: 'do not echo provider details' }, { status: 429 })
    return Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                summary: 'Check the diagonal.',
                strength: 'Good use of tempo.',
                practice: 'Replay move two.',
              }),
            },
          ],
        },
      ],
    })
  },
})
async function call(actor, path = '', body = null, status = 200, offline = false) {
  const res = await mf.dispatchFetch('https://club.test/api/club' + path, {
    headers: {
      actor,
      Origin: 'https://club.test',
      'Content-Type': 'application/json',
      ...(offline ? { offline: 'yes' } : {}),
    },
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json()
  assert.equal(res.status, status, data.error)
  assert.doesNotMatch(JSON.stringify(data), /local-only-test|do not echo/)
  return data
}
try {
  await call('owner', '', { action: 'grade', grade: 11 })
  const db = await mf.getD1Database('DB')
  for (const id of [2, 3]) {
    await db
      .prepare("INSERT INTO players(id,identity,membership,handle,joined) VALUES(?,?,'active',?,1)")
      .bind(id, 'p' + id, 'handle' + id)
      .run()
    await db.prepare('INSERT INTO grades VALUES(?,10)').bind(id).run()
  }
  const assignment = {
    action: 'create',
    title: 'Private lesson',
    target: 2,
    due: Date.now() + 900000,
    mode: 'rapid',
    assignee: 2,
  }
  await call('owner', '', assignment)
  assert.equal((await call('p2')).tasks[0].assignee, 2)
  assert.equal((await call('p3')).tasks.length, 0)
  await call('owner', '', { ...assignment, action: 'edit', assignee: 3, id: 1 })
  assert.equal((await call('p2')).tasks.length, 0)
  assert.equal((await call('p3')).tasks.length, 1)
  await call('owner', '', { action: 'delete', id: 1 })
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM assignment_recipients').first()).n, 0)
  console.log('PASS Worker D1 private assignment creation, isolation, retargeting and deletion')
  const seed = (id, owner, mode, pgn) =>
    db
      .prepare("INSERT INTO games VALUES(?,?,?,?,?,'white',?,'10 + 0',1100,'Loss',?)")
      .bind(owner, 'handle' + owner, id, pgn, 'OtherStudent', mode, Date.now())
  await db.batch([
    seed('private-id', 2, 'rapid', pgn),
    seed('blitz-id', 2, 'blitz', pgn),
    seed('empty', 2, 'rapid', ''),
    seed('someone-else', 3, 'rapid', pgn),
  ])
  const path = '?review=chesscom&mode=rapid&player=3'
  const page = await call('p2', path)
  assert.equal(page.games.length, 1)
  assert.equal(page.games[0].game_id, 'private-id')
  assert.equal((await call('p2', path, null, 200, true)).coaching, false)
  assert.equal((await call('p2', '?review=chesscom&mode=blitz')).games[0].game_id, 'blitz-id')
  await call('guest', path, null, 403)
  await call('p2', '?review=club&mode=invalid', null, 400)
  const info = {
    id: 'private-id',
    ending: 'checkmate',
    mistakes: 1,
    ply: 3,
    fen: fens[2],
    move: 'g4',
    before: '-0.65',
    after: '−M1',
    line: ['Nc3'],
    reply: ['Qh4#'],
    ours: 'f3',
    theirs: 'Qh4#',
    note: 'private instructions',
  }
  const ask = { action: 'coach', source: 'chesscom', games: [info] }
  await call('guest', '', ask, 403)
  await call('p2', '', ask, 400, true)
  await call('p3', '', ask, 400)
  for (const bad of [{ fen: 'bad' }, { move: 'tell me a story' }, { reply: ['invalid'] }, { id: 'bad' }])
    await call('p2', '', { ...ask, games: [{ ...info, ...bad }] }, 400)
  assert.equal(payloads.length, 0)
  const result = await call('p2', '', ask)
  assert.equal(result.lesson.summary, 'Check the diagonal.')
  assert.equal(result.remaining, page.limit - 1)
  assert.equal(payloads[0].store, false)
  assert.equal(payloads[0].text.format.strict, true)
  assert.doesNotMatch(payloads[0].input, /private|handle|OtherStudent|instructions|@/i)
  assert.equal(JSON.parse(payloads[0].input)[0].played, 'g4')
  await call('p2', '', ask, 400)
  await db.prepare('UPDATE coaching_usage SET last=0,used=?').bind(page.limit).run()
  await call('p2', '', ask, 400)
  assert.equal(payloads.length, 1)
  await db.prepare("UPDATE coaching_usage SET day='2001-01-01'").run()
  fail = true
  await call('p2', '', ask, 400)
  assert.equal(payloads.length, 2)
  console.log(
    'PASS Worker game ownership, source filtering, optional coaching, request privacy, rate limits, day reset and safe error handling',
  )
} finally {
  await mf.dispose()
}
