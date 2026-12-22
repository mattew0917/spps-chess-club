import type { Mode } from './club.ts'

export const maxPlayers = 64
export const formats = {
  knockout: 'Single elimination',
  'round-robin': 'Round Robin',
  swiss: 'Swiss',
} as const
export type Format = keyof typeof formats
export type Entrant = { id: number; alias?: string }
export type Draw = {
  entrants: Entrant[]
  slots: (number | null)[]
  winners: Record<string, number>
  // Older events have no format and are always single elimination.
  format?: Format
  // Older knockout brackets play extra games until someone wins.
  finalTiebreak?: boolean
  // Round pairs are flattened [White, Black, ...]. Zero is a rest or bye.
  pairings?: number[][]
  roundLimit?: number
  // Indexed from round one for points events and from the final for knockout.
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
export const archived = (event: Tournament) =>
  event.status === 'finished' || event.status === 'cancelled'
export type Events = { viewer: number; tournaments: Tournament[] }
export type Match = {
  key: string
  a: number | null
  b: number | null
  bye: boolean
  winner: number | null
}

export function shuffled(entrants: Entrant[]) {
  const ids = entrants.map((p) => p.id)
  const random = new Uint32Array(1)
  for (let i = ids.length - 1; i > 0; i--) {
    const bound = i + 1
    const limit = 2 ** 32 - (2 ** 32 % bound)
    do crypto.getRandomValues(random)
    while (random[0] >= limit)
    const j = random[0] % bound
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  return ids
}

// Distribute byes between first-round matches so nobody advances twice by default.
export function drawSlots(entrants: Entrant[]) {
  const ids = shuffled(entrants)
  const size = 2 ** Math.ceil(Math.log2(ids.length))
  const slots: (number | null)[] = []
  const byes = size - ids.length
  for (let i = 0; i < size / 2; i++) {
    const bye = Math.floor(((i + 1) * byes * 2) / size) > Math.floor((i * byes * 2) / size)
    slots.push(ids.pop()!, bye ? null : ids.pop()!)
  }
  return slots
}

export function pointsEvent(draw: Draw) {
  return draw.format === 'swiss' || draw.format === 'round-robin'
}
export function fullScheduleSize(n: number) {
  return n < 2 ? 0 : n - 1 + (n % 2)
}
export function eventRounds(format: Format, n: number, requested?: number) {
  const full = fullScheduleSize(n)
  if (format === 'swiss') return Math.min(full, requested ?? Math.ceil(Math.log2(Math.max(2, n))))
  return format === 'round-robin' ? full : Math.ceil(Math.log2(Math.max(2, n)))
}

// Rotate all but one seat. Each non-pivot player visits each side of the board equally.
export function roundRobin(seed: number[]) {
  const seats = seed.length % 2 ? [...seed, 0] : seed
  const pivot = seats.length - 1
  const rounds: number[][] = []
  for (let i = 0; i < pivot; i++) {
    const row = i % 2 ? [seats[pivot], seats[i]] : [seats[i], seats[pivot]]
    for (let j = 1; j < seats.length / 2; j++)
      row.push(seats[(i + j) % pivot], seats[(i - j + pivot) % pivot])
    // Keep rest days at the bottom and the real player in the first seat.
    if (!seats[pivot]) row.push(...row.splice(0, 2).sort((a, b) => b - a))
    rounds.push(row)
  }
  return rounds
}

export function isFinal(draw: Draw, key: string) {
  return !pointsEvent(draw) && draw.slots.length >= 2 && key === Math.log2(draw.slots.length) - 1 + '-0'
}

export function bracket(draw: Draw): Match[][] {
  if (pointsEvent(draw))
    return (draw.pairings ?? []).map((row, i) => {
      const matches: Match[] = []
      for (let j = 0; j < row.length; j += 2) {
        const a = row[j] || null,
          b = row[j + 1] || null
        const key = i + '-' + j / 2
        matches.push({ a, b, key, bye: !a || !b, winner: draw.winners[key] ?? null })
      }
      return matches
    })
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
      const shared = result === 0 && slots.length === 2 && draw.finalTiebreak === false
      const winner = bye ? a || b : a && b && (result === a || result === b || shared) ? result : null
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
  const round = Number(key.split('-')[0])
  const index = pointsEvent(draw) ? round : Math.log2(draw.slots.length) - 1 - round
  return draw.lengths?.[index] ?? 1
}
export function seriesLabel(limit: number) {
  return limit === 1 ? '1 game' : 'Best of ' + limit
}
export function results(draw: Draw, match: Match): number[] {
  return draw.scores?.[match.key] ?? (match.winner && !match.bye ? [match.winner] : [])
}
export function canChangeFinalTiebreak(t: Tournament, rounds = bracket(t)) {
  if (pointsEvent(t) || archived(t)) return false
  const final = rounds.at(-1)?.[0]
  return !final || results(t, final).length <= gameLimit(t, final.key)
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
  // Zero denotes a completed draw. Null always means a result is still needed.
  const allowTie = pointsEvent(draw) || (draw.finalTiebreak === false && isFinal(draw, match.key))
  return { winner: allowTie && games.length >= limit ? 0 : null, games }
}

export function revised(draw: Draw, match: Match, index: number, value: number | null) {
  const old = results(draw, match)
  const next = value === null ? old.slice(0, index) : old.slice()
  if (value !== null) next[index] = value
  const outcome = series(draw, match, next)
  const clear =
    !pointsEvent(draw) && outcome.winner !== match.winner
      ? downstream(bracket(draw), match.key, draw)
      : []
  const removed = old
    .slice(outcome.games.length)
    .map((_, i) => match.key + '.' + (outcome.games.length + i))
  for (const later of clear) results(draw, later).forEach((_, i) => removed.push(later.key + '.' + i))
  return { ...outcome, clear, removed }
}

export function played(rounds: Match[][]) {
  return rounds.length > 0 && rounds.every((round) => round.every((m) => m.bye || m.winner !== null))
}
export function complete(draw: Draw, rounds = bracket(draw)) {
  return pointsEvent(draw)
    ? rounds.length === draw.roundLimit && played(rounds)
    : rounds.at(-1)?.[0]?.winner != null
}

export function table(draw: Draw, rounds = bracket(draw)) {
  const rows = new Map(
    draw.entrants.map(({ id }) => [
      id,
      { id, rank: 0, points: 0, wins: 0, draws: 0, losses: 0, byes: 0, tiebreak: 0 },
    ]),
  )
  for (const round of rounds)
    for (const m of round) {
      if (m.bye) {
        if (draw.format === 'swiss') {
          const free = rows.get((m.a || m.b)!)!
          free.byes++
          free.points++
        }
        continue
      }
      if (m.winner === null) continue
      for (const id of [m.a!, m.b!]) {
        const row = rows.get(id)!
        if (m.winner === id) {
          row.wins++
          row.points++
        } else if (m.winner === 0) {
          row.draws++
          row.points += 0.5
        } else row.losses++
      }
    }
  // Buchholz for Swiss, Sonneborn–Berger for Round Robin. Byes have no opponent.
  for (const round of rounds)
    for (const { a, b, winner } of round) {
      if (!a || !b || winner === null) continue
      const one = rows.get(a)!,
        two = rows.get(b)!
      const factor = (id: number) =>
        draw.format === 'swiss' || winner === id ? 1 : winner === 0 ? 0.5 : 0
      one.tiebreak += two.points * factor(a)
      two.tiebreak += one.points * factor(b)
    }
  const ranked = Array.from(rows.values()).sort((a, b) => b.points - a.points || b.tiebreak - a.tiebreak)
  ranked.forEach((row, i) => {
    const prev = ranked[i - 1]
    row.rank = prev && prev.points === row.points && prev.tiebreak === row.tiebreak ? prev.rank : i + 1
  })
  return ranked
}

export function champions(t: Tournament, rounds = bracket(t)) {
  if (t.status !== 'finished') return []
  const final = rounds.at(-1)?.[0]
  if (!pointsEvent(t) && final?.winner === 0 && final.a && final.b) return [final.a, final.b]
  const winner = final?.winner
  return pointsEvent(t)
    ? table(t, rounds)
        .filter((p) => p.rank === 1)
        .map((p) => p.id)
    : winner
      ? [winner]
      : []
}
