import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Search, X, Trophy, Globe, ChessKnight } from 'lucide-react'
import {
  display,
  type Club,
  type Player,
  type Game,
  type MatchPage,
  type Opponent,
  type TournamentGame,
} from '../lib/club'
import { request } from './api'
import { Avatar, GameList, PlayerLabel } from './views'
import './performance.css'

type Props = {
  club: Club
  player: Player
  profile: (id: number) => void
  analyze?: (game: Pick<Game, 'pgn' | 'color'> & { eventId?: number }) => void
  online?: boolean
  busy?: boolean
  importOlder?: () => void
}

type Score = Omit<Opponent, 'opponent'>
const total = (s: Score) => s.wins + s.draws + s.losses
const rate = (s: Score) => Math.round((100 * s.wins) / total(s)) + '%'
const results = ['wins', 'draws', 'losses'] as const

export function Performance({ online = false, ...props }: Props) {
  const [chess, select] = useState(online)
  return (
    <div className="performance">
      <div className="tabbar" role="group" aria-label="Match source">
        <button className={!chess ? 'selected' : ''} aria-pressed={!chess} onClick={() => select(false)}>
          <Trophy />
          Club matches
        </button>
        <button className={chess ? 'selected' : ''} aria-pressed={chess} onClick={() => select(true)}>
          <Globe />
          Chess.com games
        </button>
      </div>
      <Records key={String(chess)} {...props} online={chess} />
    </div>
  )
}

function Records({ club, player, online, importOlder, busy, ...props }: Props) {
  const [data, setData] = useState<MatchPage & { revision: number }>()
  const [search, find] = useState('')
  const [limit, show] = useState(5)
  const [against, filter] = useState<Opponent['opponent']>()
  const [error, warn] = useState('')
  const [retry, refresh] = useState(0)
  const history = useRef<HTMLDivElement>(null)
  const path = '?player=' + player.id + '&source=' + (online ? 'chesscom' : 'club')
  useEffect(() => {
    let active = true
    warn('')
    request<MatchPage>(undefined, path)
      .then((page) => {
        if (!active) return
        setData({ ...page, revision: club.revision })
        filter((prev) => (page.opponents?.some((o) => o.opponent === prev) ? prev : undefined))
      })
      .catch((e) => {
        if (active) warn(e.message)
      })
    return () => {
      active = false
    }
  }, [path, club.revision, retry])

  const { records, score } = useMemo(() => {
    const players = new Map<string | number, Player>()
    for (const p of club.players) {
      players.set(p.id, p)
      if (p.handle) players.set(p.handle.toLowerCase(), p)
    }
    const score = { wins: 0, draws: 0, losses: 0 }
    const records = (data?.opponents ?? [])
      .map((row) => {
        for (const key of results) score[key] += row[key]
        const key = row.opponent
        const p = players.get(typeof key === 'number' ? key : key.toLowerCase())
        const name = p ? display(p) : typeof key === 'string' ? key : 'Member ' + key
        return { ...row, player: p, name }
      })
      .sort((a, b) => total(b) - total(a) || a.name.localeCompare(b.name))
    return { records, score }
  }, [data, club.players])

  const term = search.trim().replace(/^@/, '').toLowerCase()
  const found = term
    ? records.filter(
        (r) => r.name.toLowerCase().includes(term) || r.player?.handle?.toLowerCase().includes(term),
      )
    : records
  const selected = records.find((r) => r.opponent === against)
  const count = total(score)
  const source = online
    ? club.guest
      ? 'Up to 10 recent Chess.com games between club members.'
      : 'All imported Chess.com games, including friendlies.'
    : 'Member vs. member games in finished club tournaments.'

  function open(opponent: Opponent['opponent']) {
    filter(opponent)
    history.current?.focus({ preventScroll: true })
    history.current?.scrollIntoView({ block: 'start' })
  }

  if (error)
    return (
      <p className="empty" role="alert">
        {error}{' '}
        <button className="link" onClick={() => refresh((r) => r + 1)}>
          Try again
        </button>
      </p>
    )
  if (!data)
    return (
      <p role="status" className="empty">
        Loading results…
      </p>
    )
  return (
    <>
      <div className="recordNote">
        <span>{source}</span>
        {online && player.older && importOlder && (
          <button className="link" disabled={busy} onClick={importOlder}>
            {busy ? 'Loading…' : 'Import older games'}
          </button>
        )}
      </div>
      {!count ? (
        <p className="empty panel">
          {!online
            ? 'No rated club matches yet.'
            : club.guest
              ? 'No recent games between members.'
              : player.handle
                ? 'No games imported yet. Sync Chess.com to update this record.'
                : 'No Chess.com account linked.'}
        </p>
      ) : (
        <>
          <section className="panel scorePanel" aria-label="Player performance">
            <div className="overall">
              <h2>Overall record</h2>
              <p>
                <b>{count.toLocaleString()}</b> {count === 1 ? 'game' : 'games'} against{' '}
                <b>{records.length.toLocaleString()}</b>{' '}
                {records.length === 1 ? 'opponent' : 'opponents'}
              </p>
              <div className="resultBar" aria-hidden="true">
                {results.map(
                  (key) =>
                    score[key] > 0 && (
                      <span key={key} className={key} style={{ flexGrow: score[key] }} />
                    ),
                )}
              </div>
              <dl>
                {results.map((key) => (
                  <div key={key}>
                    <dt>
                      <i className={key} />
                      {key[0].toUpperCase() + key.slice(1)}
                    </dt>
                    <dd>{score[key].toLocaleString()}</dd>
                  </div>
                ))}
                <div className="winRate">
                  <dt>Win rate</dt>
                  <dd>{rate(score)}</dd>
                </div>
              </dl>
            </div>
            <div className="opponents">
              <div className="panelTop">
                <h2>Head-to-head</h2>
                <label>
                  <Search />
                  <input
                    type="search"
                    aria-label="Find opponent"
                    placeholder="Find opponent"
                    value={search}
                    onChange={(e) => {
                      find(e.target.value)
                      show(5)
                    }}
                  />
                </label>
              </div>
              <div className="opponentRow tableHead" aria-hidden="true">
                <span>Opponent</span>
                <span>Games</span>
                <span>W</span>
                <span>D</span>
                <span>L</span>
                <span>Win %</span>
                <span />
              </div>
              {found.slice(0, limit).map((r) => (
                <button
                  key={r.opponent}
                  className={'opponentRow' + (selected === r ? ' chosen' : '')}
                  onClick={() => open(r.opponent)}
                  aria-label={
                    'View games against ' +
                    r.name +
                    ', ' +
                    r.wins +
                    ' wins, ' +
                    r.draws +
                    ' draws, ' +
                    r.losses +
                    ' losses, ' +
                    rate(r) +
                    ' win rate'
                  }
                >
                  <span className="person">
                    {r.player ? (
                      <>
                        <Avatar player={r.player} size={32} />
                        <PlayerLabel player={r.player} />
                      </>
                    ) : (
                      <>
                        <span className="avatar initials">
                          <ChessKnight />
                        </span>
                        <b>{r.name}</b>
                      </>
                    )}
                  </span>
                  <span>{total(r)}</span>
                  <span>{r.wins}</span>
                  <span>{r.draws}</span>
                  <span>{r.losses}</span>
                  <b>{rate(r)}</b>
                  <ChevronRight />
                </button>
              ))}
              {!found.length && (
                <p className="empty" role="status">
                  No matching opponents.
                </p>
              )}
              {found.length > limit && (
                <button className="more link" onClick={() => show((n) => n + 10)}>
                  More opponents
                  <ChevronDown />
                </button>
              )}
            </div>
          </section>
          <div className="recordHistory" ref={history} tabIndex={-1}>
            <History
              key={JSON.stringify([path, selected?.opponent, data.revision])}
              {...props}
              club={club}
              player={player}
              page={data}
              path={path}
              selected={selected}
              clear={() => filter(undefined)}
            />
          </div>
        </>
      )}
    </>
  )
}

function History({
  club,
  player,
  profile,
  analyze,
  page,
  path,
  selected,
  clear,
}: Props & {
  page: MatchPage
  path: string
  selected?: Opponent & { name: string }
  clear: () => void
}) {
  const [games, list] = useState(selected ? [] : page.games)
  const [more, next] = useState(!selected && page.more)
  const [busy, wait] = useState(!!selected)
  const [error, warn] = useState('')
  const active = useRef(true)
  const query = path + (selected ? '&against=' + encodeURIComponent(selected.opponent) : '')
  useEffect(() => {
    active.current = true
    if (selected) void load()
    return () => {
      active.current = false
    }
  }, [query])
  async function load() {
    wait(true)
    warn('')
    try {
      const nextPage = await request<MatchPage>(undefined, query + '&offset=' + games.length)
      if (active.current) {
        list([...games, ...nextPage.games])
        next(nextPage.more)
      }
    } catch (e) {
      if (active.current) warn((e as Error).message)
    } finally {
      if (active.current) wait(false)
    }
  }
  async function reviewClub(g: TournamentGame) {
    wait(true)
    warn('')
    try {
      const { pgn } = await request<{ pgn: string }>(
        undefined,
        '?tournaments=' + g.event + '&record=' + g.ref + '&version=' + g.version,
      )
      if (active.current)
        analyze?.({ pgn, color: g.white === player.id ? 'white' : 'black', eventId: g.event })
    } catch (e) {
      if (active.current) warn((e as Error).message)
    } finally {
      if (active.current) wait(false)
    }
  }
  return (
    <GameList
      title={selected ? 'Games against ' + selected.name : 'Game history'}
      action={
        selected && (
          <button className="link" onClick={clear}>
            <X />
            All opponents
          </button>
        )
      }
      games={games}
      profile={profile}
      players={club.players}
      analyze={analyze}
      reviewClub={reviewClub}
      pending={busy || (!!error && !games.length)}
      footer={
        <>
          {error && (
            <p className="empty" role="alert">
              {error}{' '}
              {!games.length && (
                <button className="link" onClick={load}>
                  Try again
                </button>
              )}
            </p>
          )}
          {busy ? (
            <p className="empty" role="status">
              Loading games…
            </p>
          ) : (
            more && (
              <button className="more link" onClick={load}>
                Load older games
                <ChevronDown />
              </button>
            )
          )}
        </>
      }
    />
  )
}
