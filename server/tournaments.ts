import { modes } from '../lib/club.ts'
import {
  bracket,
  drawSlots,
  downstream,
  maxPlayers,
  type Tournament,
  type Draw,
} from '../lib/tournaments.ts'
import { ClubError } from '../lib/chesscom.ts'

type Row = Omit<Tournament, keyof Draw | 'guests'> & { data: string; guests: number }
type Viewer = { id: number; admin: boolean; guest: boolean; identity: string }
type Body = Record<string, unknown>
function check(value: unknown, message: string): asserts value {
  if (!value) throw new ClubError(message)
}
function clean(value: unknown, limit: number) {
  return typeof value === 'string' &&
    value.length <= limit &&
    !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)
    ? value.trim()
    : ''
}
function unpack({ data, guests, ...row }: Row): Tournament {
  return { ...row, guests: !!guests, ...JSON.parse(data) }
}
function pack({ entrants, slots, winners }: Draw) {
  return JSON.stringify({ entrants, slots, winners })
}
const reply = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })
const conflict = () =>
  reply({ error: 'The tournament changed. Check the updated bracket and try again.' }, 409)
const denied = () => reply({ error: 'You do not have permission to do that.' }, 403)

async function checkRoster(db: D1Database, draw: Draw) {
  const roster = await db
    .prepare('SELECT id, membership FROM players WHERE id IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(draw.entrants.map((p) => p.id)))
    .all<{ id: number; membership: string }>()
  const members = new Map(roster.results.map((p) => [p.id, p.membership]))
  check(
    draw.entrants.every(
      (p) => members.get(p.id) === 'active' || (p.alias && members.get(p.id) === 'guest'),
    ),
    'Remove any inactive players before drawing the bracket.',
  )
}

export async function tournamentApi(
  db: D1Database,
  viewer: Viewer,
  body?: Body,
  retries = 2,
): Promise<Response> {
  if (!body) {
    const rows = await db
      .prepare('SELECT * FROM tournaments ORDER BY COALESCE(finished,created) DESC,id DESC')
      .all<Row>()
    return reply({ viewer: viewer.id, tournaments: rows.results.map(unpack) })
  }
  const { op, id } = body
  const registration = op === 'enter' || op === 'leave'
  if (!registration && !viewer.admin) return denied()
  if (op === 'create') {
    const title = clean(body.title, 64)
    check(title, 'Enter a tournament name of up to 64 characters.')
    const mode = modes.find((m) => m === body.mode)
    check(mode, 'Choose a rating format.')
    const selected = body.selected
    const open = body.signup === true
    check(
      Array.isArray(selected) &&
        selected.every((n) => Number.isSafeInteger(n) && n > 0) &&
        new Set(selected).size === selected.length &&
        selected.length <= maxPlayers &&
        (open || selected.length >= 2),
      'Choose between 2 and ' + maxPlayers + ' different members or open signups.',
    )
    const draw: Draw = { entrants: selected.map((id) => ({ id })), slots: [], winners: {} }
    await checkRoster(db, draw)
    if (!open) draw.slots = drawSlots(draw.entrants)
    const row = await db
      .prepare(
        'INSERT INTO tournaments(title,mode,guests,status,created,data) VALUES(?,?,?,?,?,?) RETURNING *',
      )
      .bind(
        title,
        mode,
        open && body.guests === true ? 1 : 0,
        open ? 'open' : 'live',
        Date.now(),
        pack(draw),
      )
      .first<Row>()
    return reply({ viewer: viewer.id, tournament: unpack(row!) })
  }
  check(Number.isSafeInteger(id), 'Choose a tournament.')
  const row = await db.prepare('SELECT * FROM tournaments WHERE id=?').bind(id).first<Row>()
  check(row, 'Tournament not found.')
  const event = unpack(row)
  if (!registration && event.version !== body.version) return conflict()
  if (op === 'delete') {
    check(
      event.status === 'finished' || event.status === 'cancelled',
      'Only tournaments in History can be deleted.',
    )
    const deleted = await db
      .prepare(
        "DELETE FROM tournaments WHERE id=? AND version=? AND status IN ('finished','cancelled') RETURNING id",
      )
      .bind(event.id, event.version)
      .first<{ id: number }>()
    return deleted ? reply({ viewer: viewer.id, deleted: deleted.id }) : conflict()
  }
  if (registration || op === 'remove' || op === 'start') {
    if (viewer.guest && !event.guests) return denied()
    check(event.status === 'open', 'Registration is closed.')
    if (op === 'enter') {
      check(event.entrants.length < maxPlayers, 'This tournament is full.')
      const alias = viewer.guest ? clean(body.alias, 24) : undefined
      if (viewer.guest) {
        check(alias, 'Enter a short guest name for the bracket.')
        check(
          !event.entrants.some((e) => e.alias?.toLowerCase() === alias.toLowerCase()),
          'Choose another guest name. That one is taken.',
        )
        if (!viewer.id) {
          await db
            .prepare('INSERT OR IGNORE INTO players(identity) VALUES(?)')
            .bind(viewer.identity)
            .run()
          const account = await db
            .prepare("SELECT id FROM players WHERE identity=? AND membership='guest'")
            .bind(viewer.identity)
            .first<{ id: number }>()
          if (!account) return conflict()
          viewer.id = account.id
        }
      }
      check(!event.entrants.some((p) => p.id === viewer.id), 'You are already registered.')
      event.entrants.push({ id: viewer.id, alias })
    } else if (op === 'start') {
      check(event.entrants.length >= 2, 'At least two players are needed.')
      await checkRoster(db, event)
      event.slots = drawSlots(event.entrants)
      event.status = 'live'
    } else {
      const remove = op === 'leave' ? viewer.id : body.player
      check(
        event.entrants.some((p) => p.id === remove),
        'This player is not registered.',
      )
      event.entrants = event.entrants.filter((p) => p.id !== remove)
    }
  } else if (op === 'result') {
    check(
      event.status === 'live' || event.status === 'finished',
      'This tournament has no editable matches.',
    )
    const rounds = bracket(event)
    const match = rounds.flat().find((m) => m.key === body.match)
    check(match && match.a && match.b, 'Both players must be known before recording a result.')
    const winner = body.winner
    check(
      winner === null || winner === match.a || winner === match.b,
      'Choose one of the players in this match.',
    )
    check(match.winner !== winner, 'The result has not changed.')
    for (const affected of downstream(rounds, match.key)) delete event.winners[affected.key]
    if (winner === null) delete event.winners[match.key]
    else event.winners[match.key] = winner
    const champion = bracket(event).at(-1)?.[0].winner
    event.status = champion ? 'finished' : 'live'
    event.finished = champion ? (event.finished ?? Date.now()) : null
  } else if (op === 'cancel') {
    check(event.status === 'open' || event.status === 'live', 'This tournament is already closed.')
    event.status = 'cancelled'
    event.finished = Date.now()
  } else throw new ClubError('Unknown tournament action.')
  // A simultaneous signup or score correction must never overwrite another result.
  const saved = await db
    .prepare(
      'UPDATE tournaments SET status=?,finished=?,data=?,version=version+1 WHERE id=? AND version=? RETURNING *',
    )
    .bind(event.status, event.finished, pack(event), event.id, event.version)
    .first<Row>()
  if (!saved) return registration && retries ? tournamentApi(db, viewer, body, retries - 1) : conflict()
  return reply({ viewer: viewer.id, tournament: unpack(saved) })
}
