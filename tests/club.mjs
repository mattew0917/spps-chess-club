// Run with node 24. Exercise the actual API against SQLite and a deterministic public archive.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { schema } from '../server/schema.ts'
import { clubApi } from '../server/club.ts'
import handler, { verifyUser } from '../server/index.ts'
import { generateKeyPair, SignJWT } from 'jose'
import { Chess } from 'chess.js'
import { tournamentRatings } from '../server/elo.ts'
import { examples } from '../lib/examples.ts'
import { standings, display, rating } from '../lib/club.ts'
import { treeFor, addMove, exportStudy, pathFor, sheet, explain, assess } from '../lib/review.ts'
import { ideaFor } from '../lib/review.ts'
import { bookEntries, bookFor } from '../lib/book.ts'
import { encodeBoard, policyIndex, predictions, sample } from '../lib/maia.ts'
import { parseRecord } from '../lib/notation.ts'
import { bracket, drawSlots, maxPlayers, gameLimit, series, revised } from '../lib/tournaments.ts'
import { runInNewContext } from 'node:vm'
const sqlite = new DatabaseSync(':memory:')
// Simulate the existing club database, whose original grade constraint was wider.
sqlite.exec(`CREATE TABLE grades (
  player INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  grade INTEGER NOT NULL CHECK(grade BETWEEN 1 AND 12)
)`)
sqlite.exec(schema)
function query(sql, params = []) {
  const statement = sqlite.prepare(sql)
  return {
    bind: (...args) => query(sql, args),
    run: () => statement.run(...params),
    all: () => ({ results: statement.all(...params) }),
    first: () => statement.get(...params),
  }
}
const db = { prepare: query, batch: (arr) => arr.map((q) => q.all()) }
let mail = {}
let identity = 'admin'
const base = 'https://example.org'
let now = Date.UTC(2026, 11, 12, 12, 0, 0)
let fixture = {}
const fakeFetch = async (url) => {
  const [, user, route] = url.match(/player\/([\w-]+)(.*)$/)
  const data =
    route === '/games/archives'
      ? { archives: ['.../2026/12'] }
      : route === '/stats'
        ? { chess_rapid: { record: { win: 8888 }, last: { rating: user === 'one' ? 500 : 2000 } } }
        : route === ''
          ? { username: user }
          : { games: fixture[user] || [] }
  return Response.json(data)
}
const clock = Date.now
const originalFetch = globalThis.fetch
globalThis.fetch = fakeFetch
Date.now = () => now
async function call(body, code = 200, suffix = '') {
  const request = new Request(
    base + '/api/club' + suffix,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: base },
          body: JSON.stringify(body),
        }
      : {},
  )
  const res = await clubApi(request, db, identity, 'admin', mail)
  const data = await res.json()
  assert.equal(res.status, code, data.error)
  return data
}
const assignments = {
  action: 'create',
  title: 'Rapid play',
  target: 3,
  mode: 'rapid',
  due: now + 86400000,
}
identity = 'first-visitor'
assert.equal((await call()).guest, true)
await call(assignments, 403)
identity = 'admin'
assert.equal((await call()).needsGrade, true)
for (const grade of [1, 8, 9.5, '10', 13]) await call({ action: 'grade', grade }, 400)
for (const grade of [9, 10, 11, 12]) {
  const club = await call({ action: 'grade', grade })
  assert.equal(club.players[0].grade, grade)
}
const owner = await call({ action: 'grade', grade: 11 })
assert.equal(owner.players[0].admin, 1)
const stale = (await call({ action: 'invite' })).code
const valid = (await call({ action: 'invite' })).code
assert.notEqual(stale, valid)
assert.ok(!(await call()).code)
assert.ok(!JSON.stringify(query('SELECT * FROM invites').all()).includes(valid))
assert.equal((await call(assignments)).sample, false)
await call({ action: 'connect', handle: 'one' })
identity = 'member'
const guest = await call()
assert.equal(guest.guest, true)
assert.equal(guest.tasks.length, 0)
assert.equal(guest.management, undefined)
for (const action of ['invite', 'sync', 'connect', 'older', 'create', 'membership', 'disconnect'])
  await call({ action, admin: 1 }, 403)
await call({ action: 'join', code: stale, grade: 10 }, 400)
await call({ action: 'join', code: valid }, 400)
await call({ action: 'join', code: valid, grade: 8 }, 400)
assert.equal((await call()).guest, true)
const member = await call({ action: 'join', code: valid.toLowerCase(), grade: 10, admin: true })
assert.equal(member.management, undefined)
await call({ action: 'invite' }, 403)
assert.equal(member.players.find((p) => p.id === member.self).admin, 0)
await call(assignments, 403)
await call({ action: 'delete', id: 1 }, 403)
await call({ action: 'connect', handle: 'one' }, 400)
now += 30000
await call({ action: 'connect', handle: 'two' })
query('UPDATE grades SET grade=8 WHERE player=?').bind(member.self).run()
assert.equal((await call()).needsGrade, true)
await call(null, 403, '?tournaments=1')
identity = 'admin'
assert.equal((await call()).players.find((p) => p.id === member.self).grade, null)
identity = 'member'
const corrected = await call({ action: 'grade', grade: 9 })
assert.equal(corrected.players.find((p) => p.id === member.self).grade, 9)
console.log('PASS G9–G12 grade choices, invitation validation and correction of older grades')
// Existing players have no profile rows when a deployed club upgrades.
sqlite.exec(schema)
const profile = {
  action: 'profile',
  grade: 10,
  nickname: '  Endgame fan  ',
  bio: 'Rooks on the seventh',
  avatar: 'rook',
  favorite: 'scotch',
}
await call({ ...profile, owner: owner.self }, 400)
await call({ ...profile, bio: 'y'.repeat(181) }, 400)
await call({ ...profile, nickname: 'x'.repeat(29) }, 400)
await call({ ...profile, avatar: 'unknown' }, 400)
await call({ ...profile, favorite: 'invalid' }, 400)
const edit = await call({ ...profile, handle: 'other', admin: true, ratings: { all: { elo: 3900 } } })
const edited = edit.players.find((p) => p.id === member.self)
assert.equal(edited.nickname, 'Endgame fan')
assert.equal(edited.handle, 'two')
assert.equal(edited.admin, 0)
assert.deepEqual(edited.ratings, {})
assert.equal(edited.favorite, 'scotch')
assert.equal(edited.avatar, 'rook')
assert.equal(edit.players.find((p) => p.id === owner.self).nickname, null)
identity = 'visitor'
for (const action of ['profile', 'retry-feedback', 'feedback', 'test-email']) await call({ action }, 403)
await call(null, 403, '?inbox=1')
const publicRow = (await call()).players.find((p) => p.id === member.self)
for (const key of ['nickname', 'grade', 'bio', 'avatar', 'favorite']) assert.ok(!(key in publicRow))
identity = 'admin'
assert.equal((await call()).players.find((p) => p.id === member.self).bio, profile.bio)
identity = 'member'
// Solid navy, 256 x 256 baseline JPEG. Add an application marker to test metadata removal.
const sampleJpeg =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAEAAQADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAQH/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AmgBpKQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB/9k='
const raw = atob(sampleJpeg)
const photo = btoa(raw.slice(0, 2) + '\xff\xe1\x00\x09private' + raw.slice(2))
const upload = { ...profile, photo, avatar: 'photo' }
const photoPath = (version) => '?photo=' + member.self + '&version=' + version
await call({ ...upload, owner: owner.self }, 400)
await call({ ...upload, photo: undefined }, 400)
for (const bad of [
  null,
  'data:image/jpeg;base64,abc',
  btoa('<svg/>'),
  btoa(raw.slice(0, -3)),
  btoa(raw + 'extra'),
  btoa(raw.replace('\xff\xc0\x00\x11\x08\x01', '\xff\xc0\x00\x11\x08\x03')),
  'A'.repeat(131076),
])
  await call({ ...upload, photo: bad }, 400)
const uploaded = await call(upload)
const portrait = uploaded.players.find((p) => p.id === member.self)
assert.equal(portrait.avatar, 'photo')
assert.ok(portrait.photo)
assert.ok(!JSON.stringify(uploaded).includes(photo))
const savedImage = await call(null, 200, photoPath(portrait.photo))
assert.ok(atob(savedImage.jpeg).startsWith('\xff\xd8\xff\xdb'))
assert.ok(!atob(savedImage.jpeg).includes('private'))
await call({ ...upload, photo: undefined, previousPhoto: portrait.photo, bio: 'new bio' })
assert.deepEqual(await call(null, 200, photoPath(portrait.photo)), savedImage)
identity = 'visitor'
await call(null, 403, photoPath(portrait.photo))
await call(upload, 403)
assert.ok(!JSON.stringify(await call()).includes(portrait.photo))
identity = 'admin'
await call({ ...upload, owner: 99999 }, 400)
const managed = await call({
  ...upload,
  owner: member.self,
  previousPhoto: portrait.photo,
  nickname: 'Edited by admin',
  grade: 11,
  admin: 1,
  handle: 'other',
})
const changed = managed.players.find((p) => p.id === member.self)
assert.notEqual(changed.photo, portrait.photo)
assert.equal(changed.nickname, 'Edited by admin')
assert.equal(changed.grade, 11)
assert.equal(changed.admin, 0)
assert.equal(changed.handle, 'two')
assert.equal(managed.players.find((p) => p.id === owner.self).nickname, null)
await call(null, 404, photoPath(portrait.photo))
identity = 'member'
await call({ ...profile, previousPhoto: portrait.photo }, 409)
await call(null, 200, photoPath(changed.photo))
const reset = await call({ ...profile, nickname: ' ', bio: '', avatar: 'initials', favorite: '' })
assert.equal(reset.players.find((p) => p.id === member.self).nickname, null)
await call(null, 404, photoPath(changed.photo))
assert.equal(query('SELECT COUNT(*) as n FROM profile_photos').first().n, 0)
console.log(
  'PASS private member photos, metadata stripping, invalid images, admin edits, replacement, preservation and deletion',
)
console.log(
  'PASS profile edits, field validation, clearing, guest privacy, membership and score protection',
)

// A new grade or tournament result invalidates the lightweight client check.
const newProfile = { ...profile, nickname: 'John', grade: 10 }
identity = 'member'
const versionBefore = (await call()).revision
assert.deepEqual(await call(null, 200, '?since=' + versionBefore), { unchanged: true })
await call({ ...newProfile, grade: '10' }, 400)
await call({ ...newProfile, grade: 0 }, 400)
await call({ ...newProfile, grade: 8 }, 400)
await call(newProfile)
identity = 'admin'
const fresh = await call(null, 200, '?since=' + versionBefore)
assert.notEqual(fresh.revision, versionBefore)
const john = fresh.players.find((p) => p.id === member.self)
assert.equal(display(john), 'John (G10)')
assert.equal(rating(john), 'Rapid 2000')
assert.equal(rating({ blitz: 999, bullet: 1000 }), 'Blitz 999')
assert.equal(rating({ daily: 1010 }), 'Daily 1010')
assert.equal(rating({ rapid: 999 }, 'blitz'), 'Unrated')
// Recorded brackets from before the Elo rollout use the same serialized format.
const drawRow = (slots, winners, guest = 0, mode = 'rapid') => ({
  mode,
  data: JSON.stringify({
    slots,
    winners,
    entrants: slots.filter(Boolean).map((id) => (id === guest ? { id, alias: 'Guest' } : { id })),
  }),
})
const byeDraw = drawRow([1, 2, 3, null], { '0-0': 1, '1-0': 3 })
const firstRoundOnly = drawRow([1, 2, 3, null], { '0-0': 1 })
assert.equal(tournamentRatings([firstRoundOnly]).size, 0)
const three = tournamentRatings([byeDraw])
assert.deepEqual(three.get(3).all, { elo: 1017, games: 1, change: 17 })
assert.deepEqual(three.get(1).all, { elo: 999, games: 2, change: -17 })
assert.equal(three.get(2).all.elo, 984)
const withGuest = tournamentRatings([drawRow([1, 2, 3, null], { '0-0': 1, '1-0': 3 }, 3)])
assert.equal(withGuest.has(3), false)
assert.equal(withGuest.get(1).all.elo, 1016)
assert.equal(withGuest.get(2).all.elo, 984)
const mixed = tournamentRatings([
  drawRow([1, 2], { '0-0': 1 }),
  drawRow([1, 2], { '0-0': 1 }, 0, 'bullet'),
])
assert.deepEqual(mixed.get(1).all, { elo: 1031, games: 2, change: 15 })
assert.equal(mixed.get(1).rapid.elo, 1016)
assert.equal(mixed.get(1).bullet.elo, 1016)
assert.equal(mixed.get(2).all.elo, 969)
const tied = [1, 2, 3, 4].map((id) => ({
  id,
  handle: null,
  ratings: id === 4 ? {} : mixed.get(id === 3 ? 2 : 1),
}))
assert.deepEqual(
  standings(tied).map((row) => row.rank),
  [1, 1, 3, null],
)
console.log(
  'PASS Elo math, upset weights, mixed formats, unranked accounts, ties, byes and guest exclusions',
)
for (let n = 2; n <= maxPlayers; n++) {
  const entrants = Array.from({ length: n }, (_, i) => ({ id: i + 1 }))
  const slots = drawSlots(entrants)
  assert.equal(new Set(slots.filter(Boolean)).size, n)
  const draw = { entrants, slots, winners: {} }
  const rounds = bracket(draw)
  assert.equal(rounds[0].filter((m) => m.bye).length, slots.length - n)
  assert.equal(rounds.flat().filter((m) => m.bye).length, slots.length - n)
  for (let r = 0; r < rounds.length; r++)
    for (const m of bracket(draw)[r]) {
      if (!m.bye) {
        assert.ok(m.a && m.b)
        draw.winners[m.key] = m.a
      }
    }
  assert.equal(Object.keys(draw.winners).length, n - 1)
  assert.ok(bracket(draw).at(-1)[0].winner)
}
const createEvent = {
  action: 'tournament',
  op: 'create',
  title: 'Winter cup',
  mode: 'rapid',
  selected: [owner.self, member.self],
}
await call({ ...createEvent, selected: [owner.self, owner.self] }, 400)
await call({ ...createEvent, selected: [owner.self, 123456] }, 400)
const direct = (await call(createEvent)).tournament
assert.equal(direct.status, 'live')
assert.equal(direct.slots.length, 2)
const closed = (await call({ ...createEvent, signup: true, selected: [] })).tournament
const open = (await call({ ...createEvent, signup: true, guests: true })).tournament
const tour = (op, t, extra = {}) => ({
  action: 'tournament',
  op,
  id: t.id,
  version: t.version,
  ...extra,
})
identity = 'visitor'
const readEvents = () => call(null, 200, '?tournaments=1')
assert.ok(!JSON.stringify(await readEvents()).includes('John'))
await call(createEvent, 403)
await call(tour('enter', closed, { guests: true, alias: 'Guest' }), 403)
await call(tour('enter', open), 400)
const accepted = await call(tour('enter', open, { alias: 'Sage', player: owner.self }))
assert.ok(accepted.viewer && accepted.viewer !== owner.self)
assert.equal(accepted.tournament.entrants.at(-1).id, accepted.viewer)
assert.equal((await call()).guest, true)
await call(tour('enter', open, { alias: 'Spare' }), 400)
await call(tour('result', open), 403)
await call(tour('leave', open, { player: owner.self }))
await call(tour('enter', open, { alias: 'Sage' }))
identity = 'visitor-two'
await call(tour('enter', open, { alias: 'sage' }), 400)
const latest = (await call(tour('enter', open, { alias: 'Olive' }))).tournament
identity = 'member'
await call(createEvent, 403)
await call(tour('start', latest), 403)
await call(tour('result', direct, { match: '0-0', winner: member.self }), 403)
await call(tour('enter', closed))
identity = 'admin'
await call(tour('start', open), 409)
let event = (await call(tour('start', latest))).tournament
const matchResult = async (match, winner) => {
  event = (await call(tour('result', event, { match, winner }))).tournament
}
const [first, second] = bracket(event)[0]
await call(tour('result', event, { match: first.key, winner: second.a }), 400)
await call(tour('result', event, { match: '1-0', winner: first.a }), 400)
await matchResult(first.key, first.a)
await matchResult(second.key, second.b)
assert.ok((await call()).players.every((p) => !p.ratings.all))
await matchResult('1-0', first.a)
assert.equal(event.status, 'finished')
assert.equal((await readEvents()).tournaments.find((t) => t.id === event.id).status, 'finished')
await matchResult(first.key, first.b)
assert.equal(event.status, 'live')
assert.equal(event.finished, null)
assert.ok((await call()).players.every((p) => !p.ratings.all))
assert.equal(bracket(event)[1][0].winner, null)
assert.equal(bracket(event)[0][1].winner, second.b)
await matchResult('1-0', second.b)
await matchResult('1-0', first.b)
assert.equal(bracket(event)[1][0].winner, first.b)
await matchResult('1-0', null)
const cancelled = (await call(tour('cancel', event))).tournament
assert.equal(cancelled.status, 'cancelled')

// Keep the only member-vs-member game in a semifinal regardless of random seeding.
// A guest winning the final must release that result without rating the final itself.
const seeded = drawRow([owner.self, member.self, accepted.viewer, null], {}, accepted.viewer)
const pending = query(
  "INSERT INTO tournaments(title,mode,guests,status,created,data) VALUES('Guest final','rapid',1,'live',?,?) RETURNING id,version",
)
  .bind(now, seeded.data)
  .first()
const semifinal = (await call(tour('result', pending, { match: '0-0', winner: owner.self }))).tournament
assert.ok((await call()).players.every((p) => !p.ratings.all))
const guestFinal = (await call(tour('result', semifinal, { match: '1-0', winner: accepted.viewer })))
  .tournament
assert.deepEqual(
  standings((await call()).players).map((r) => [r.p.id, r.elo, r.games]),
  [
    [owner.self, 1016, 1],
    [member.self, 984, 1],
  ],
)
const reopened = (await call(tour('result', guestFinal, { match: '0-0', winner: member.self })))
  .tournament
assert.ok((await call()).players.every((p) => !p.ratings.all))
const abandoned = (await call(tour('cancel', reopened))).tournament
assert.ok((await call()).players.every((p) => !p.ratings.all))
await call(tour('delete', abandoned))
console.log('PASS member semifinal counts only after a guest final and is reversed on reopening')

{
  for (const lengths of [[0], [1, 3.5], [16], ['3'], [1, 1, 1, 1, 1, 1, 1]])
    await call({ ...createEvent, lengths }, 400)
  const multi = {
    slots: [1, 2, 3, 4],
    lengths: [3, 5],
    entrants: [1, 2, 3, 4].map((id) => ({ id })),
    winners: { '0-0': 1, '0-1': 3 },
    scores: { '0-0': [1, 1, 1], '0-1': [3, 3, 3], '1-0': [3] },
  }
  assert.equal(gameLimit(multi, '0-0'), 5)
  assert.equal(gameLimit(multi, '1-0'), 3)
  const [s1] = bracket(multi)[0]
  assert.deepEqual(revised(multi, s1, 1, 2).removed, ['1-0.0'])
  assert.equal(series(multi, s1, [1, 1, 0, 0]).winner, 1)
  assert.equal(series(multi, s1, [1, 1, 0, 2, 2]).winner, null)
  const create = async () => (await call({ ...createEvent, lengths: [3] })).tournament
  let t = await create()
  const a = t.slots[0],
    b = t.slots[1]
  const post = (index, winner, extra = {}) =>
    tour('result', t, { match: '0-0', index, winner, ...extra })
  const score = async (...args) => {
    t = (await call(post(...args))).tournament
  }
  const getRecord = (index, status = 200) =>
    call(null, status, '?tournaments=' + t.id + '&record=0-0.' + index + '&version=' + t.version)
  const PGN =
    '[White "Private surname"]\n[Black "Private student"]\n[Site "Private school"]\n\n1. e4 {private} c5 2. Nf3 1-0'
  await call(post(1, a), 400)
  await call(post(0, a, { white: b, pgn: PGN }), 400)
  await call(post(0, a, { white: a, pgn: '1. e5' }), 400)
  await score(0, a, { white: a, pgn: PGN })
  assert.equal(t.status, 'live')
  assert.doesNotMatch(
    query('SELECT data FROM tournaments WHERE id=?').bind(t.id).first().data,
    /private/i,
  )
  assert.doesNotMatch(JSON.stringify(await readEvents()), /Nf3/)
  identity = 'visitor'
  await getRecord(0, 403)
  await call(post(1, a), 403)
  identity = 'admin'
  assert.match((await getRecord(0)).pgn, /Nf3/)
  await score(1, a)
  assert.equal(t.status, 'finished')
  await call(post(2, a), 400)
  assert.deepEqual(
    standings((await call()).players).map((r) => [r.elo, r.games]),
    [
      [1031, 2],
      [969, 2],
    ],
  )
  const timestamp = t.finished
  await score(1, a, { white: a, pgn: '1. d4 Nf6 1-0' })
  assert.equal(t.finished, timestamp)
  for (identity of ['member', 'visitor']) {
    assert.match((await getRecord(1)).pgn, /Nf6/)
    assert.doesNotMatch((await getRecord(0)).pgn, /private/i)
    await call(post(1, a, { pgn: null }), 403)
  }
  identity = 'admin'
  await score(1, 0, { pgn: null })
  assert.equal(t.status, 'live')
  assert.ok((await call()).players.every((p) => !p.ratings.all))
  await getRecord(1, 400)
  await score(2, b)
  assert.equal(t.status, 'live')
  await score(3, 0, { white: b, pgn: '1. Nf3 Nf6 1/2-1/2' })
  assert.equal(t.status, 'live')
  await score(4, a)
  assert.equal(t.status, 'finished')
  assert.deepEqual(
    standings((await call()).players).map((r) => [r.elo, r.games]),
    [
      [1014, 5],
      [986, 5],
    ],
  )
  const record = (who) => call(null, 200, '?player=' + who + '&source=club')
  assert.deepEqual((await record(a)).opponents, [{ opponent: b, wins: 2, draws: 2, losses: 1 }])
  assert.deepEqual((await record(b)).opponents, [{ opponent: a, wins: 1, draws: 2, losses: 2 }])
  const page = await record(b)
  assert.equal(page.games.length, 5)
  assert.equal(page.games[1].ref, '0-0.3')
  assert.equal(page.games[1].white, b)
  assert.equal(page.games[1].result, 'Draw')
  assert.equal(page.games[1].event, t.id)
  assert.equal(page.games[1].version, t.version)
  assert.doesNotMatch(JSON.stringify(page), /private|Nf3|pgn/i)
  await score(1, a)
  assert.deepEqual((await record(b)).opponents, [{ opponent: a, wins: 0, draws: 0, losses: 2 }])
  assert.deepEqual(t.scores['0-0'], [a, a])
  await getRecord(3, 400)
  await call(tour('delete', t))
  await getRecord(0, 400)
  assert.deepEqual((await record(a)).opponents, [])
  console.log(
    'PASS member profiles count individual games, draws, PGN links, corrections and tournament deletion',
  )
  assert.ok((await call()).players.every((p) => !p.ratings.all))
  console.log(
    'PASS best-of scoring, per-round rules, draws and tiebreaks, each game rated, admin PGN uploads, history privacy, downstream cleanup',
  )
}
{
  const start = new Chess().fen()
  let tree = treeFor(start, ['e4', 'e5', 'Nf3', 'Nc6'])
  const add = (parent, san) => {
    const next = addMove(tree, parent, new Chess(tree[parent].fen).move(san))
    tree = next.tree
    return next.id
  }
  const sicilian = add(1, 'c5')
  const knight = add(sicilian, 'Nf3')
  const other = add(sicilian, 'Nc3')
  add(other, 'Nc6')
  assert.equal(add(1, 'c5'), sicilian)
  assert.deepEqual(pathFor(tree, 0), [0, 1, 2, 3, 4])
  assert.deepEqual(pathFor(tree, knight), [0, 1, sicilian, knight])
  assert.ok(sheet(tree).some((row) => row.level === 2 && row.white === other))
  const pgn = exportStudy(tree, 'White', 'Black')
  assert.match(pgn, /\(1\.\.\. c5 2\. Nf3 \(2\. Nc3 Nc6\)\)/)
  const saved = new Chess()
  saved.loadPgn(pgn)
  assert.deepEqual(saved.history(), ['e4', 'e5', 'Nf3', 'Nc6'])
  assert.deepEqual(treeFor(start, saved.history(), pgn), tree)
  const black = start.replace(' w ', ' b ').replace('0 1', '0 38')
  const blackTree = treeFor(black, ['e5', 'e4'])
  assert.equal(sheet(blackTree)[0].number, 38)
  assert.equal(parseRecord(exportStudy(blackTree, 'A', 'B')).body, '38... e5 39. e4')
  const pre = new Chess()
  pre.move('f3')
  pre.move('e5')
  const before = { fen: pre.fen(), value: -60, variation: ['e4'] }
  pre.move('g4')
  const after = { fen: pre.fen(), value: -10000, mate: -1, variation: ['Qh4#'] }
  const lesson = explain(before, after, 'g4')
  assert.equal(lesson.grade, 'blunder')
  assert.match(lesson.text, /Qh4#/)
  assert.match(lesson.detail, /h4–g3–f2–e1/)
  assert.match(lesson.detail, /g3 blocks/)
  assert.equal(assess(after, { value: -10000 }, 'Qh4#'), 'best')
  assert.equal(assess({ ...after, value: 0 }, { value: 350 }, 'Be7'), 'blunder')
  assert.match(
    explain({ fen: start, value: 24, variation: ['e4'] }, { value: 24, variation: ['e5'] }, 'e4').text,
    /center/,
  )
  console.log(
    'PASS sibling and nested variations, PGN round trip, black start, both sides graded, mate and center explanations',
  )
}
{
  const start = new Chess().fen()
  for (const move of ['e4', 'd4', 'Nf3', 'c4']) assert.ok(bookEntries(treeFor(start, [move]))[1])
  const italian = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']
  const main = treeFor(start, italian)
  const side = addMove(main, 1, new Chess(main[1].fen).move('c5'))
  const entries = bookEntries(side.tree)
  assert.equal(entries[5].id, 'italian')
  assert.match(entries[side.id].name, /Sicilian/)
  assert.equal(bookFor(italian).id, 'italian')
  assert.equal(bookEntries(treeFor(start, ['f3', 'e5', 'g4']))[3], undefined)
  assert.equal(bookEntries(treeFor(main[1].fen, ['e5']))[1], undefined)
  assert.match(ideaFor(start, 'e4'), /opens a line/)
  assert.match(ideaFor(main[3].fen, 'Nc6'), /defender.*e5/)

  const fen = main[1].fen
  const board = encodeBoard(fen)
  assert.equal(board.length, 768)
  assert.equal(
    board.reduce((a, b) => a + b),
    32,
  )
  assert.equal(board[12 * 12], 1) // Black's e7 pawn
  assert.equal(board[36 * 12 + 6], 1) // White's e4 pawn
  const index = policyIndex(new Chess(fen).move('e5'))
  assert.equal(index, 12 * 64 + 28)
  assert.equal(index, policyIndex(new Chess().move('e4')))
  assert.equal(policyIndex(new Chess('7k/P7/8/8/8/8/8/7K w - - 0 1').move('a8=N')), 4099)
  assert.equal(policyIndex(new Chess('7k/8/8/8/8/8/p7/1R5K b - - 0 1').move('axb1=Q')), 4100)
  const logits = new Float32Array(4352)
  logits[0] = 500 // ignore illegal a1-a1, even with the highest score
  logits[index] = 5
  const policy = predictions(fen, logits)
  assert.equal(policy.length, 20)
  assert.equal(policy[0].san, 'e5')
  assert.ok(Math.abs(policy.reduce((t, m) => t + m.p, 0) - 1) < 1e-6)
  assert.equal(sample(policy, 0.2), 'e5')
  assert.equal(sample(policy, 0.999), policy.at(-1).san)
  assert.throws(() => predictions(fen, new Float32Array(32)))
  console.log(
    'PASS book branches, opening ideas, Maia orientation, promotion mapping, legal mask and sampling',
  )
}
await call(tour('delete', direct), 400)
await call(tour('delete', latest), 409)
const signup = (await readEvents()).tournaments.find((t) => t.id === closed.id)
await call(tour('delete', signup), 400)
const finished = (await call(tour('result', direct, { match: '0-0', winner: direct.slots[0] })))
  .tournament
const originalRanks = standings((await call()).players)
assert.deepEqual(
  originalRanks.map((r) => [r.p.id, r.elo, r.games]),
  [
    [direct.slots[0], 1016, 1],
    [direct.slots[1], 984, 1],
  ],
)
identity = 'visitor'
assert.deepEqual(
  standings((await call()).players).map((r) => r.elo),
  [1016, 984],
)
await call(tour('delete', cancelled, { admin: true }), 403)
identity = 'member'
await call(tour('delete', finished), 403)
identity = 'admin'
const correctedFinal = (await call(tour('result', finished, { match: '0-0', winner: direct.slots[1] })))
  .tournament
await call(tour('delete', finished), 409)
const beforeDeletion = await call()
assert.deepEqual(
  standings(beforeDeletion.players).map((r) => [r.p.id, r.elo]),
  [
    [direct.slots[1], 1016],
    [direct.slots[0], 984],
  ],
)
assert.equal((await call(tour('delete', correctedFinal))).deleted, direct.id)
assert.notEqual(
  (await call(null, 200, '?since=' + beforeDeletion.revision)).revision,
  beforeDeletion.revision,
)
const remainingEvents = (await readEvents()).tournaments
assert.ok(!remainingEvents.some((t) => t.id === direct.id))
assert.deepEqual(
  remainingEvents.find((t) => t.id === cancelled.id),
  cancelled,
)
assert.deepEqual(
  remainingEvents.find((t) => t.id === signup.id),
  signup,
)
assert.deepEqual((await call()).games, beforeDeletion.games)
await call(tour('delete', correctedFinal), 400)
assert.deepEqual(
  (await call()).players.map((p) => p.ratings),
  fresh.players.map((p) => p.ratings),
)
console.log(
  'PASS grades and updates, rating order, random draws for 2–64, guest and member access, signup, winner corrections, history and Elo recalculation',
)

// The configured owner delegates privileges independently of the original unique owner index.
const grant = { action: 'role', id: member.self, role: 'admin' }
const revoke = { ...grant, role: 'member' }
const pageEdit = {
  action: 'about',
  version: 0,
  title: 'Our chess club',
  intro: 'Welcome to SPPS',
  body: 'A new line.\nA new game.',
}
assert.equal((await call()).owner, true)
await call({ ...grant, id: owner.self }, 400)
await call({ ...grant, role: 'owner' }, 400)
await call({ ...grant, id: accepted.viewer }, 400)
identity = 'first-visitor'
await call(grant, 403)
await call(pageEdit, 403)
identity = 'member'
await call(grant, 403)
await call(pageEdit, 403)
const priorRole = await call()
identity = 'admin'
const granted = await call(grant)
assert.equal(granted.management.find((row) => row.id === member.self).role, 'admin')
await call(grant, 400)
await call({ action: 'membership', id: member.self, decision: 'suspend' }, 400)
identity = 'member'
const elevated = await call(null, 200, '?since=' + priorRole.revision)
assert.equal(elevated.players.find((p) => p.id === member.self).admin, 1)
assert.equal(elevated.owner, false)
const delegated = await call({ ...upload, owner: owner.self, grade: 11, nickname: 'Club owner' })
assert.equal(delegated.players.find((p) => p.id === owner.self).avatar, 'photo')
await call({
  ...profile,
  owner: owner.self,
  grade: 11,
  nickname: '',
  bio: '',
  favorite: '',
  avatar: 'initials',
})
assert.equal(elevated.management.find((row) => row.id === owner.self).role, 'owner')
assert.equal((await call()).players.find((p) => p.id === owner.self).admin, 1)
await call({ ...grant, id: owner.self, role: 'member' }, 403)
await call(revoke, 403)
await call({ action: 'membership', id: owner.self, decision: 'suspend' }, 400)
await call(null, 403, '?inbox=1')
await call({ action: 'retry-feedback', id: 1 }, 403)
await call({ action: 'test-email' }, 403)
await call({ ...pageEdit, title: ' ' }, 400)
await call({ ...pageEdit, body: 'x'.repeat(4001) }, 400)
const savedPage = await call(pageEdit)
assert.equal(savedPage.about.body, pageEdit.body)
assert.equal(savedPage.about.version, 1)
await call({ ...pageEdit, body: 'old tab' }, 409)
assert.equal((await call(tour('delete', cancelled))).deleted, cancelled.id)
assert.ok(!(await readEvents()).tournaments.some((t) => t.id === cancelled.id))
console.log(
  'PASS owner and delegated admin history deletion, role and event restrictions, stale updates, refresh and unaffected games',
)
const adminDraw = await call({ ...createEvent, signup: true })
assert.equal(adminDraw.tournament.status, 'open')
identity = 'first-visitor'
assert.deepEqual((await call()).about, savedPage.about)
identity = 'admin'
assert.equal((await call()).about.body, pageEdit.body)
const changedPage = await call({ ...pageEdit, version: 1, title: 'SPPS Chess Club' })
assert.equal(changedPage.about.version, 2)
const removed = await call(revoke)
assert.equal(removed.management.find((row) => row.id === member.self).role, 'member')
identity = 'member'
const demoted = await call(null, 200, '?since=' + savedPage.revision)
assert.equal(demoted.management, undefined)
assert.equal(demoted.players.find((p) => p.id === member.self).admin, 0)
await call({ ...pageEdit, version: 2 }, 403)
await call(createEvent, 403)
await call({ action: 'invite' }, 403)
console.log(
  'PASS owner-only role delegation and feedback, read-only guests, About Us edits, edit conflicts and admin removal',
)

const note = {
  action: 'feedback',
  category: 'Suggestion',
  message: 'Can we practice the Scotch?',
  to: 'unwanted@example.net',
}
await call({ ...note, message: '   ' }, 400)
await call({ ...note, category: 'bad' }, 400)
await call({ ...note, message: 'a'.repeat(2001) }, 400)
await call(null, 403, '?inbox=1')
await call({ action: 'retry-feedback', id: 1 }, 403)
await call({ action: 'test-email' }, 403)
assert.equal((await call(note)).emailed, false)
await call(note, 429)
assert.ok(!JSON.stringify(await call()).includes(note.message))
identity = 'admin'
let box = await call(null, 200, '?inbox=1')
assert.equal(box.configured, false)
await call({ action: 'test-email' }, 400)
assert.equal(box.entries.length, 1)
assert.equal(box.entries[0].author, member.self)
assert.equal(box.entries[0].handle, 'two')
assert.equal(box.entries[0].message, note.message)
assert.equal(box.entries[0].sent, null)
const sent = []
mail = { ADMIN_EMAIL: 'admin@example.org', RESEND_API_KEY: 'dummy', FEEDBACK_FROM: 'club@example.org' }
let fail = true
globalThis.fetch = async (url, init) => {
  sent.push({ url, headers: init.headers, data: JSON.parse(init.body) })
  return fail
    ? Response.json({ error: 'provider unavailable' }, { status: 503 })
    : Response.json({ id: 'testmail' })
}
const retry = { action: 'retry-feedback', id: box.entries[0].id }
assert.deepEqual(await call(retry), { emailed: false })
fail = false
assert.deepEqual(await call(retry), { emailed: true })
assert.deepEqual(await call(retry), { emailed: true })
assert.equal(sent.length, 2)
assert.deepEqual(sent[0], sent[1])
assert.equal(sent[0].url, 'https://api.resend.com/emails')
assert.deepEqual(sent[0].data.to, ['admin@example.org'])
assert.ok(sent[0].data.text.endsWith(note.message))
assert.ok(sent[0].headers['Idempotency-Key'])
assert.equal((await call(null, 200, '?inbox=1')).entries[0].sent, now)
identity = 'member'
const baseline = now
for (let i = 0; i < 4; i++) {
  now += 60001
  assert.deepEqual(await call(note), { emailed: true })
}
now += 60001
await call(note, 429)
assert.equal(sent.length, 6)
identity = 'admin'
const received = await call(null, 200, '?inbox=1')
assert.equal(received.entries[0].provider_id, 'testmail')
assert.equal(received.recipient, 'a•••n@example.org')
assert.ok(!JSON.stringify(received).includes(mail.ADMIN_EMAIL))
assert.ok(!JSON.stringify(received).includes(mail.RESEND_API_KEY))
const testMail = await call({
  action: 'test-email',
  to: 'attacker@example.com',
  subject: 'Ignored',
  message: 'Ignored',
})
assert.equal(testMail.providerId, 'testmail')
assert.equal(testMail.subject, sent[6].data.subject)
assert.match(testMail.subject, /^SPPS Chess Club · Email test [a-f0-9]{8}$/)
assert.deepEqual(sent[6].data.to, [mail.ADMIN_EMAIL])
assert.ok(!sent[6].data.text.includes('Ignored'))
assert.ok(!sent[6].data.text.includes(note.message))
await call({ action: 'test-email' }, 400)
assert.equal(sent.length, 7)
now += 60001
globalThis.fetch = async () =>
  Response.json(
    {
      name: 'validation_error',
      message: 'You can only send testing emails to your own email address admin@example.org',
    },
    { status: 403 },
  )
const failedTest = await call({ action: 'test-email' }, 400)
assert.match(failedTest.error, /default sender/)
assert.ok(!failedTest.error.includes(mail.ADMIN_EMAIL))
assert.equal((await call(null, 200, '?inbox=1')).entries.length, received.entries.length)
console.log(
  'PASS admin-only email test, private receipt, rate limit, sanitized errors and fixed recipient',
)
identity = 'member'
now = baseline
mail = {}
globalThis.fetch = fakeFetch
console.log(
  'PASS feedback inbox access, failed delivery, fixed recipient, retry, duplicate prevention and limits',
)
const game = (uuid, user, opponent, result, seconds, time_class = 'rapid') => ({
  uuid,
  rules: 'chess',
  time_class,
  time_control: '600',
  end_time: now / 1000 + seconds,
  white: { username: user, result },
  black: {
    username: opponent,
    result: result === 'win' ? 'resigned' : result === 'agreed' ? 'agreed' : 'win',
  },
  pgn: '1. e4 e5',
})
const g1 = game('one-wins', 'one', 'Two', 'win', 1)
const g2 = game('two-wins', 'one', 'two', 'resigned', 2, 'bullet')
const g3 = game('draw', 'one', 'two', 'agreed', 3)
const g4 = game('before-joining', 'one', 'two', 'win', -10)
fixture.one = [g1, g2, g3, g4, game('outside', 'one', 'visitor', 'win', 5)]
fixture.two = [g1, g2, g3, g4]
now += 10000
let result = await call({ action: 'sync' })
assert.deepEqual(
  standings(result.players).map((p) => [p.rank, p.games, p.elo]),
  [
    [null, 0, 1000],
    [null, 0, 1000],
  ],
)
assert.equal(result.tasks[0].counts[member.self], 2)
assert.equal(result.games.filter((g) => g.club).length, 3)
identity = 'admin'
const official = (await call(createEvent)).tournament
await call(tour('result', official, { match: '0-0', winner: owner.self }))
const afterFinal = (await call()).players.map((p) => p.ratings)
for (let i = 0; i < 2; i++) {
  result = await call({ action: 'sync' })
  assert.deepEqual(
    result.players.map((p) => p.ratings),
    afterFinal,
  )
  assert.deepEqual(
    standings(result.players).map((p) => [p.rank, p.games, p.elo]),
    [
      [1, 1, 1016],
      [2, 1, 984],
    ],
  )
  assert.equal(standings(result.players, 'rapid')[0].p.handle, 'one')
  assert.ok(standings(result.players, 'bullet').every((row) => row.rank === null))
  assert.equal(result.tasks[0].counts[result.self], 4)
  assert.equal(result.games.length, 5)
}
assert.equal((await call(null, 200, '?player=' + member.self)).games.length, 4)
const chessPath = '?source=chesscom&player=' + owner.self
const clubPath = '?source=club&player=' + owner.self
const officialPage = await call(null, 200, clubPath)
assert.deepEqual(officialPage.opponents, [{ opponent: member.self, wins: 1, draws: 0, losses: 0 }])
assert.equal(officialPage.games.length, 1)
assert.equal((await call(null, 200, clubPath + '&against=9999')).games.length, 0)
const onlinePage = await call(null, 200, chessPath)
assert.equal(onlinePage.opponents.length, 2)
assert.deepEqual(onlinePage.opponents.find((r) => r.opponent.toLowerCase() === 'two').wins, 2)
assert.equal((await call(null, 200, chessPath + '&against=TWO')).games.length, 4)
for (const arg of ['&offset=-1', '&offset=1.2', '&against=']) await call(null, 400, chessPath + arg)
await call(null, 400, '?player=2&source=other')
sqlite.exec('SAVEPOINT many_games')
for (let i = 0; i < 28; i++)
  query(
    `INSERT INTO games SELECT owner,handle,?,pgn,opponent,color,mode,clock,rating,result,ended FROM games WHERE owner=? AND game_id='one-wins'`,
  )
    .bind('copy' + i, owner.self)
    .run()
const many = await call(null, 200, chessPath)
assert.equal(many.games.length, 20)
assert.equal(many.more, true)
assert.equal(many.opponents.find((r) => r.opponent.toLowerCase() === 'two').wins, 30)
assert.equal((await call(null, 200, chessPath + '&offset=20&against=two')).games.length, 12)
identity = 'visitor'
assert.equal((await call(null, 200, chessPath)).games.length, 10)
assert.deepEqual((await call(null, 200, chessPath + '&against=visitor')).games, [])
assert.deepEqual((await call(null, 200, chessPath + '&offset=10')).games, [])
sqlite.exec('ROLLBACK TO many_games; RELEASE many_games')
assert.deepEqual((await call(null, 200, clubPath)).opponents, officialPage.opponents)
console.log(
  'PASS separate tournament and synced records, case-insensitive opponent totals, pagination and guest limits',
)
const visible = await call(null, 200, '?player=' + owner.self)
assert.equal(visible.games.length, 3)
assert.ok(visible.games.every((g) => g.club === 1 && !('pgn' in g) && g.opponent !== 'visitor'))
identity = 'admin'
await call({ action: 'membership', decision: 'suspend', id: member.self })
await call(grant, 400)
await call({ ...upload, owner: member.self }, 400)
identity = 'member'
await call(null, 403)
await call(profile, 403)
await call(note, 403)
await call({ action: 'join', code: valid }, 403)
identity = 'admin'
await call({ action: 'membership', decision: 'restore', id: member.self })
await call({ action: 'revoke-invite' })
identity = 'visitor'
await call({ action: 'join', code: valid, grade: 10 }, 400)
identity = 'admin'
const expired = (await call({ action: 'invite' })).code
identity = 'visitor'
now += 31 * 86400000
await call({ action: 'join', code: expired, grade: 10 }, 400)
now -= 31 * 86400000
identity = 'admin'
{
  const single = {
    ...assignments,
    assignee: member.self,
    title: 'Private training',
    notes: 'Practice the opposition.',
  }
  for (const assignee of [0, -1, '2', {}, 90091]) await call({ ...single, assignee }, 400)
  const first = (await call(single)).tasks.find((t) => t.assignee === member.self)
  assert.ok(first)
  const change = { ...single, action: 'edit', id: first.id }
  query('UPDATE assignments SET start=? WHERE id=?')
    .bind(assignments.due - 86400000, first.id)
    .run()
  identity = 'member'
  const mine = await call()
  assert.deepEqual(mine.tasks.find((t) => t.id === first.id).counts, { [member.self]: 2 })
  await call({ ...change, assignee: null }, 403)
  identity = 'admin'
  const reassigned = await call({ ...change, assignee: owner.self })
  assert.deepEqual(reassigned.tasks.find((t) => t.id === first.id).counts, { [owner.self]: 4 })
  await call({ ...change, assignee: undefined })
  identity = 'member'
  const hidden = await call(null, 200, '?since=' + mine.revision)
  assert.equal(hidden.tasks.length, 1)
  assert.ok(!JSON.stringify(hidden).includes(single.title))
  identity = 'admin'
  await call({ ...change, assignee: null })
  identity = 'member'
  assert.equal((await call()).tasks.length, 2)
  identity = 'admin'
  await call(change)
  await call({ action: 'delete', id: first.id })
  assert.equal(query('SELECT COUNT(*) n FROM assignment_recipients').first().n, 0)
  console.log(
    'PASS individual assignments, private visibility, targeted progress, legacy edits, reassignment and removal',
  )
}
await call({ ...assignments, action: 'edit', target: 10, id: 1 })
assert.equal((await call()).tasks[0].target, 10)
assert.equal((await call({ action: 'delete', id: 1 })).tasks.length, 0)
const disconnected = await call({ action: 'disconnect' })
assert.deepEqual(
  disconnected.players.map((p) => p.ratings),
  afterFinal,
)
assert.equal(standings(disconnected.players)[0].p.handle, null)
assert.equal(standings(disconnected.players)[0].elo, 1016)
console.log(
  'PASS Chess.com imports, repeat sync, assignment credit and disconnect do not change club Elo',
)
Date.now = clock
globalThis.fetch = originalFetch
const cfg = {
  DB: db,
  FIREBASE_PROJECT_ID: 'authenticated-project',
  FIREBASE_WEB_API_KEY: 'demo',
  ADMIN_UID: 'admin',
}
const bad = await handler.fetch(new Request(base + '/api/club'), cfg)
assert.equal(bad.status, 401)
const config = await (await handler.fetch(new Request(base + '/api/config'), cfg)).json()
assert.equal(config.ADMIN_UID, undefined)
const { privateKey, publicKey } = await generateKeyPair('RS256')
async function signed(verified = true) {
  return new SignJWT({
    auth_time: Math.floor(Date.now() / 1000),
    email_verified: verified,
    email: 'example@example.invalid',
    firebase: { sign_in_provider: 'password' },
  })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer('https://securetoken.google.com/authenticated-project')
    .setSubject('member')
    .setAudience('authenticated-project')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey)
}
const resolver = async () => publicKey
assert.equal(await verifyUser(await signed(), cfg.FIREBASE_PROJECT_ID, resolver), 'member')
await assert.rejects(verifyUser(await signed(false), cfg.FIREBASE_PROJECT_ID, resolver))
await assert.rejects(verifyUser(await signed(), 'wrong-project', resolver))
console.log(
  'PASS Firebase token validation with local signing keys, guest access, admin separation, membership suspension, invite rotation, revocation and expiration',
)
const imported = {
  action: 'import',
  schema: 'spps-assignments-v1',
  assignments: [
    {
      title: 'Previous assignment',
      notes: '',
      target: 3,
      mode: 'rapid',
      start: Date.now() - 10000,
      due: Date.now() + 100000,
    },
  ],
}
assert.equal((await call(imported)).tasks.length, 1)
assert.equal((await call(imported)).tasks.length, 1)
identity = 'member'
await call(imported, 403)
console.log('PASS admin-only assignment import and duplicate prevention')
const demo = examples(Date.now())
for (const list of demo.history)
  for (const g of list) {
    const c = new Chess()
    c.loadPgn(g.pgn)
    assert.ok(c.history().length)
  }
assert.equal(demo.tasks[0].counts[1], 6)
console.log(
  'PASS roles, assignment CRUD, club matches, sync, duplicate imports, outsiders, pre-join games, draws, ties, formats, demo PGNs',
)
const location = new URL('https://example.org/engine/stockfish-18-lite-single.js')
const messages = []
await new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(Error('Stockfish timed out')), 16000)
  const worker = {
    location,
    console,
    onmessage: null,
    importScripts() {},
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    performance,
    TextDecoder,
    TextEncoder,
    Response,
    Headers,
    ReadableStream,
    WebAssembly,
    fetch: (url) =>
      Promise.resolve(
        new Response(readFileSync('public' + new URL(url).pathname), {
          headers: { 'Content-Type': 'application/wasm' },
        }),
      ),
    postMessage(msg) {
      messages.push(msg)
      setTimeout(() => {
        if (msg === 'uciok') worker.onmessage({ data: 'isready' })
        if (msg === 'readyok') {
          worker.onmessage({ data: 'position startpos moves e2e4' })
          worker.onmessage({ data: 'go depth 10' })
        }
        if (msg.startsWith('bestmove')) {
          clearTimeout(timeout)
          resolve()
        }
      }, 0)
    },
  }
  worker.self = worker
  runInNewContext(readFileSync('public' + location.pathname, 'utf8'), worker)
  worker.onmessage({ data: 'uci' })
})
assert.match(messages.join('\n'), /info depth 10.*score cp .*pv /)
assert.match(messages.at(-1), /bestmove [a-h][1-8][a-h][1-8]/)
console.log('PASS Stockfish WASM worker', messages.at(-1))
