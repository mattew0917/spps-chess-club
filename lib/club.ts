export const schoolGrades: readonly number[] = [9, 10, 11, 12]
export const modes = ['rapid', 'blitz', 'bullet', 'daily'] as const
export type Mode = (typeof modes)[number]
export type Filter = Mode | 'all'
export type Player = {
  id: number
  handle: string | null
  admin: number
  synced: number | null
  wins: Partial<Record<Mode, number>>
  name?: string
  nickname?: string | null
  grade?: number | null
  bio?: string | null
  avatar?: string | null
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
export type Task = {
  id: number
  title: string
  notes: string
  mode: Filter
  target: number
  start: number
  due: number
  counts: Record<number, number>
}
export type Club = {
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
export function score(p: Player, filter: Filter = 'all') {
  return (filter === 'all' ? [...modes] : [filter]).reduce<number>((a, b) => a + (p.wins[b] || 0), 0)
}
export function standings(players: Player[], filter: Filter = 'all') {
  let rank = 0,
    last = -1
  return players
    .filter((p) => p.handle)
    .sort((a, b) => score(b, filter) - score(a, filter) || display(a).localeCompare(display(b)))
    .map((p, i) => {
      const wins = score(p, filter)
      if (last !== wins) rank = i + 1
      last = wins
      return { p, wins, rank }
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
  id: number
  handle: string | null
  requested: number
  membership: 'active' | 'suspended'
}
