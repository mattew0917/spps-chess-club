// Fictional test fixtures only. This file is not imported by the production app.
import type { Club, Game, Mode, Player } from './club'
const names = [
  'Alex Kim',
  'Sophie Lee',
  'Daniel Park',
  'Mina Choi',
  'Ethan Han',
  'Olivia Jung',
  'Noah Lim',
  'Jamie Song',
]
const lines = [
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O d3 8. Qb3 Qf6 9. e5 Qg6 10. Re1 Nge7 11. Ba3 b5 12. Qxb5 Rb8 13. Qa4 Bb6 14. Nbd2 Bb7 15. Ne4 Qf5 16. Bxd3 Qh5 17. Nf6+ gxf6 18. exf6 Rg8 19. Rad1 Qxf3 20. Rxe7+ Nxe7 21. Qxd7+ Kxd7 22. Bf5+ Ke8 23. Bd7+ Kf8 24. Bxe7#',
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#',
  '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Na5 10. Bc2 c5 11. d4 Qc7 12. Nbd2 Bd7 13. Nf1 Rfe8 14. Ng3 g6 15. Bg5 h6 16. Bxh6',
]
export function examples(now: number): Club & { history: Game[][] } {
  const players: Player[] = names.map((name, i) => ({
    name,
    handle: name.replace(' ', '') + '64',
    id: i + 1,
    admin: i ? 0 : 1,
    synced: now,
    older: false,
    wins: {},
    rapid: 1292 - i * 16,
    blitz: 1171 + i * 32,
    bullet: 1025 + i * 13,
  }))
  const history: Game[][] = players.map(() => [])
  let n = 0
  function game(w: number, l: number, mode: Mode, ended: number, draw = false) {
    const idx = draw ? 2 : n % 2,
      white = idx === 1 ? l : w,
      black = idx === 1 ? w : l,
      result = ['1-0', '0-1', '1/2-1/2'][idx]
    const pgn =
      '[White "' +
      names[white] +
      '"]\n[Black "' +
      names[black] +
      '"]\n[Result "' +
      result +
      '"]\n\n' +
      lines[idx] +
      ' ' +
      result
    const id = String(++n)
    for (const [i, j] of [
      [w, l],
      [l, w],
    ]) {
      history[i].push({
        game_id: id,
        pgn,
        opponent: players[j].handle!,
        rating: players[j][mode] || null,
        color: i === white ? 'white' : 'black',
        mode,
        clock: mode === 'rapid' ? '10 + 0' : mode === 'blitz' ? '3 + 2' : '1 + 0',
        result: draw ? 'Draw' : i === w ? 'Win' : 'Loss',
        ended,
        club: 1,
      })
    }
    if (!draw) players[w].wins[mode] = (players[w].wins[mode] || 0) + 1
  }
  const hour = 3600000
  game(0, 2, 'rapid', now - 2 * hour)
  game(1, 0, 'blitz', now - 5 * hour)
  game(0, 3, 'rapid', now - 24 * hour, true)
  game(0, 4, 'rapid', now - 26 * hour)
  game(0, 5, 'bullet', now - 31 * hour)
  game(6, 0, 'rapid', now - 47 * hour)
  game(0, 7, 'rapid', now - 48 * hour)
  game(3, 0, 'rapid', now - 54 * hour)
  ;[15, 24, 21, 18, 12, 10, 8, 6].forEach((wins, i) => {
    for (let k = 0; k < wins; k++)
      game(
        i,
        (i + 1 + (k % 7)) % 8,
        (['rapid', 'blitz', 'rapid', 'bullet'] as Mode[])[k % 4],
        now - (120 + 4 * n) * hour,
      )
  })
  const tasks = [
    {
      id: -1,
      title: 'Play 10 rapid games',
      notes:
        'Complete ten rapid games on Chess.com. After each game, review one position where you could have made a better move.',
      mode: 'rapid' as Mode,
      target: 10,
      start: now - 72 * hour,
      due: now + 96 * hour,
      counts: {},
    },
    {
      id: -2,
      title: 'Play 5 blitz games',
      notes: 'Practice making decisions with less time on the clock.',
      mode: 'blitz' as Mode,
      target: 5,
      start: now - 720 * hour,
      due: now - 73 * hour,
      counts: {},
    },
  ]
  for (const t of tasks)
    t.counts = Object.fromEntries(
      history.map((list, i) => [
        i + 1,
        list.filter((g) => g.mode === t.mode && g.ended >= t.start && g.ended <= t.due).length,
      ]),
    )
  return { revision: 0, self: 1, sample: true, tasks, games: history[0], players, more: false, history }
}
