export const schoolGrades: readonly number[] = [9, 10, 11, 12]
export const modes = ['rapid', 'blitz', 'bullet', 'daily'] as const
export type Mode = (typeof modes)[number]
export type Filter = Mode | 'all'
export const reviewLimit = 50
export const initialElo = 1000
export const eloK = 32
export type ClubRating = { elo: number; games: number; change: number }
export type ClubRatings = Partial<Record<Filter, ClubRating>>
export type Player = {
  id: number
  handle: string | null
  admin: number
  synced: number | null
  ratings: ClubRatings
  name?: string
  nickname?: string | null
  grade?: number | null
  bio?: string | null
  avatar?: string | null
  photo?: string | null
  favorite?: string | null
  older: boolean
  joined?: number
} & Partial<Record<Mode, number | null>>
export type Game = {
  game_id: string
  opponent: string
  rating: number | null
  color: 'white' | 'black'
  mode: Mode
  clock: string
  result: 'Win' | 'Loss' | 'Draw'
  ended: number
  pgn: string
  club?: number
}
export type TournamentGame = Pick<Game, 'game_id' | 'mode' | 'result' | 'ended'> & {
  opponent: number
  event: number
  title: string
  version: number
  ref: string
  white?: number
}
export type Opponent = {
  opponent: string | number
  wins: number
  draws: number
  losses: number
}
export type MatchPage = {
  games: (TournamentGame | Game)[]
  more: boolean
  opponents?: Opponent[]
}
export type Task = {
  id: number
  assignee?: number | null
  title: string
  notes: string
  mode: Filter
  target: number
  start: number
  due: number
  counts: Record<number, number>
}
export type AboutPage = {
  version: number
  title: string
  intro: string
  body: string
}
export const aboutLimits = { title: 80, intro: 380, body: 4000 }
export const defaultAbout: AboutPage = {
  version: 0,
  title: 'SPPS Chess Club',
  intro:
    'We’re a chess club for SPPS students in grades 9–12. Come play a game, try a new opening or bring a position you couldn’t figure out.',
  body: 'We play each other on Chess.com and run club tournaments. Our leaderboard updates when each tournament ends. Only matches between two members count toward club Elo. Friendly games and Chess.com ratings have no effect.\n\nBetween games, use the opening dictionary to learn a new line or bring a game to the analysis board. Guests can practice here too. To become a member, ask a club admin for an invite code.',
}
export type Club = {
  about?: AboutPage
  owner?: boolean
  revision: number
  needsGrade?: boolean
  management?: RosterRecord[]
  guest?: boolean
  code?: string
  inviteExpires?: number
  self: number
  players: Player[]
  tasks: Task[]
  games: Game[]
  sample: boolean
  more: boolean
}
export const label = (mode: Filter) =>
  mode === 'all' ? 'All formats' : mode.charAt(0).toUpperCase() + mode.slice(1)
export const playerName = (p: Player) =>
  p.name || p.nickname || p.handle || (p.admin ? 'Club admin' : 'Member ' + p.id)
export const display = (p: Player) => playerName(p) + (p.grade ? ' (G' + p.grade + ')' : '')
export function rating(p: Player, filter: Filter = 'all') {
  const mode = filter === 'all' ? modes.find((m) => p[m]) : filter
  return mode && p[mode] ? label(mode) + ' ' + p[mode] : 'Unrated'
}
export function standings(players: Player[], filter: Filter = 'all') {
  let rank = 0
  let last: number | undefined
  return players
    .map((p) => ({ p, record: p.ratings?.[filter] }))
    .sort(
      (a, b) =>
        Number(!!b.record) - Number(!!a.record) ||
        (b.record?.elo ?? 0) - (a.record?.elo ?? 0) ||
        display(a.p).localeCompare(display(b.p)) ||
        a.p.id - b.p.id,
    )
    .map(({ p, record }, i) => {
      if (record && last !== record.elo) rank = i + 1
      last = record?.elo
      return {
        p,
        rank: record ? rank : null,
        elo: record?.elo ?? initialElo,
        games: record?.games ?? 0,
        change: record?.change ?? 0,
      }
    })
}

export const avatars = ['initials', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'] as const
export const topics = ['Suggestion', 'Report a problem', 'Club question', 'Other'] as const
export type Feedback = {
  id: number
  author: number
  handle: string | null
  category: string
  message: string
  created: number
  sent: number | null
  provider_id?: string | null
  recipient_hint?: string | null
}
export type Inbox = {
  entries: Feedback[]
  more: boolean
  configured: boolean
  recipient?: string
  testSender?: boolean
}
export type EmailTest = { providerId: string; subject: string; recipient: string }
export type Receipt = { emailed: boolean }

export type RosterRecord = {
  role: 'owner' | 'admin' | 'member'
  id: number
  handle: string | null
  requested: number
  membership: 'active' | 'suspended'
}
