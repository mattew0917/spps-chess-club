import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import {
  bracket,
  table,
  fullScheduleSize,
  champions,
  complete,
  series,
  maxPlayers,
} from '../lib/tournaments.ts'
import { start, pairSwiss } from '../server/swiss.ts'
import { schema } from '../server/schema.ts'
import { tournamentApi, readNotation } from '../server/tournaments.ts'
import { clubGames, ratingSQL, tournamentRatings } from '../server/elo.ts'

function fixture(format, n, roundLimit) {
  const draw = {
    format,
    roundLimit,
    entrants: Array.from({ length: n }, (_, i) => ({ id: 3 * i + 2 })),
    slots: [],
    winners: {},
  }
  let reserve = start(draw)
  const met = new Set(),
    rests = new Set()
  const balance = new Map(draw.entrants.map((p) => [p.id, 0]))
  for (let r = 0; r < draw.roundLimit; r++) {
    const before = table(draw)
    if (format === 'swiss' && r > 0) reserve = pairSwiss(draw, reserve)
    const round = bracket(draw)[r]
    const ids = round.flatMap((m) => [m.a, m.b]).filter(Boolean)
    assert.deepEqual(new Set(ids), new Set(draw.slots))
    assert.equal(ids.length, n)
    assert.equal(round.filter((m) => m.bye).length, n % 2)
    for (const { a, b, bye, key } of round) {
      if (bye) {
        assert.equal(rests.has(a), false)
        rests.add(a)
        if (format === 'swiss' && r === 1) assert.equal(before.find((p) => p.id === a).points, 0)
        continue
      }
      const pair = [a, b].sort().join('-')
      assert.equal(met.has(pair), false)
      met.add(pair)
      if (format === 'swiss' && r === 1 && n % 4 === 0) {
        assert.equal(before.find((p) => p.id === a).points, before.find((p) => p.id === b).points)
      }
      balance.set(a, balance.get(a) + 1)
      balance.set(b, balance.get(b) - 1)
      draw.winners[key] = r === 0 ? a : [a, 0, b][(a + b + r + met.size) % 3]
    }
  }
  assert.equal(complete(draw), true)
  assert.equal(
    table(draw).reduce((sum, p) => sum + p.points, 0),
    met.size + (format === 'swiss' ? rests.size : 0),
  )
  if (format === 'round-robin') {
    assert.equal(met.size, (n * (n - 1)) / 2)
    assert.equal(rests.size, n % 2 ? n : 0)
    assert.ok([...balance.values()].every((b) => Math.abs(b) <= 1))
  }
}
for (let n = 2; n <= maxPlayers; n++) {
  fixture('round-robin', n)
  fixture('swiss', n)
}
for (const n of [4, 5, 6, 7, 8, 9, 12, 16, 23]) fixture('swiss', n, fullScheduleSize(n))
console.log(
  'PASS 2–64 players, complete round robins, balanced colors, score groups, no rematches or second byes',
)

const demo = {
  format: 'round-robin',
  entrants: [1, 2, 3].map((id) => ({ id })),
  winners: { '0-0': 1, '1-0': 0, '2-0': 2 },
  pairings: [
    [1, 2, 3, 0],
    [1, 3, 2, 0],
    [2, 3, 1, 0],
  ],
  roundLimit: 3,
}
assert.deepEqual(
  table(demo).map((p) => [p.id, p.points, p.tiebreak]),
  [
    [1, 1.5, 1.25],
    [2, 1, 0.5],
    [3, 0.5, 0.75],
  ],
)
assert.deepEqual(
  table({ ...demo, format: 'swiss' }).map((p) => [p.id, p.points, p.tiebreak]),
  [
    [1, 2.5, 3.5],
    [2, 2, 4],
    [3, 1.5, 4.5],
  ],
)
const match = bracket(demo)[0][0]
assert.equal(series({ ...demo, lengths: [3] }, match, [1, 1]).winner, 1)
assert.equal(series({ ...demo, lengths: [3] }, match, [1, 2, 0]).winner, 0)
assert.equal(series({ ...demo, lengths: [3] }, match, [1, 0]).winner, null)
console.log('PASS Sonneborn–Berger, Buchholz, tied series and early clinches')

const sqlite = new DatabaseSync(':memory:')
sqlite.exec(schema)
function prepare(sql, args = []) {
  const stmt = sqlite.prepare(sql)
  return {
    bind: (...params) => prepare(sql, params),
    first: () => stmt.get(...args),
    all: () => ({ results: stmt.all(...args) }),
    run: () => stmt.run(...args),
  }
}
const db = { prepare }
const admin = { id: 1, identity: 'user1', admin: true, guest: false }
const guest = { id: 0, identity: 'test-guest', admin: false, guest: true }
const member = { id: 2, identity: 'user2', admin: false, guest: false }
for (let id = 1; id <= 8; id++)
  prepare("INSERT INTO players(id,identity,membership) VALUES(?,?,'active')")
    .bind(id, 'user' + id)
    .run()
const ratings = () => tournamentRatings(prepare(ratingSQL).all().results)
const create = {
  op: 'create',
  title: 'Club event',
  format: 'swiss',
  mode: 'rapid',
  selected: [1, 2, 3, 4],
}
const call = async (body, viewer = admin, status = 200) => {
  const res = await tournamentApi(db, viewer, body)
  const json = await res.json()
  assert.equal(res.status, status, json.error)
  return json.tournament
}
const op = (t, op, fields = {}) => ({ op, id: t.id, version: t.version, ...fields })
const score = (t, m, winner, extra = {}) => op(t, 'result', { match: m.key, winner, ...extra })
for (const fields of [
  { format: 'other' },
  { roundLimit: 0 },
  { roundLimit: 64 },
  { roundLimit: 1.2 },
  { format: 'round-robin', roundLimit: 3 },
  { lengths: [1, 16] },
]) {
  await assert.rejects(call({ ...create, ...fields }), /Choose/)
}
let swiss = await call({ ...create, roundLimit: 3 })
assert.equal('reserve' in swiss, false)
await call(op(swiss, 'pair'), member, 403)
await assert.rejects(call(op(swiss, 'pair')), /Finish/)
const original = swiss
for (let r = 0; r < 3; r++) {
  if (r > 0) swiss = await call(op(swiss, 'pair'))
  assert.equal(swiss.pairings.length, r + 1)
  for (const m of bracket(swiss)[r]) {
    assert.equal(swiss.status, 'live')
    assert.equal(ratings().size, 0)
    swiss = await call(score(swiss, m, 0))
    await assert.rejects(call(score(swiss, m, m.a, { index: 1 })), /next game/)
  }
}
await call(op(original, 'pair'), admin, 409)
assert.equal(swiss.status, 'finished')
assert.equal(champions(swiss).length, 4)
assert.deepEqual(
  [...ratings().values()].map((v) => v.all.games),
  [3, 3, 3, 3],
)
assert.ok([...ratings().values()].every((v) => v.rapid.elo === 1000))
const first = bracket(swiss)[0][0]
const last = bracket(swiss).at(-1)[0]
const pgn = '1. e4 e5 2. Nf3 Nc6 1/2-1/2'
const saved = await call(score(swiss, last, 0, { white: last.a, pgn }))
swiss = await call(score(saved, first, first.a))
assert.deepEqual(swiss.pairings, saved.pairings)
assert.equal(swiss.finished, saved.finished)
assert.equal(champions(swiss)[0], first.a)
assert.ok(ratings().get(first.a).rapid.elo > 1000)
const notation = (t) =>
  readNotation(
    db,
    false,
    new URLSearchParams({ tournaments: t.id, record: last.key + '.0', version: t.version }),
  )
assert.match((await (await notation(swiss)).json()).pgn, /Nc6/)
swiss = await call(score(swiss, first, null))
assert.equal(swiss.status, 'live')
assert.equal((await notation(swiss)).status, 403)
assert.equal(ratings().size, 0)
swiss = await call(score(swiss, first, 0))
assert.equal(swiss.status, 'finished')
await call(op(swiss, 'delete'))
assert.equal(ratings().size, 0)
console.log(
  'PASS Swiss pairing gates, stale writes, shared champions, published pairings and PGNs survive corrections, Elo replay',
)

for (const format of ['round-robin', 'swiss']) {
  let t = await call({
    ...create,
    format,
    signup: true,
    selected: [1, 2],
    guests: true,
    ...(format === 'swiss' ? { roundLimit: 6 } : {}),
  })
  t = await call(op(t, 'enter', { alias: 'Guest' }), guest)
  await call(op(t, 'start'), guest, 403)
  t = await call(op(t, 'start'))
  assert.equal(t.roundLimit, 3)
  assert.equal(t.pairings.length, format === 'swiss' ? 1 : 3)
  if (format === 'round-robin') await assert.rejects(call(op(t, 'pair')), /Swiss/)
  for (let i = 0; i < 3; i++) {
    if (format === 'swiss' && i > 0) t = await call(op(t, 'pair'))
    const r = bracket(t)[i],
      match = r.find((m) => !m.bye)
    await assert.rejects(
      call(
        score(
          t,
          r.find((m) => m.bye),
          0,
        ),
      ),
      /Both players/,
    )
    await call(score(t, match, 0), guest, 403)
    t = await call(score(t, match, 0, { pgn, white: match.a }))
    assert.equal(t.status, i === 2 ? 'finished' : 'live')
  }
  assert.equal(ratings().size, 2)
  for (const record of ratings().values())
    assert.deepEqual(record.all, { games: 1, elo: 1000, change: 0 })
  const archived = prepare(ratingSQL).all().results
  const games = clubGames(archived, 1)
  assert.equal(games.length, 1)
  assert.equal(games[0].opponent, 2)
  assert.equal(games[0].result, 'Draw')
  assert.equal(champions(t).length, 3)
  await call(op(t, 'delete'))
}
console.log(
  'PASS both formats with guest signup, odd field, draws, admin-only scores, single rated member game',
)
{
  const ko = { ...create, format: 'knockout', finalTiebreak: false }
  const setRule = (t, value) => op(t, 'final-tiebreak', { finalTiebreak: value })
  await assert.rejects(call({ ...ko, finalTiebreak: 'off' }), /tiebreak/)
  for (const format of ['swiss', 'round-robin']) {
    await assert.rejects(call({ ...ko, format }), /tiebreak/)
    const event = await call({ ...create, format })
    await assert.rejects(call(setRule(event, false)), /tiebreak/)
    await call(op(await call(op(event, 'cancel')), 'delete'))
  }
  let t = await call({ ...ko, lengths: [3, 1], signup: true })
  await call(setRule(t, true), member, 403)
  const old = t
  t = await call(setRule(t, true))
  await call(setRule(old, false), admin, 409)
  t = await call(setRule(t, false))
  t = await call(op(t, 'start'))
  assert.equal(t.finalTiebreak, false)
  const [a, b] = bracket(t)[0]
  t = await call(score(t, a, 0))
  assert.equal(bracket(t)[0][0].winner, null)
  t = await call(score(t, a, a.a, { index: 1 }))
  t = await call(score(t, b, b.b))
  const final = bracket(t)[1][0]
  assert.equal(final.a, a.a)
  t = await call(score(t, final, final.a))
  t = await call(score(t, final, final.b, { index: 1 }))
  assert.equal(t.status, 'live')
  assert.equal(ratings().size, 0)
  t = await call(score(t, final, 0, { index: 2, white: final.a, pgn }))
  assert.equal(t.status, 'finished')
  assert.deepEqual(champions(t), [final.a, final.b])
  assert.equal(ratings().get(final.a).all.games, 5)
  assert.equal(ratings().get(final.b).all.games, 4)
  const record = await readNotation(
    db,
    false,
    new URLSearchParams({ tournaments: t.id, record: '1-0.2', version: t.version }),
  )
  assert.match((await record.json()).pgn, /Nc6/)
  await assert.rejects(call(score(t, final, final.a, { index: 3 })), /next game/)
  await assert.rejects(call(setRule(t, true)), /tiebreak/)
  t = await call(score(t, final, final.a, { index: 2, pgn: null }))
  assert.deepEqual(champions(t), [final.a])
  t = await call(score(t, final, 0, { index: 2 }))
  assert.equal(champions(t).length, 2)
  t = await call(score(t, a, a.b, { index: 1 }))
  assert.equal(t.status, 'live')
  assert.deepEqual(champions(t), [])
  assert.equal(ratings().size, 0)
  t = await call(op(t, 'cancel'))
  await call(op(t, 'delete'))

  const singles = { ...ko, selected: [1, 2] }
  const on = await call({ ...singles, finalTiebreak: undefined })
  const first = bracket(on)[0][0]
  let pending = await call(score(on, first, 0))
  assert.equal(pending.status, 'live')
  pending = await call(score(pending, first, 0, { index: 1 }))
  await assert.rejects(call(setRule(pending, false)), /tiebreak/)
  pending = await call(score(pending, first, first.a, { index: 2 }))
  assert.equal(pending.status, 'finished')
  assert.deepEqual(champions(pending), [first.a])
  await call(op(pending, 'delete'))
  console.log(
    'PASS optional final tiebreak, required semifinal tiebreak, joint winners, PGNs, permissions and result corrections',
  )

  // Replay real tournament results to put player 2 at 800 and leave player 1 at the 1000 starting rating.
  const previous = Array.from({ length: 22 }, (_, i) => {
    const opponent = i < 16 ? 3 : i - 12
    return {
      mode: 'rapid',
      data: JSON.stringify({
        slots: [2, opponent],
        entrants: [{ id: 2 }, { id: opponent }],
        winners: { '0-0': opponent },
      }),
    }
  })
  assert.equal(tournamentRatings(previous).get(2).all.elo, 800)
  for (const initiallyOn of [false, true]) {
    let match = await call({ ...singles, finalTiebreak: initiallyOn })
    match = await call(score(match, bracket(match)[0][0], 0))
    if (initiallyOn) {
      assert.equal(ratings().size, 0)
      match = await call(setRule(match, false))
    }
    assert.equal(match.status, 'finished')
    assert.equal(champions(match).length, 2)
    const rated = tournamentRatings([...previous, ...prepare(ratingSQL).all().results])
    for (const mode of ['all', 'rapid']) {
      assert.deepEqual(rated.get(1)[mode], { elo: 992, change: -8, games: 1 })
      assert.deepEqual(rated.get(2)[mode], { elo: 808, change: 8, games: 23 })
    }
    await call(op(match, 'delete'))
  }
  console.log('PASS 1000 vs 800 tied final gives 992 and 808, direct or after disabling tiebreaks')
}
sqlite.close()
