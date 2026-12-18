import { initialElo, eloK, type ClubRatings, type Filter, type Mode } from '../lib/club.ts'
import { bracket, complete, results, type Draw } from '../lib/tournaments.ts'

// The saved tournament is the source of truth. Replaying it also removes the
// effects of a reopened, cancelled or deleted event from later calculations.
export const ratingSQL =
  "SELECT mode,json_remove(data,'$.notation') AS data FROM tournaments WHERE status='finished' ORDER BY finished,id"

export function tournamentRatings(rows: Record<string, unknown>[]) {
  const ratings = new Map<number, ClubRatings>()
  function record(id: number, filter: Filter) {
    const scores = ratings.get(id) ?? {}
    ratings.set(id, scores)
    return (scores[filter] ??= { elo: initialElo, games: 0, change: 0 })
  }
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
        for (const outcome of results(draw, match)) {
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
      }
    }
  }
  return ratings
}
