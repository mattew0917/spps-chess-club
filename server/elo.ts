import {
  initialElo,
  eloK,
  type ClubRatings,
  type Filter,
  type Mode,
  type TournamentGame,
} from '../lib/club.ts'
import { bracket, complete, results, type Draw } from '../lib/tournaments.ts'

// Both Elo and profiles replay the same finished events. Dropping the PGNs keeps
// the query small, even for a full tournament of uploaded games.
export const ratingSQL =
  "SELECT id,title,version,finished,mode,json_remove(data,'$.notation','$.reserve') AS data FROM tournaments WHERE status='finished' ORDER BY finished,id"

function* ratedGames(rows: Record<string, unknown>[]) {
  for (const row of rows) {
    const draw: Draw = JSON.parse(row.data as string)
    const rounds = bracket(draw)
    if (!complete(draw, rounds)) continue
    // Use the entrant's role at registration, independent of later account changes.
    const guests = new Set(draw.entrants.filter((e) => e.alias).map((e) => e.id))
    for (const round of rounds) {
      for (const match of round) {
        const { a, b, winner, bye } = match
        if (!a || !b || winner === null || bye || guests.has(a) || guests.has(b)) continue
        for (const [index, outcome] of results(draw, match).entries()) {
          yield { a, b, outcome, row, draw, match, index }
        }
      }
    }
  }
}

export function clubGames(rows: Record<string, unknown>[], player: number) {
  const games: TournamentGame[] = []
  for (const { a, b, outcome, row, draw, match, index } of ratedGames(rows)) {
    if (player !== a && player !== b) continue
    const ref = match.key + '.' + index
    games.push({
      game_id: row.id + '/' + ref,
      opponent: player === a ? b : a,
      result: !outcome ? 'Draw' : outcome === player ? 'Win' : 'Loss',
      mode: row.mode as Mode,
      ended: Number(row.finished),
      title: String(row.title),
      event: Number(row.id),
      version: Number(row.version),
      ref,
      white: draw.records?.[ref],
    })
  }
  return games.reverse()
}

export function tournamentRatings(rows: Record<string, unknown>[]) {
  const ratings = new Map<number, ClubRatings>()
  function record(id: number, filter: Filter) {
    const scores = ratings.get(id) ?? {}
    ratings.set(id, scores)
    return (scores[filter] ??= { elo: initialElo, games: 0, change: 0 })
  }
  for (const { a, b, outcome, row } of ratedGames(rows)) {
    for (const filter of ['all', row.mode as Mode] as const) {
      const first = record(a, filter),
        second = record(b, filter)
      const expected = 1 / (1 + 10 ** ((second.elo - first.elo) / 400))
      const actual = outcome === 0 ? 0.5 : outcome === a ? 1 : 0
      const change = Math.round(eloK * (actual - expected))
      first.elo += change
      second.elo -= change
      first.change = change || 0
      second.change = -change || 0
      first.games++
      second.games++
    }
  }
  return ratings
}
