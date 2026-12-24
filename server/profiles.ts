import { ClubError } from '../lib/chesscom.ts'
import type { Game, MatchPage, Opponent, TournamentGame } from '../lib/club.ts'
import { clubGames, ratingSQL } from './elo.ts'

// The editor exports a 256px square JPEG. Only keep the frame, decoding tables
// and image scan. Drop EXIF, comments, thumbnails and other application data.
export function profileJpeg(value: unknown) {
  const invalid = new ClubError('Choose a different photo and try again.')
  if (typeof value !== 'string' || !value.length || value.length > 131072) throw invalid
  let bytes: string
  try {
    bytes = atob(value)
  } catch {
    throw invalid
  }
  const byte = (i: number) => bytes.charCodeAt(i)
  const word = (i: number) => byte(i) * 256 + byte(i + 1)
  if (word(0) !== 0xffd8) throw invalid
  const parts = [bytes.slice(0, 2)]
  let frame = false,
    quant = false,
    huffman = false
  for (let i = 2; i < bytes.length; ) {
    const tag = byte(i + 1)
    const length = word(i + 2)
    const next = i + 2 + length
    if (byte(i) !== 255 || !(length >= 2 && next <= bytes.length)) throw invalid
    if (tag === 0xda) {
      if (!frame || !quant || !huffman || length !== 12 || byte(i + 4) !== 3 || next >= bytes.length - 2)
        throw invalid
      for (let j = next; j < bytes.length - 2; j++) {
        if (byte(j) !== 255) continue
        const mark = byte(++j)
        if (mark !== 0 && (mark < 0xd0 || mark > 0xd7)) throw invalid
      }
      if (word(bytes.length - 2) !== 0xffd9) throw invalid
      return btoa(parts.join('') + bytes.slice(i))
    }
    if (tag === 0xc0) {
      if (
        frame ||
        length !== 17 ||
        byte(i + 4) !== 8 ||
        word(i + 5) !== 256 ||
        word(i + 7) !== 256 ||
        byte(i + 9) !== 3
      )
        throw invalid
      frame = true
    } else if (tag === 0xdb) quant = true
    else if (tag === 0xc4) huffman = true
    else if (tag === 0xfe || (tag >= 0xe0 && tag <= 0xef)) {
      i = next
      continue
    } else if (tag !== 0xdd) throw invalid
    parts.push(bytes.slice(i, next))
    i = next
  }
  throw invalid
}

function summarize(games: (Game | TournamentGame)[]) {
  const totals = new Map<string | number, Opponent>()
  for (const { opponent, result } of games) {
    const key = typeof opponent === 'number' ? opponent : opponent.toLowerCase()
    const row = totals.get(key) ?? { opponent, wins: 0, draws: 0, losses: 0 }
    row[result === 'Win' ? 'wins' : result === 'Draw' ? 'draws' : 'losses']++
    totals.set(key, row)
  }
  return [...totals.values()]
}

const recent = `SELECT g.game_id,g.opponent,g.mode,g.result,g.ended,g.color,g.clock,1 AS club
FROM games g JOIN players p ON g.owner=p.id AND p.handle=g.handle
JOIN players o ON o.handle=g.opponent COLLATE NOCASE AND p.id<>o.id
WHERE p.membership='active' AND o.membership='active'
 AND g.ended >= p.joined AND g.ended >= o.joined AND g.owner=? ORDER BY g.ended DESC,g.game_id LIMIT 10`

export async function profileHistory(
  db: D1Database,
  params: URLSearchParams,
  guest: boolean,
): Promise<MatchPage> {
  const owner = Number(params.get('player'))
  const offset = Number(params.get('offset') || 0)
  const against = params.get('against')
  const source = params.get('source') ?? 'chesscom'
  if (
    !Number.isSafeInteger(owner) ||
    owner < 1 ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    (against !== null && (!against || against.length > 64)) ||
    !['chesscom', 'club'].includes(source)
  )
    throw new ClubError('Invalid history request.')
  const summary = !offset && !against
  if (source === 'club') {
    const player = await db
      .prepare("SELECT id FROM players WHERE id=? AND membership='active'")
      .bind(owner)
      .first()
    if (!player) throw new ClubError('Player unavailable.')
    const all = clubGames((await db.prepare(ratingSQL).all()).results, owner)
    const filtered = against ? all.filter((g) => String(g.opponent) === against) : all
    return {
      games: filtered.slice(offset, offset + 20),
      more: filtered.length > offset + 20,
      opponents: summary ? summarize(all) : undefined,
    }
  }
  if (guest) {
    // Limit first, then filter. Searching and paging must never reveal extra games.
    const all = (await db.prepare(recent).bind(owner).all<Game>()).results
    const games = against ? all.filter((g) => g.opponent.toLowerCase() === against.toLowerCase()) : all
    return { games: games.slice(offset), more: false, opponents: summary ? summarize(all) : undefined }
  }
  return history(db, owner, offset, against, summary)
}

const imported = `FROM games g JOIN players p ON p.id=g.owner AND p.handle=g.handle
WHERE p.membership='active' AND g.owner=?`

export async function history(
  db: D1Database,
  id: number,
  offset: number,
  against: string | null = null,
  summary = false,
) {
  const sql = `SELECT g.game_id,g.pgn,g.opponent,g.rating,g.color,g.clock,g.mode,g.result,g.ended,
    CASE WHEN o.id IS NOT NULL AND g.ended>=o.joined AND g.ended>=p.joined THEN 1 ELSE 0 END AS club
    FROM games g JOIN players p ON p.id=g.owner AND p.handle=g.handle
    LEFT JOIN players o ON g.opponent=o.handle COLLATE NOCASE AND p.id<>o.id AND o.membership='active'
    WHERE p.membership='active' AND g.owner=? ${against ? 'AND g.opponent=? COLLATE NOCASE' : ''}
    ORDER BY g.ended DESC,g.game_id LIMIT 21 OFFSET ?`
  const page = db.prepare(sql).bind(id, ...(against ? [against] : []), offset)
  // Aggregate across every imported month, independently of the game page.
  const counts = db
    .prepare(
      `SELECT g.opponent, SUM(g.result='Win') AS wins, SUM(g.result='Draw') AS draws,
    SUM(g.result='Loss') AS losses ${imported} GROUP BY g.opponent COLLATE NOCASE`,
    )
    .bind(id)
  const [list, records] = await db.batch<Game | Opponent>(summary ? [page, counts] : [page])
  const games = list.results as Game[]
  return {
    games: games.slice(0, 20),
    more: games.length > 20,
    opponents: records?.results as Opponent[] | undefined,
  }
}
