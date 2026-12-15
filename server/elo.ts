import { initialElo, eloK, type ClubRatings, type Filter, type Mode } from '../lib/club.ts'
import { bracket, type Draw } from '../lib/tournaments.ts'

// The saved bracket is the source of truth. Replaying it also removes the
// effects of a reopened, cancelled or deleted event from later calculations.
export const ratingSQL = "SELECT mode,data FROM tournaments WHERE status='finished' ORDER BY finished,id"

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
    if (!rounds.at(-1)?.[0].winner) continue
    // Use the entrant's role at registration, independent of later account changes.
    const guests = new Set(draw.entrants.filter((e) => e.alias).map((e) => e.id))
    for (const round of rounds) {
      for (const { a, b, winner, bye } of round) {
        if (!a || !b || !winner || bye || guests.has(a) || guests.has(b)) continue
        for (const filter of ['all', row.mode as Mode] as const) {
          const win = record(winner, filter)
          const loss = record(winner === a ? b : a, filter)
          const expected = 1 / (1 + 10 ** ((loss.elo - win.elo) / 400))
          const change = Math.round(eloK * (1 - expected))
          win.elo += change
          loss.elo -= change
          win.change = change
          loss.change = -change
          win.games++
          loss.games++
        }
      }
    }
  }
  return ratings
}
