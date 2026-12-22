import { modes } from '../lib/club.ts'
import {
  bracket,
  complete,
  canChangeFinalTiebreak,
  series,
  played,
  pointsEvent,
  results,
  revised,
  maxSeries,
  roundCount,
  maxPlayers,
  type Tournament,
  type Draw,
} from '../lib/tournaments.ts'
import { parseRecord, resultCode, gameNotation } from '../lib/notation.ts'
import { start, pairSwiss } from './swiss.ts'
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
type Archive = Record<string, { start: string; body: string }>
function unpack({ data, guests, ...row }: Row): Tournament {
  const { notation, reserve, ...draw } = JSON.parse(data)
  return { ...row, guests: !!guests, ...draw }
}
function pack(
  {
    entrants,
    slots,
    winners,
    lengths,
    scores,
    records,
    format,
    finalTiebreak,
    pairings,
    roundLimit,
  }: Draw,
  notation?: Archive,
  reserve?: number[][],
) {
  const data = JSON.stringify({
    entrants,
    slots,
    winners,
    lengths,
    scores,
    records,
    format,
    finalTiebreak,
    pairings,
    roundLimit,
    notation,
    reserve,
  })
  check(
    data.length <= 1650000,
    'This tournament has reached the PGN storage limit. Shorten the game or remove an older PGN.',
  )
  return data
}

export async function readNotation(db: D1Database, admin: boolean, params: URLSearchParams) {
  const ref = params.get('record') || ''
  check(/^\d+-\d+\.\d+$/.test(ref), 'Choose a game in the tournament.')
  const row = await db
    .prepare('SELECT * FROM tournaments WHERE id=?')
    .bind(Number(params.get('tournaments')))
    .first<Row>()
  check(row, 'Tournament not found.')
  if (!admin && row.status !== 'finished' && row.status !== 'cancelled') return denied()
  if (row.version !== Number(params.get('version'))) return conflict()
  const draw = unpack(row)
  const [key, index] = ref.split('.')
  const match = bracket(draw)
    .flat()
    .find((m) => m.key === key)
  const white = draw.records?.[ref]
  const record = JSON.parse(row.data).notation?.[ref]
  check(match && white && record, 'No PGN is available for this game.')
  return reply({ pgn: gameNotation(record, resultCode(results(draw, match)[Number(index)], white)) })
}
const reply = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })
const conflict = () =>
  reply({ error: 'The tournament changed. Check the updated results and try again.' }, 409)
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
    'Remove any inactive players before starting the tournament.',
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
      .prepare(
        "SELECT id,title,mode,guests,status,created,finished,version,json_remove(data,'$.notation') AS data FROM tournaments ORDER BY COALESCE(finished,created) DESC,id DESC",
      )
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
    const format = body.format === undefined ? 'knockout' : body.format
    check(
      format === 'knockout' || format === 'round-robin' || format === 'swiss',
      'Choose a tournament format.',
    )
    draw.format = format
    if (body.finalTiebreak !== undefined) {
      check(
        format === 'knockout' && typeof body.finalTiebreak === 'boolean',
        'Only single elimination has a final tiebreak setting.',
      )
      draw.finalTiebreak = body.finalTiebreak
    }
    if (body.roundLimit !== undefined) {
      const limit = body.roundLimit
      check(
        format === 'swiss' &&
          typeof limit === 'number' &&
          Number.isInteger(limit) &&
          limit >= 1 &&
          limit < maxPlayers,
        'Choose a valid number of Swiss rounds.',
      )
      draw.roundLimit = limit
    }
    if (body.lengths !== undefined) {
      check(
        Array.isArray(body.lengths) &&
          body.lengths.length <= (pointsEvent(draw) ? maxPlayers - 1 : roundCount) &&
          body.lengths.every((n) => Number.isInteger(n) && n >= 1 && n <= maxSeries),
        'Choose 1 to ' + maxSeries + ' games for each round.',
      )
      draw.lengths = body.lengths
    }
    await checkRoster(db, draw)
    const reserve = open ? undefined : start(draw)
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
        pack(draw, undefined, reserve),
      )
      .first<Row>()
    return reply({ viewer: viewer.id, tournament: unpack(row!) })
  }
  check(Number.isSafeInteger(id), 'Choose a tournament.')
  const row = await db.prepare('SELECT * FROM tournaments WHERE id=?').bind(id).first<Row>()
  check(row, 'Tournament not found.')
  const event = unpack(row)
  const savedData = JSON.parse(row.data)
  const notation: Archive = savedData.notation ?? {}
  let reserve: number[][] | undefined = savedData.reserve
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
        check(alias, 'Enter a short guest name for the tournament.')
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
      reserve = start(event)
      event.status = 'live'
    } else {
      const remove = op === 'leave' ? viewer.id : body.player
      check(
        event.entrants.some((p) => p.id === remove),
        'This player is not registered.',
      )
      event.entrants = event.entrants.filter((p) => p.id !== remove)
    }
  } else if (op === 'final-tiebreak') {
    const rounds = bracket(event)
    check(
      canChangeFinalTiebreak(event, rounds),
      'This tournament’s final tiebreak rule can no longer be changed.',
    )
    check(
      typeof body.finalTiebreak === 'boolean' && body.finalTiebreak !== (event.finalTiebreak !== false),
      'Choose a different final tiebreak rule.',
    )
    event.finalTiebreak = body.finalTiebreak
    const final = rounds.at(-1)?.[0]
    // An existing final can be waiting for its first extra game. Preserve all
    // scores and records and close the event without inventing a game.
    if (final && final.a && final.b && series(event, final, results(event, final)).winner === 0) {
      event.winners[final.key] = 0
      event.status = 'finished'
      event.finished = Date.now()
    }
  } else if (op === 'pair') {
    const rounds = bracket(event)
    check(
      event.format === 'swiss' && event.status === 'live' && rounds.length < event.roundLimit!,
      'No Swiss round is available to pair.',
    )
    check(played(rounds), 'Finish every pairing before starting the next round.')
    reserve = pairSwiss(event, reserve)
  } else if (op === 'result') {
    check(
      event.status === 'live' || event.status === 'finished',
      'This tournament has no editable matches.',
    )
    const rounds = bracket(event)
    const match = rounds.flat().find((m) => m.key === body.match)
    check(match && match.a && match.b, 'Both players must be known before recording a result.')
    const old = results(event, match)
    check(
      body.index !== undefined || old.length < 2,
      'Refresh the tournament and select an individual game.',
    )
    const i = body.index === undefined ? 0 : body.index
    check(
      typeof i === 'number' &&
        Number.isSafeInteger(i) &&
        i >= 0 &&
        (i < old.length || (match.winner === null && i === old.length)),
      'Choose the next game or a recorded game.',
    )
    const winner = body.winner
    check(
      winner === null || winner === 0 || winner === match.a || winner === match.b,
      'Choose the winner or a draw.',
    )
    const ref = match.key + '.' + i
    check(
      (winner !== null || i < old.length) && (winner !== old[i] || body.pgn !== undefined),
      'The result has not changed.',
    )
    const next = revised(event, match, i, winner)
    const records = (event.records ??= {})
    const scores = (event.scores ??= {})
    if (winner !== null && typeof body.pgn === 'string') {
      const white = body.white
      check(white === match.a || white === match.b, 'Choose who played White.')
      let parsed
      try {
        parsed = parseRecord(body.pgn)
      } catch (e) {
        throw new ClubError((e as Error).message)
      }
      check(
        !parsed.result || parsed.result === '*' || parsed.result === resultCode(winner, white),
        'The result differs from the PGN. Check White and the game outcome.',
      )
      records[ref] = white
      notation[ref] = { start: parsed.start, body: parsed.body }
    } else if (body.pgn === null) {
      delete records[ref]
      delete notation[ref]
    } else {
      check(
        !records[ref] || winner === null || old[i] === winner,
        'Replace or remove the PGN before changing this result.',
      )
    }
    for (const key of next.removed) {
      delete records[key]
      delete notation[key]
    }
    for (const affected of next.clear) {
      delete event.winners[affected.key]
      delete scores[affected.key]
    }
    scores[match.key] = next.games
    if (next.winner === null) delete event.winners[match.key]
    else event.winners[match.key] = next.winner
    const done = complete(event)
    event.status = done ? 'finished' : 'live'
    event.finished = done ? (event.finished ?? Date.now()) : null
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
    .bind(event.status, event.finished, pack(event, notation, reserve), event.id, event.version)
    .first<Row>()
  if (!saved) return registration && retries ? tournamentApi(db, viewer, body, retries - 1) : conflict()
  return reply({ viewer: viewer.id, tournament: unpack(saved) })
}
