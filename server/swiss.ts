import matching from 'edmonds-blossom-fixed'
import {
  bracket,
  drawSlots,
  eventRounds,
  pointsEvent,
  roundRobin,
  shuffled,
  table,
  type Draw,
} from '../lib/tournaments.ts'

// Keep a private completion for very long Swiss events. Once more than half
// the field has been played, an otherwise valid pairing can strand two odd
// groups of opponents. The reserve guarantees we can finish without repeats.
export function start(draw: Draw) {
  if (!pointsEvent(draw)) {
    draw.slots = drawSlots(draw.entrants)
    return
  }
  const seed = shuffled(draw.entrants)
  draw.slots = seed
  draw.roundLimit = eventRounds(draw.format!, seed.length, draw.roundLimit)
  const schedule = roundRobin(seed)
  if (draw.format === 'round-robin') {
    draw.pairings = schedule
    return
  }
  draw.pairings = [schedule[0]]
  if (draw.roundLimit > Math.ceil(seed.length / 2)) return schedule.slice(1, draw.roundLimit)
}

export function pairSwiss(draw: Draw, reserve?: number[][]) {
  const rounds = bracket(draw)
  const ids = draw.slots.map((id) => id!)
  if (ids.length % 2) ids.push(0)
  const scores = new Map(table(draw, rounds).map((p) => [p.id, p.points]))
  const balance = new Map(ids.map((id) => [id, 0]))
  const spent = new Map(ids.map((id) => [id, new Set<number>()]))
  function use(row: number[]) {
    for (let i = 0; i < row.length; i += 2) {
      const a = row[i],
        b = row[i + 1]
      spent.get(a)!.add(b)
      spent.get(b)!.add(a)
    }
  }
  for (const row of draw.pairings!) use(row)
  for (const round of rounds)
    for (const { a, b } of round) {
      if (!a || !b) continue
      balance.set(a, balance.get(a)! + 1)
      balance.set(b, balance.get(b)! - 1)
    }
  const score = (id: number) => scores.get(id) ?? 0
  // Match the whole field together. The virtual player (0) gives a single
  // point to a low scorer who has not received a bye in any previous round.
  function cost(a: number, b: number) {
    if (!a || !b) return score(a || b) * 1000000
    const gap = score(a) - score(b)
    const colors = Math.abs(balance.get(a)! - balance.get(b)!)
    return 1000 * gap * gap - Math.min(colors, 4)
  }
  function next(weighted: boolean) {
    const edges: [number, number, number][] = []
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        if (!spent.get(ids[i])!.has(ids[j]))
          edges.push([i, j, weighted ? 64000001 - cost(ids[i], ids[j]) : 1])
      }
    const mates = matching(edges, true)
    if (mates.length !== ids.length || mates.some((m) => m < 0)) return
    const row: number[] = []
    for (let i = 0; i < mates.length; i++) if (i < mates[i]) row.push(ids[i], ids[mates[i]])
    return row
  }
  let row = next(true)!
  let plan: number[][] | undefined
  const left = draw.roundLimit! - rounds.length - 1
  if (reserve && left > 0) {
    const trial: number[][] = []
    use(row)
    while (trial.length < left) {
      const candidate = next(false)
      if (!candidate) break
      trial.push(candidate)
      use(candidate)
    }
    if (trial.length === left) plan = trial
    else {
      const total = (row: number[]) =>
        row.reduce((sum, a, i) => (i % 2 ? sum : sum + cost(a, row[i + 1])), 0)
      const [best, ...rest] = reserve.slice().sort((a, b) => total(a) - total(b))
      row = best
      plan = rest
    }
  }
  const boards: number[][] = []
  for (let i = 0; i < row.length; i += 2) {
    const a = row[i],
      b = row[i + 1]
    const difference = balance.get(a)! - balance.get(b)!
    const reverse =
      !a || (!!b && (difference > 0 || (difference === 0 && (rounds.length + i / 2) % 2 === 1)))
    boards.push(reverse ? [b, a] : [a, b])
  }
  // Put the leaders first and the bye last. Pairing order stays fixed after publication.
  const strength = ([a, b]: number[]) => (b ? score(a) + score(b) : -1)
  boards.sort((a, b) => strength(b) - strength(a))
  draw.pairings!.push(boards.flat())
  return plan
}
