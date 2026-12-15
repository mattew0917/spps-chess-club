import type { Mode } from './club.ts'

export const maxPlayers = 64
export type Entrant = { id: number; alias?: string }
export type Draw = {
  entrants: Entrant[]
  slots: (number | null)[]
  winners: Record<string, number>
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

export function downstream(rounds: Match[][], key: string) {
  let [round, index] = key.split('-').map(Number)
  const affected: Match[] = []
  while (++round < rounds.length) {
    index = Math.floor(index / 2)
    const match = rounds[round][index]
    if (match.winner) affected.push(match)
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
