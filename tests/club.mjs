// Run with node 24. Exercise the actual API against SQLite and a deterministic public archive.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { schema } from '../server/schema.ts'
import { clubApi } from '../server/club.ts'
import handler, { verifyUser } from '../server/index.ts'
import { generateKeyPair, SignJWT } from 'jose'
import { Chess } from 'chess.js'
import { examples } from '../lib/examples.ts'
import { standings } from '../lib/club.ts'
import { runInNewContext } from 'node:vm'
const sqlite = new DatabaseSync(':memory:')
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
let signupName = null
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
  const res = await clubApi(request, db, identity, 'admin', mail, signupName)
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
const owner = await call()
assert.equal(owner.players[0].admin, 1)
const stale = (await call({ action: 'invite' })).code
const valid = (await call({ action: 'invite' })).code
assert.notEqual(stale, valid)
assert.ok(!(await call()).code)
assert.ok(!JSON.stringify(query('SELECT * FROM invites').all()).includes(valid))
assert.equal((await call(assignments)).sample, false)
await call({ action: 'connect', handle: 'one' })
identity = 'member'
signupName = '민준 Kim'
const guest = await call()
assert.equal(guest.guest, true)
assert.equal(guest.tasks.length, 0)
assert.equal(guest.management, undefined)
for (const action of ['invite', 'sync', 'connect', 'older', 'create', 'membership', 'disconnect'])
  await call({ action, admin: 1 }, 403)
await call({ action: 'join', code: stale }, 400)
const member = await call({ action: 'join', code: valid.toLowerCase(), admin: true })
assert.equal(member.management, undefined)
assert.equal(member.players.find((p) => p.id === member.self).nickname, '민준 Kim')
assert.equal((await call()).players.find((p) => p.id === member.self).nickname, '민준 Kim')
identity = 'admin'
assert.equal((await call()).management.find((p) => p.id === member.self).nickname, '민준 Kim')
identity = 'first-visitor'
assert.ok(!JSON.stringify(await call()).includes('민준 Kim'))
identity = 'member'
await call({ action: 'invite' }, 403)
assert.equal(member.players.find((p) => p.id === member.self).admin, 0)
await call(assignments, 403)
await call({ action: 'delete', id: 1 }, 403)
await call({ action: 'connect', handle: 'one' }, 400)
now += 30000
await call({ action: 'connect', handle: 'two' })
// Existing players have no profile rows when a deployed club upgrades.
sqlite.exec(schema)
const profile = {
  action: 'profile',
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
const edit = await call({ ...profile, handle: 'other', admin: true, wins: 40 })
const edited = edit.players.find((p) => p.id === member.self)
assert.equal(edited.nickname, 'Endgame fan')
assert.equal((await call()).players.find((p) => p.id === member.self).nickname, 'Endgame fan')
assert.equal(edited.handle, 'two')
assert.equal(edited.admin, 0)
assert.deepEqual(edited.wins, {})
assert.equal(edited.favorite, 'scotch')
assert.equal(edited.avatar, 'rook')
assert.equal(edit.players.find((p) => p.id === owner.self).nickname, null)
identity = 'visitor'
for (const action of ['profile', 'retry-feedback', 'feedback', 'test-email']) await call({ action }, 403)
await call(null, 403, '?inbox=1')
const publicRow = (await call()).players.find((p) => p.id === member.self)
for (const key of ['nickname', 'bio', 'avatar', 'favorite']) assert.ok(!(key in publicRow))
identity = 'admin'
assert.equal((await call()).players.find((p) => p.id === member.self).bio, profile.bio)
identity = 'member'
const reset = await call({ ...profile, nickname: ' ', bio: '', avatar: 'initials', favorite: '' })
assert.equal(reset.players.find((p) => p.id === member.self).nickname, null)
assert.equal((await call()).players.find((p) => p.id === member.self).nickname, null)
signupName = null
console.log(
  'PASS profile edits, field validation, clearing, guest privacy, membership and score protection',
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
  result.players.map((p) => p.wins),
  [{ rapid: 1 }, { bullet: 1 }],
)
assert.equal(result.tasks[0].counts[member.self], 2)
assert.equal(result.games.filter((g) => g.club).length, 3)
identity = 'admin'
for (let i = 0; i < 2; i++) {
  result = await call({ action: 'sync' })
  assert.deepEqual(
    result.players.map((p) => p.wins),
    [{ rapid: 1 }, { bullet: 1 }],
  )
  assert.deepEqual(
    standings(result.players).map((p) => p.rank),
    [1, 1],
  )
  assert.equal(standings(result.players, 'rapid')[0].p.handle, 'one')
  assert.equal(result.tasks[0].counts[result.self], 4)
  assert.equal(result.games.length, 5)
}
assert.equal((await call(null, 200, '?player=' + member.self)).games.length, 4)
identity = 'visitor'
const visible = await call(null, 200, '?player=' + owner.self)
assert.equal(visible.games.length, 3)
assert.ok(visible.games.every((g) => g.club === 1 && !('pgn' in g) && g.opponent !== 'visitor'))
identity = 'admin'
await call({ action: 'membership', decision: 'suspend', id: member.self })
identity = 'member'
await call(null, 403)
await call(profile, 403)
await call(note, 403)
await call({ action: 'join', code: valid }, 403)
identity = 'admin'
await call({ action: 'membership', decision: 'restore', id: member.self })
await call({ action: 'revoke-invite' })
identity = 'visitor'
await call({ action: 'join', code: valid }, 400)
identity = 'admin'
const expired = (await call({ action: 'invite' })).code
identity = 'visitor'
now += 31 * 86400000
await call({ action: 'join', code: expired }, 400)
now -= 31 * 86400000
identity = 'admin'
await call({ ...assignments, action: 'edit', target: 10, id: 1 })
assert.equal((await call()).tasks[0].target, 10)
assert.equal((await call({ action: 'delete', id: 1 })).tasks.length, 0)
assert.equal(standings((await call({ action: 'disconnect' })).players)[0].wins, 0)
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
async function signed(verified = true, name) {
  return new SignJWT({
    auth_time: Math.floor(Date.now() / 1000),
    email_verified: verified,
    name,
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
assert.deepEqual(await verifyUser(await signed(), cfg.FIREBASE_PROJECT_ID, resolver), {
  uid: 'member',
  signupName: null,
})
for (const [input, expected] of [
  ['  민준 Kim  ', '민준 Kim'],
  ['  ', null],
  ['x'.repeat(29), null],
  ['a\u202eb', null],
]) {
  const user = await verifyUser(await signed(true, input), cfg.FIREBASE_PROJECT_ID, resolver)
  assert.equal(user.signupName, expected)
}
console.log('PASS optional registration names, private guest view, member name edits and clearing')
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
