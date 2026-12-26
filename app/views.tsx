import { photoUrl } from './api'
import { useEffect, useState, type ReactNode } from 'react'
import {
  Trophy,
  ChartNoAxesCombined,
  Clock3,
  ClipboardCheck,
  CalendarDays,
  ChevronDown,
  Info,
  Swords,
  ChevronRight,
  Check,
  CalendarClock,
  ChessKnight,
  ExternalLink,
  Users,
  RefreshCw,
} from 'lucide-react'
import {
  modes,
  initialElo,
  label,
  display,
  playerName,
  rating,
  standings,
  type Task,
  type Player,
  type Filter,
  type Game,
  type TournamentGame,
  type Club,
} from '../lib/club'
export const shortDate = (time: number) =>
  new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export const localTime = (time: number) =>
  new Date(time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const dateTime = (time: number) => shortDate(time) + ', ' + localTime(time)
export const isoDay = (d: Date) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
function ProfilePhoto({ player, version, size }: { player: Player; version: string; size: number }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let active = true
    photoUrl(player.id, version)
      .then((src) => {
        if (active) setUrl(src)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [player.id, version])
  if (!url) return <Avatar player={{ ...player, avatar: 'initials' }} size={size} />
  return (
    <img className="avatar" alt="" width={size} height={size} src={url} onError={() => setUrl('')} />
  )
}
export function Avatar({ player: p, size = 36 }: { player: Player; size?: number }) {
  const color = ['#c4dfff', '#ffe7b4', '#ffd4ba', '#dcd2ff', '#bde9db', '#fed8ec'][p.id % 6]
  if (p.avatar === 'photo' && p.photo)
    return <ProfilePhoto key={p.photo} player={p} version={p.photo} size={size} />
  if (p.avatar && p.avatar !== 'initials' && p.avatar !== 'photo')
    return (
      <span
        className="avatar cg-wrap"
        aria-hidden="true"
        style={{ width: size, height: size, background: color }}
      >
        <span className={'board-piece white ' + p.avatar} style={{ width: '94%', height: '94%' }} />
      </span>
    )
  return p.name ? (
    <img
      src={'/player-' + p.id + '.svg'}
      style={{ width: size, height: size }}
      className="avatar"
      alt=""
    />
  ) : (
    <span
      className="avatar initials"
      style={{ width: size, height: size, background: color, fontSize: size * 0.41 }}
    >
      {Array.from(playerName(p)).slice(0, 2).join('').toUpperCase()}
    </span>
  )
}
export function Format({ value, onChange }: { value: Filter; onChange: (m: Filter) => void }) {
  return (
    <div className="with-select">
      <select
        aria-label="Game format"
        value={value}
        onChange={(e) => onChange(e.target.value as Filter)}
      >
        <option value="all">All formats</option>
        {modes.map((m) => (
          <option value={m} key={m}>
            {label(m)}
          </option>
        ))}
      </select>
      <ChevronDown />
    </div>
  )
}
function Medal({ rank }: { rank: number }) {
  if (rank > 3) return <span className="place">{rank}</span>
  const [light, base, dark, ink] = [
    ['#fff5ac', '#ffc442', '#d58c06', '#714106'],
    ['#f5f7fc', '#d2dcea', '#98a9c0', '#444f67'],
    ['#ffe2b8', '#f2ab78', '#c27545', '#713816'],
  ][rank - 1]
  return (
    <svg className="medal" viewBox="0 0 34 38" aria-label={'Rank ' + rank} role="img">
      <path fill={dark} d="M7 2h7l6 10-6 4zM27 2h-7l-6 10 6 4z" />
      <path fill={base} d="M10 2h3l6 10-2 2zM24 2h-3l-6 10 2 2z" />
      <circle cx="17" cy="22" r="13" fill={base} stroke={dark} strokeWidth="1.3" />
      <path d="M5 22a12 12 0 0 1 23-5" fill="none" stroke={light} strokeWidth="2" />
      <circle cx="17" cy="22" r="9.8" fill="none" stroke={dark} strokeWidth="1" />
      <text x="17" y="27" textAnchor="middle" fill={ink} fontSize="14" fontWeight="800">
        {rank}
      </text>
    </svg>
  )
}
export function PlayerLabel({ player, format = 'all' }: { player: Player; format?: Filter }) {
  const chessComRating = rating(player, format)
  return (
    <span className="playerLabel">
      <b>{display(player)}</b>
      {chessComRating !== 'Unrated' && (
        <span className="elo" title="Chess.com rating" aria-label={'Chess.com ' + chessComRating}>
          {chessComRating}
        </span>
      )}
    </span>
  )
}
export function Ranking({
  club,
  open,
  all,
  filter,
  setFilter,
  busy,
  sync,
}: {
  club: Club
  open: (id: number) => void
  all?: () => void
  filter: Filter
  setFilter: (m: Filter) => void
  busy: boolean
  sync?: (id: number) => void
}) {
  const rows = standings(club.players, filter)
  const show = all ? rows.slice(0, 5) : rows
  if (all && rows.some((r) => r.p.id === club.self) && !show.some((r) => r.p.id === club.self))
    show.push(rows.find((r) => r.p.id === club.self)!)
  return (
    <section className={'panel ranking ' + (all ? 'compact' : 'full')}>
      <div className="panelTop">
        {all ? (
          <>
            <h2>
              <Trophy className="cup" />
              Leaderboard
            </h2>
            <button className="link" onClick={all}>
              View all
            </button>
          </>
        ) : (
          <>
            <h2>
              <Users className="blue" />
              {rows.length} {rows.length === 1 ? 'member' : 'members'}
            </h2>
            <Format value={filter} onChange={setFilter} />
          </>
        )}
      </div>
      <div className="rankRow tableHead">
        <span>Rank</span>
        <span>Member</span>
        {!all && (
          <>
            <span className="ratedStat">Matches</span>
            <span className="ratedStat">Last change</span>
          </>
        )}
        <span>Club Elo</span>
      </div>
      {show.map(({ p, elo, games, change, rank }, i) => (
        <div
          key={p.id}
          className={
            'rankLine ' + (p.id === club.self ? 'mine' : '') + (all && i === 5 ? ' separate' : '')
          }
        >
          <button className="rankRow" onClick={() => open(p.id)}>
            {rank ? (
              <Medal rank={rank} />
            ) : (
              <span className="place muted" aria-label="Unranked">
                —
              </span>
            )}
            <span className="person">
              <Avatar player={p} />
              <PlayerLabel player={p} format={filter} />
              {p.id === club.self && <small>You</small>}
            </span>
            {!all && (
              <>
                <span className="ratedStat">{games}</span>
                <span
                  className={'ratedStat eloChange' + (change > 0 ? ' gain' : change < 0 ? ' loss' : '')}
                >
                  {games ? (change > 0 ? '+' : '') + change : '—'}
                </span>
              </>
            )}
            {rank ? (
              <strong>{elo}</strong>
            ) : (
              <span className="unratedElo" title="Starting Elo · unranked">
                {initialElo}
              </span>
            )}
          </button>
        </div>
      ))}
      {!show.length && <div className="empty">No members to display yet.</div>}
      <div className="rankNote">
        <Info />
        {all ? (
          'Elo updates when a tournament ends. Only matches between members count.'
        ) : (
          <span>
            Club Elo starts at {initialElo} and updates when a tournament ends. Only matches between two
            members in completed tournaments count. Friendly games, byes and guest matches are unrated.{' '}
            {filter !== 'all' && 'This view uses only ' + label(filter) + ' tournaments.'}
          </span>
        )}
      </div>
      {sync && (
        <button className="link refreshTeam" disabled={busy} onClick={() => sync(0)}>
          <RefreshCw />
          Sync Chess.com profiles
        </button>
      )}
    </section>
  )
}
export function GameList({
  title = 'Recent games',
  games,
  players,
  analyze,
  reviewClub,
  pending,
  profile,
  action,
  footer,
}: {
  title?: string
  games: (Game | TournamentGame)[]
  players: Player[]
  reviewClub?: (g: TournamentGame) => void
  pending?: boolean
  analyze?: (g: Game) => void
  profile: (id: number) => void
  action?: ReactNode
  footer?: ReactNode
}) {
  return (
    <section className={analyze ? 'panel games' : 'panel games guestGames'}>
      <div className="panelTop">
        <h2>
          <Swords className="blue" />
          {title}
        </h2>
        {action}
      </div>
      <div className="gameRow tableHead">
        <span>Opponent</span>
        <span>Result</span>
        <span>Format</span>
        <span>Date</span>
        <span />
      </div>
      {!pending && !games.length && (
        <div className="empty">
          {analyze
            ? 'Completed games will appear here after a Chess.com sync.'
            : 'No games between club members yet.'}
        </div>
      )}
      {games.map((g) => {
        const tournament = 'event' in g
        const other = tournament
          ? players.find((p) => p.id === g.opponent)
          : players.find((p) => p.handle?.toLowerCase() === g.opponent.toLowerCase())
        const name = other ? display(other) : tournament ? 'Member ' + g.opponent : g.opponent
        const available = tournament ? !!g.white : !!g.pgn
        return (
          <div className="gameRow" key={g.game_id}>
            <div className="gameOpponent">
              {other ? (
                <button className="person" onClick={() => profile(other.id)}>
                  <Avatar player={other} size={34} />
                  <PlayerLabel player={other} format={g.mode} />
                </button>
              ) : (
                <span className="person">
                  <span className="avatar initials">
                    <ChessKnight />
                  </span>
                  <span className="playerLabel">
                    <b>{name}</b>
                    {!tournament && g.rating && (
                      <span className="elo">
                        {label(g.mode)} {g.rating}
                      </span>
                    )}
                  </span>
                </span>
              )}
              {tournament && (
                <a href={'#tournaments/' + g.event}>
                  {g.title} · Game {Number(g.ref.split('.')[1]) + 1}
                </a>
              )}
            </div>
            <span className={'result ' + g.result}>{g.result}</span>
            <span className="gameFormat" title={tournament ? undefined : g.clock}>
              <Clock3 />
              {label(g.mode)}
            </span>
            <time title={new Date(g.ended).toLocaleString()}>{shortDate(g.ended)}</time>
            {analyze && (
              <button
                className="analyze"
                aria-label={
                  available
                    ? 'Analyze game against ' + name
                    : 'No PGN available for game against ' + name
                }
                disabled={!available || pending}
                title={available ? 'Analyze game' : 'No PGN available'}
                onClick={() => (tournament ? reviewClub?.(g) : analyze(g))}
              >
                <ChartNoAxesCombined />
                <span>Analyze</span>
              </button>
            )}
          </div>
        )
      })}
      {footer}
    </section>
  )
}
export function Progress({ count, target }: { count: number; target: number }) {
  const pct = Math.min(100, Math.floor((count / target) * 100))
  return (
    <div className="progress">
      <div>
        <span>
          <strong>{count}</strong> / {target} games
        </span>
        <b>
          {pct === 100 ? (
            <>
              <Check />
              Complete
            </>
          ) : (
            pct + '%'
          )}
        </b>
      </div>
      <div
        className="track"
        role="progressbar"
        aria-label="Games completed"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div style={{ width: pct + '%' }} />
      </div>
    </div>
  )
}
export function Feature({
  club,
  task,
  details,
  create,
  link,
  review,
}: {
  club: Club
  task?: Task
  details: () => void
  create: () => void
  link: () => void
  review: () => void
}) {
  const p = club.players.find((p) => p.id === club.self)!
  const done = task && (task.counts[p.id] || 0) >= task.target
  return (
    <section className="feature">
      <div className="art">
        <img src="/tournament-boards.webp" alt="" />
      </div>
      <div className="featureContent">
        {task ? (
          <>
            <h2>{task.title}</h2>
            <div className="due">
              <CalendarDays />
              Due{' '}
              {new Date(task.due).toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}
            </div>
            <Progress count={task.counts[p.id] || 0} target={task.target} />
            <button className="primary" onClick={details}>
              <ClipboardCheck />
              {done ? 'Review assignment' : 'View assignment'}
            </button>
          </>
        ) : (
          <>
            <h2>
              {p.admin ? 'Set a club assignment' : !p.handle ? 'Track your games' : 'You’re caught up'}
            </h2>
            <p>
              {p.admin
                ? 'Set a game target for one member or the whole club.'
                : !p.handle
                  ? 'Connect your Chess.com username to track your games.'
                  : 'No assignments are due. Review a game while you wait.'}
            </p>
            <button className="primary" onClick={p.admin ? create : p.handle ? review : link}>
              {p.admin ? 'Create assignment' : p.handle ? 'Open analysis' : 'Connect Chess.com'}
            </button>
          </>
        )}
      </div>
    </section>
  )
}
export function AnalysisTile({ open }: { open: () => void }) {
  const pieces = [
    'rook black',
    'knight black',
    'bishop black',
    'queen black',
    'pawn black',
    'pawn black',
    '',
    'pawn black',
    '',
    '',
    'pawn black',
    '',
    '',
    'bishop white',
    '',
    '',
    'pawn white',
    '',
    'pawn white',
    'pawn white',
  ]
  return (
    <button className="tile" onClick={open}>
      <span className="miniBoard cg-wrap" aria-hidden>
        {pieces.map((p, i) => (
          <span className={'board-piece ' + p} key={i} />
        ))}
      </span>
      <span>
        <strong>Game analysis</strong>
        <span>Review with Stockfish</span>
        <b>
          Open board
          <ChevronRight />
        </b>
      </span>
    </button>
  )
}
function audience(club: Club, task: Task) {
  if (task.assignee == null) return 'All members'
  if (task.assignee === club.self) return 'Only you'
  const player = club.players.find((p) => p.id === task.assignee)
  return player ? display(player) : 'Inactive member #' + task.assignee
}
export function TaskList({ club, open }: { club: Club; open: (t: Task) => void }) {
  const [past, toggle] = useState(false)
  const tasks = club.tasks
    .filter((t) => t.due < Date.now() === past)
    .sort((a, b) => (a.due - b.due) * (past ? -1 : 1))
  return (
    <section className="panel taskList">
      <div className="tabbar">
        {['Active', 'Past'].map((s, i) => (
          <button className={past === !!i ? 'selected' : ''} key={s} onClick={() => toggle(!!i)}>
            {s}
          </button>
        ))}
      </div>
      {tasks.map((t) => (
        <button key={t.id} className="taskRow" onClick={() => open(t)}>
          <div>
            <strong>{t.title}</strong>
            <span>
              <Users />
              {audience(club, t)}
            </span>
            <span>
              <CalendarClock />
              {past ? 'Ended' : 'Due'} {dateTime(t.due)} · {label(t.mode)}
            </span>
          </div>
          <Progress count={t.counts[t.assignee ?? club.self] || 0} target={t.target} />
          <ChevronRight />
        </button>
      ))}
      {tasks.length === 0 && (
        <div className="empty">
          {past
            ? 'Past assignments appear here after the deadline.'
            : 'There are no active assignments.'}
        </div>
      )}
    </section>
  )
}
export function TaskDetails({
  task,
  club,
  edit,
  remove,
  open,
  connect,
  sync,
  busy,
}: {
  task: Task
  club: Club
  edit: () => void
  remove: () => void
  open: (id: number) => void
  connect: () => void
  sync: () => void
  busy: boolean
}) {
  const p = club.players.find((p) => p.id === club.self)!
  const mine = task.assignee == null || task.assignee === p.id
  const count = task.counts[task.assignee ?? p.id] || 0
  return (
    <>
      <div className="pageHeading">
        <h1>{task.title}</h1>
        {p.admin && !club.sample && (
          <div className="actions">
            <button className="outline danger" onClick={remove}>
              Delete
            </button>
            <button className="primary" onClick={edit}>
              Edit assignment
            </button>
          </div>
        )}
      </div>
      <div className="detailGrid">
        <div className="panel taskInfo">
          <h2>
            <ClipboardCheck className="blue" />
            {mine ? 'Your progress' : 'Assigned player’s progress'}
          </h2>
          <Progress target={task.target} count={count} />
          <p>
            <b>Goal</b> · Play {task.target} {task.mode === 'all' ? '' : label(task.mode)}{' '}
            {task.target === 1 ? 'game' : 'games'}
          </p>
          <p>
            <b>Assigned to</b> · {audience(club, task)}
            <br />
            <b>Start</b> · {dateTime(task.start)}
            <br />
            <b>Due</b> · {dateTime(task.due)}
          </p>
          {task.notes && <p className="notes">{task.notes}</p>}
          <p>
            Synced Chess.com games against any opponent count during the assignment period, starting when
            the player connects. Only club tournament results affect Elo.
          </p>
          {mine && (
            <div className="actions">
              {task.due > Date.now() && (
                <a
                  className="primary"
                  href="https://www.chess.com/play/online"
                  target="_blank"
                  rel="noreferrer"
                >
                  Play on Chess.com
                  <ExternalLink />
                </a>
              )}
              <button
                className="outline"
                disabled={busy}
                onClick={!p.handle || club.sample ? connect : sync}
              >
                {!p.handle || club.sample ? 'Connect Chess.com' : 'Sync games'}
              </button>
            </div>
          )}
        </div>
        {p.admin && (
          <section className="panel classList">
            <h2>Member progress</h2>
            {task.assignee && !club.players.some((m) => m.id === task.assignee) && (
              <p className="empty">This member’s access is paused.</p>
            )}
            {club.players
              .filter((m) => task.assignee == null || m.id === task.assignee)
              .map((member) => (
                <button className="row" key={member.id} onClick={() => open(member.id)}>
                  <Avatar player={member} />
                  <PlayerLabel player={member} format={task.mode} />
                  <span className="push">
                    {task.counts[member.id] || 0} / {task.target}
                  </span>
                  {(task.counts[member.id] || 0) >= task.target && <Check className="green" />}
                </button>
              ))}
          </section>
        )}
      </div>
    </>
  )
}
