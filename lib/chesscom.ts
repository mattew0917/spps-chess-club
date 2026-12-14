import { modes, type Mode, type Game } from './club.ts'
export class ClubError extends Error {}
export async function readPublic(handle: string, route: string) {
  let res: Response
  try {
    res = await fetch(
      'https://api.chess.com/pub/player/' + encodeURIComponent(handle.toLowerCase()) + route,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'SPPSChessClub/2.0 (school club game importer)',
        },
        signal: AbortSignal.timeout(15000),
        redirect: 'follow',
      },
    )
  } catch {
    throw new ClubError('Chess.com could not be reached. Please try again later.')
  }
  if (res.status === 404)
    throw new ClubError('Chess.com could not find this player or archive. Check the username.')
  if (res.status === 429)
    throw new ClubError('Chess.com is busy. Please wait a minute before syncing again.')
  if (!res.ok) throw new ClubError('Chess.com declined the request. Please try syncing later.')
  try {
    return (await res.json()) as any
  } catch {
    throw new ClubError('Could not read the Chess.com response. Try again in a few minutes.')
  }
}
export function summary(stats: any) {
  const ratings: Record<string, number | null> = {}
  for (const mode of modes) {
    const data = stats['chess_' + mode]
    ratings[mode] = Number(data?.last?.rating) || null
  }
  return { ratings }
}
export function parseGames(data: any, handle: string) {
  const games: Game[] = []
  for (const g of data.games || []) {
    if (g.rules !== 'chess' || !g.end_time || !modes.includes(g.time_class) || !g.white || !g.black)
      continue
    const white = g.white.username.toLowerCase() === handle.toLowerCase()
    const [a, b] = white ? [g.white, g.black] : [g.black, g.white]
    if (a.username.toLowerCase() !== handle.toLowerCase()) continue
    const control = String(g.time_control).split('+')
    const clock =
      g.time_class === 'daily'
        ? Math.round(Number(control[0].split('/').pop()) / 86400) + 'd'
        : (Number(control[0]) / 60).toLocaleString('en-US', { maximumFractionDigits: 2 }) +
          ' + ' +
          (Number(control[1]) || 0)
    games.push({
      game_id: String(g.uuid || g.url),
      pgn: g.pgn || '',
      opponent: b.username,
      rating: b.rating || null,
      color: white ? 'white' : 'black',
      mode: g.time_class as Mode,
      clock,
      result: a.result === 'win' ? 'Win' : b.result === 'win' ? 'Loss' : 'Draw',
      ended: g.end_time * 1000,
    })
  }
  return games
}
export const monthOf = (ms: number) => new Date(ms).toISOString().slice(0, 7).replace('-', '/')
