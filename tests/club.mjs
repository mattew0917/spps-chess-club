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
  const res = await clubApi(request, db, identity, 'admin')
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
const guest = await call()
assert.equal(guest.guest, true)
assert.equal(guest.tasks.length, 0)
assert.equal(guest.management, undefined)
for (const action of ['invite', 'sync', 'connect', 'older', 'create', 'membership', 'disconnect'])
  await call({ action, admin: 1 }, 403)
await call({ action: 'join', code: stale }, 400)
const member = await call({ action: 'join', code: valid.toLowerCase(), admin: true })
assert.equal(member.management, undefined)
await call({ action: 'invite' }, 403)
assert.equal(member.players.find((p) => p.id === member.self).admin, 0)
await call(assignments, 403)
await call({ action: 'delete', id: 1 }, 403)
await call({ action: 'connect', handle: 'one' }, 400)
now += 30000
await call({ action: 'connect', handle: 'two' })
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
