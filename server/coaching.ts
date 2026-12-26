import { validateFen } from 'chess.js'
import { ClubError } from '../lib/chesscom.ts'
import { modes, reviewLimit, type Game, type Mode } from '../lib/club.ts'
import type { Lesson, ReviewPage, Source } from '../lib/game-review.ts'
import { clubGames, ratingSQL } from './elo.ts'

export type CoachingConfig = { OPENAI_API_KEY?: string }
const limit = 3
const pageSize = 20
const sourceOf = (source: unknown): Source => {
  if (source !== 'chesscom' && source !== 'club') throw new ClubError('Choose a game source.')
  return source
}

async function archived(db: D1Database, id: number) {
  return clubGames((await db.prepare(ratingSQL).all()).results, id).filter((g) => g.white)
}

export async function reviewPage(
  db: D1Database,
  id: number,
  params: URLSearchParams,
  config: CoachingConfig,
): Promise<ReviewPage> {
  const source = sourceOf(params.get('review'))
  const mode = params.get('mode') ?? 'all'
  const offset = Number(params.get('offset') ?? 0)
  if (!Number.isSafeInteger(offset) || offset < 0 || !(mode === 'all' || modes.includes(mode as Mode)))
    throw new ClubError('Choose a valid game format and page.')
  const games =
    source === 'club'
      ? (await archived(db, id))
          .filter((g) => mode === 'all' || g.mode === mode)
          .slice(offset, offset + pageSize + 1)
      : (
          await db
            .prepare(
              `SELECT g.game_id,g.opponent,g.rating,g.mode,g.color,g.clock,g.result,g.ended,g.pgn FROM games g
      JOIN players p ON p.id=g.owner AND p.handle=g.handle
      WHERE g.owner=? AND (?='all' OR g.mode=?) AND length(trim(g.pgn))>0
      ORDER BY g.ended DESC,g.game_id LIMIT ? OFFSET ?`,
            )
            .bind(id, mode, mode, pageSize + 1, offset)
            .all<Game>()
        ).results
  return {
    games: games.slice(0, pageSize),
    more: games.length > pageSize,
    coaching: !!config.OPENAI_API_KEY?.trim(),
    limit,
  }
}

function check(test: unknown): asserts test {
  if (!test) throw new ClubError('Select games from your own history and run the review again.')
}
const san = /^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?$/
function move(value: unknown) {
  check(typeof value === 'string' && value.length <= 10 && san.test(value))
  return value
}
function line(value: unknown) {
  check(Array.isArray(value) && value.length <= 4)
  return value.map(move)
}
function evaluation(v: unknown) {
  check(typeof v === 'string' && /^(?:[+−-]?M?\d{1,5}(?:\.\d{2})?|Mate|Draw)$/.test(v))
  return v
}
function number(v: unknown) {
  check(typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 10000)
  return v
}

async function evidence(db: D1Database, player: number, source: Source, raw: unknown) {
  check(Array.isArray(raw) && raw.length >= 1 && raw.length <= reviewLimit)
  const keys = raw.map((g) => g?.id)
  check(
    keys.every((k) => typeof k === 'string' && k.length <= 250) && new Set(keys).size === keys.length,
  )
  const rows =
    source === 'club'
      ? (await archived(db, player)).map((g) => ({
          ...g,
          color: g.white === player ? 'white' : 'black',
        }))
      : (
          await db
            .prepare(
              `SELECT g.game_id,g.mode,g.result,g.color FROM games g JOIN players p ON p.id=g.owner AND p.handle=g.handle
      WHERE g.owner=? AND g.game_id IN (SELECT value FROM json_each(?)) AND length(trim(g.pgn))>0`,
            )
            .bind(player, JSON.stringify(keys))
            .all<Game>()
        ).results
  const games = new Map(rows.map((g) => [g.game_id, g]))
  return raw.map((g, i) => {
    const game = games.get(g.id)
    check(game && ('version' in game ? game.version === g.version : true))
    check(
      [
        'checkmate',
        'time',
        'resignation',
        'abandonment',
        'stalemate',
        'repetition',
        'agreement',
        'material',
        'fifty',
        'unknown',
      ].includes(g.ending),
    )
    check(
      typeof g.fen === 'string' &&
        g.fen.length <= 100 &&
        /^[prnbqkPRNBQK1-8/]+ [wb] [KQkq-]+ (?:[a-h][36]|-) \d+ \d+$/.test(g.fen) &&
        validateFen(g.fen).ok,
    )
    // Only typed chess facts cross the service boundary. Never forward a PGN,
    // identity, profile, user-authored comment or arbitrary prompt.
    return {
      game: i + 1,
      format: game.mode,
      student: game.color,
      outcome: game.result,
      ending: g.ending,
      mistakes: number(g.mistakes),
      ply: number(g.ply),
      position: g.fen,
      played: move(g.move),
      before: evaluation(g.before),
      after: evaluation(g.after),
      alternative: line(g.line),
      possibleReply: line(g.reply),
      studentHighlight: g.ours ? move(g.ours) : null,
      opponentHighlight: g.theirs ? move(g.theirs) : null,
    }
  })
}

const instructions = `Coach a school chess player. Respond in clear, encouraging English directly to the student. You have a numbered set of games. For each, the FEN is just before the played move. Scores are from White's perspective, M means mate. A line is Stockfish's candidate variation, never assume it occurred. Do not invent moves, causes of termination or emotions. Never infer a checkmate from a resignation or a timeout. Anchor claims in the supplied games and move numbers. Give a short cross-game explanation of the results, one specific useful idea from the student or opponent, and a concrete 10-minute practice drill based on the most important weakness. Use plain sentences under 65 words per field. No headings or markdown.`
const format = {
  type: 'json_schema',
  name: 'chess_lesson',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      strength: { type: 'string' },
      practice: { type: 'string' },
    },
    required: ['summary', 'strength', 'practice'],
    additionalProperties: false,
  },
}
function readLesson(payload: any): Lesson {
  if (payload?.status !== 'completed' || !Array.isArray(payload.output)) throw Error()
  const text = payload.output
    .find((item: any) => item?.type === 'message')
    ?.content?.find((c: any) => c?.type === 'output_text')?.text
  const lesson = JSON.parse(text)
  for (const key of ['summary', 'strength', 'practice'])
    if (typeof lesson?.[key] !== 'string' || !lesson[key].trim() || lesson[key].length > 1200)
      throw Error()
  return { summary: lesson.summary, strength: lesson.strength, practice: lesson.practice }
}
export async function coach(
  db: D1Database,
  player: number,
  config: CoachingConfig,
  b: Record<string, unknown>,
) {
  const key = config.OPENAI_API_KEY?.trim()
  if (!key)
    throw new ClubError('OpenAI coaching is not configured. Your Stockfish report is still available.')
  const games = await evidence(db, player, sourceOf(b.source), b.games)
  const now = Date.now(),
    day = new Date(now + 9 * 3600000).toISOString().slice(0, 10)
  // Atomically reserve one request. Repeated clicks and parallel tabs share the same allowance.
  const budget = await db
    .prepare(
      `INSERT INTO coaching_usage(player,day,used,last) VALUES(?,?,1,?)
    ON CONFLICT(player) DO UPDATE SET day=excluded.day,
    used=CASE WHEN day<>excluded.day THEN 1 ELSE used+1 END, last=excluded.last
    WHERE day<>excluded.day OR (used<? AND last<=excluded.last-15000) RETURNING used`,
    )
    .bind(player, day, now, limit)
    .first<{ used: number }>()
  if (!budget)
    throw new ClubError(
      'Wait 15 seconds between requests. Each member gets ' +
        limit +
        ' requests a day, resetting at midnight in Seoul.',
    )
  try {
    const res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(40000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-5.4-mini',
        store: false,
        instructions,
        input: JSON.stringify(games),
        max_output_tokens: 650,
        text: { format },
      }),
    })
    if (!res.ok) throw Error()
    return { lesson: readLesson(await res.json()), remaining: limit - budget.used }
  } catch {
    throw new ClubError(
      'OpenAI coaching is unavailable. Your Stockfish review is ready. Ask the club owner to check the API settings or try again later.',
    )
  }
}
