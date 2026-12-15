import type { Mode } from './club.ts'

export const maxPlayers = 64
export type Entrant = { id: number; alias?: string }
export type Draw = {
  entrants: Entrant[]
  slots: (number | null)[]
  winners: Record<string, number>
  // Indexed by distance from the final so signup counts can change.
  lengths?: number[]
  scores?: Record<string, number[]>
  // White player IDs for games with a PGN. Notation itself loads on demand.
  records?: Record<string, number>
}
export type Tournament = Draw & {
  id: number
  title: string
  mode: Mode
  guests: boolean
  version: number
  status: 'open' | 'live' | 'finished' | 'cancelled'
  created: number
  finished: number | null
}
export type Events = { viewer: number; tournaments: Tournament[] }
export type Match = {
  key: string
  a: number | null
  b: number | null
  bye: boolean
  winner: number | null
}

// Distribute byes between first-round matches so nobody advances twice by default.
export function drawSlots(entrants: Entrant[]) {
  const ids = entrants.map((p) => p.id)
  const size = 2 ** Math.ceil(Math.log2(ids.length))
  const random = new Uint32Array(1)
  for (let i = ids.length - 1; i > 0; i--) {
    const bound = i + 1
    const limit = 2 ** 32 - (2 ** 32 % bound)
    do crypto.getRandomValues(random)
    while (random[0] >= limit)
    const j = random[0] % bound
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  const slots: (number | null)[] = []
  const byes = size - ids.length
  for (let i = 0; i < size / 2; i++) {
    const bye = Math.floor(((i + 1) * byes * 2) / size) > Math.floor((i * byes * 2) / size)
    slots.push(ids.pop()!, bye ? null : ids.pop()!)
  }
  return slots
}

export function bracket(draw: Draw) {
  const rounds: Match[][] = []
  let slots = draw.slots
  while (slots.length > 1) {
    const round: Match[] = []
    for (let i = 0; i < slots.length; i += 2) {
      const key = rounds.length + '-' + i / 2
      const a = slots[i],
        b = slots[i + 1]
      const bye = !rounds.length && (!a || !b)
      const result = draw.winners[key]
      const winner = bye ? a || b : a && b && (result === a || result === b) ? result : null
      round.push({ key, a, b, bye, winner })
    }
    rounds.push(round)
    slots = round.map((m) => m.winner)
  }
  return rounds
}

export function downstream(rounds: Match[][], key: string, draw?: Draw) {
  let [round, index] = key.split('-').map(Number)
  const affected: Match[] = []
  while (++round < rounds.length) {
    index = Math.floor(index / 2)
    const match = rounds[round][index]
    if (match.winner || draw?.scores?.[match.key]?.length) affected.push(match)
  }
  return affected
}
export function roundName(count: number) {
  return count === 1
    ? 'Final'
    : count === 2
      ? 'Semifinals'
      : count === 4
        ? 'Quarterfinals'
        : 'Round of ' + count * 2
}

export const roundCount = Math.log2(maxPlayers)
export const maxSeries = 15
export function gameLimit(draw: Draw, key: string) {
  const index = Math.log2(draw.slots.length) - 1 - Number(key.split('-')[0])
  return draw.lengths?.[index] ?? 1
}
export function seriesLabel(limit: number) {
  return limit === 1 ? '1 game' : 'Best of ' + limit
}
export function results(draw: Draw, match: Match): number[] {
  return draw.scores?.[match.key] ?? (match.winner && !match.bye ? [match.winner] : [])
}
export function points(scores: number[], player: number) {
  return scores.reduce((sum, w) => sum + (w === 0 ? 0.5 : w === player ? 1 : 0), 0)
}
export function series(draw: Draw, match: Match, games: number[]) {
  const limit = gameLimit(draw, match.key)
  let difference = 0
  for (let i = 0; i < games.length; i++) {
    difference += games[i] === 0 ? 0 : games[i] === match.a ? 1 : -1
    const left = Math.max(0, limit - i - 1)
    if (Math.abs(difference) > left) {
      return { winner: difference > 0 ? match.a : match.b, games: games.slice(0, i + 1) }
    }
  }
  return { winner: null, games }
}

export function revised(draw: Draw, match: Match, index: number, value: number | null) {
  const old = results(draw, match)
  const next = value === null ? old.slice(0, index) : old.slice()
  if (value !== null) next[index] = value
  const outcome = series(draw, match, next)
  const clear = outcome.winner !== match.winner ? downstream(bracket(draw), match.key, draw) : []
  const removed = old
    .slice(outcome.games.length)
    .map((_, i) => match.key + '.' + (outcome.games.length + i))
  for (const later of clear) results(draw, later).forEach((_, i) => removed.push(later.key + '.' + i))
  return { ...outcome, clear, removed }
}
