import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  GitFork,
  History,
  Pencil,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { display, label, modes, type Club, type Mode } from '../lib/club'
import {
  bracket,
  downstream,
  maxPlayers,
  roundName,
  type Events,
  type Match,
  type Tournament,
} from '../lib/tournaments'
import { Avatar, PlayerLabel } from './views'
import './tournaments.css'

type Request = <T>(body?: Record<string, unknown>, path?: string) => Promise<T>
type Action = (op: string, data?: Record<string, unknown>) => Promise<void>
const status = {
  open: 'Signups open',
  live: 'In progress',
  finished: 'Completed',
  cancelled: 'Cancelled',
}
const date = (value: number) =>
  new Date(value).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
const archived = (event: Tournament) => event.status === 'finished' || event.status === 'cancelled'

function CreateEvent({ club, busy, run }: { club: Club; busy: boolean; run: Action }) {
  const [signup, setSignup] = useState(true)
  const [mode, setMode] = useState<Mode>('rapid')
  const [selected, select] = useState<number[]>([])
  const [search, filter] = useState('')
  const players = [...club.players].sort((a, b) => display(a).localeCompare(display(b)))
  const chosen = selected.filter((id) => players.some((p) => p.id === id))
  const visible = players.filter((p) =>
    (display(p) + ' ' + (p.handle || '')).toLowerCase().includes(search.trim().toLowerCase()),
  )
  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    run('create', {
      title: form.get('title'),
      mode,
      guests: form.has('guests'),
      signup,
      selected: chosen,
    })
  }
  return (
    <form className="panel eventForm" onSubmit={create}>
      <div className="eventSettings">
        <h2>Tournament details</h2>
        <label>
          Tournament name
          <input name="title" required maxLength={64} placeholder="Spring chess cup" />
        </label>
        <label>
          Game format
          <span className="with-select">
            <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
              {modes.map((m) => (
                <option key={m} value={m}>
                  {label(m)}
                </option>
              ))}
            </select>
            <ChevronDown />
          </span>
        </label>
        <fieldset>
          <legend>How will players join?</legend>
          <label className="eventOption">
            <input type="radio" name="access" checked={signup} onChange={() => setSignup(true)} />
            <span>
              <b>Open signups</b>
              <small>Members can join until you draw the bracket. You can also add members now.</small>
            </span>
          </label>
          {signup && (
            <label className="check allowGuests">
              <input type="checkbox" name="guests" />
              Allow guests to sign up
            </label>
          )}
          <label className="eventOption">
            <input type="radio" name="access" checked={!signup} onChange={() => setSignup(false)} />
            <span>
              <b>Select members and draw now</b>
              <small>Randomly pair the members you choose and start the tournament.</small>
            </span>
          </label>
        </fieldset>
        <p className="hint">
          Single elimination, 2–{maxPlayers} players. Byes are automatic. Ratings don’t affect pairings.
        </p>
      </div>
      <div className="eventRoster">
        <div className="row">
          <h2>Members</h2>
          <button
            type="button"
            className="link push"
            onClick={() => select(chosen.length ? [] : players.slice(0, maxPlayers).map((p) => p.id))}
          >
            {chosen.length
              ? 'Clear selection'
              : players.length > maxPlayers
                ? 'Select first ' + maxPlayers
                : 'Select all'}
          </button>
        </div>
        <label className="eventSearch">
          <Search />
          <input
            type="search"
            value={search}
            onChange={(e) => filter(e.target.value)}
            placeholder="Search members"
            aria-label="Search members"
          />
        </label>
        <div className="memberChoices">
          {visible.map((p) => (
            <label key={p.id}>
              <input
                type="checkbox"
                checked={chosen.includes(p.id)}
                disabled={!chosen.includes(p.id) && chosen.length >= maxPlayers}
                onChange={(e) =>
                  select(e.target.checked ? [...chosen, p.id] : chosen.filter((id) => id !== p.id))
                }
              />
              <Avatar player={p} size={32} />
              <span>
                <PlayerLabel player={p} format={mode} />
                {p.nickname && p.handle && <small>@{p.handle}</small>}
              </span>
            </label>
          ))}
          {!visible.length && <div className="empty">No members found.</div>}
        </div>
      </div>
      <div className="eventSubmit">
        <span role="status">
          {chosen.length} selected{!signup && chosen.length < 2 ? ' · Choose at least two' : ''}
        </span>
        <a className="link push" href="#tournaments">
          Cancel
        </a>
        <button disabled={busy || (!signup && chosen.length < 2)} className="primary">
          {signup ? <UserPlus /> : <Shuffle />}
          {signup ? 'Open signups' : 'Draw bracket'}
        </button>
      </div>
    </form>
  )
}

function entrantName(club: Club, t: Tournament, id: number) {
  const guest = t.entrants.find((p) => p.id === id)?.alias
  const player = club.players.find((p) => p.id === id)
  return guest ? guest + ' (Guest)' : player ? display(player) : 'Member ' + id
}
function Entrant({ club, t, id }: { club: Club; t: Tournament; id: number }) {
  const p = club.players.find((p) => p.id === id)
  const guest = t.entrants.find((e) => e.id === id)?.alias
  if (!p || guest)
    return (
      <span className="playerLabel">
        <b>{guest || 'Member ' + id}</b>
        <span className="elo">{guest ? 'Guest' : club.guest ? 'Unlinked' : 'Inactive'}</span>
      </span>
    )
  return <PlayerLabel player={p} format={t.mode} />
}

function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="result-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody eventDialog">
        <button className="close" aria-label="Close" onClick={close}>
          <X />
        </button>
        <h2 id="result-title">{title}</h2>
        {children}
      </div>
    </dialog>
  )
}

function DeleteTournament({ t, run, busy }: { t: Tournament; run: Action; busy: boolean }) {
  const [selected, select] = useState<Tournament | null>(null)
  const close = () => select(null)
  return (
    <>
      <button
        type="button"
        className="deleteEvent"
        disabled={busy}
        aria-label={'Delete ' + t.title + ' from history'}
        title="Delete from history"
        onClick={() => select(t)}
      >
        <Trash2 aria-hidden="true" /> <span>Delete</span>
      </button>
      {selected && (
        <Dialog title="Delete tournament?" close={close}>
          {selected.version !== t.version ? (
            <p>This tournament changed. Close this window and check the latest results.</p>
          ) : (
            <>
              <p>
                Delete <strong>{selected.title}</strong> from History for everyone? This permanently
                removes its registrations, bracket and results. Club Elo will be recalculated without
                this tournament. Chess.com games will stay the same.
              </p>
              <div className="formActions">
                <button type="button" className="outline" onClick={close}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary red"
                  disabled={busy}
                  onClick={() => {
                    close()
                    run('delete', { id: selected.id, version: selected.version })
                  }}
                >
                  Delete permanently
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  )
}

function DrawBoard({
  t,
  club,
  admin,
  choose,
}: {
  t: Tournament
  club: Club
  admin: boolean
  choose: (match: Match) => void
}) {
  const rounds = bracket(t)
  const [selected, select] = useState(0)
  const board = useRef<HTMLDivElement>(null)
  const step = Math.min(rounds.length - 1, selected)
  function jump(next: number) {
    select(next)
    const view = board.current
    const col = view?.children[next] as HTMLElement | undefined
    if (!view || !col) return
    // Later rounds of a large draw start well below the initial viewport.
    const first = col.querySelector<HTMLElement>('.drawMatch')
    const center = first
      ? first.getBoundingClientRect().top -
        view.getBoundingClientRect().top +
        view.scrollTop +
        first.offsetHeight / 2
      : 0
    view.scrollTo({
      left: col.offsetLeft,
      top: col.offsetWidth ? Math.max(0, center - view.clientHeight / 2) : 0,
    })
  }
  const editable = admin && t.status !== 'cancelled'
  return (
    <div className="drawArea">
      <div className="drawBar">
        <span>
          {editable
            ? 'Select a match to record or correct its winner.'
            : 'Winners advance to the next round.'}
        </span>
        {rounds.length > 1 && (
          <div className="roundNav">
            <button aria-label="Previous round" disabled={!step} onClick={() => jump(step - 1)}>
              <ChevronLeft />
            </button>
            <span className="with-select">
              <select
                aria-label="Go to round"
                value={step}
                onChange={(e) => jump(Number(e.target.value))}
              >
                {rounds.map((r, i) => (
                  <option key={i} value={i}>
                    {roundName(r.length)}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </span>
            <button
              aria-label="Next round"
              disabled={step === rounds.length - 1}
              onClick={() => jump(step + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      <div
        className="bracketView"
        ref={board}
        tabIndex={0}
        role="region"
        aria-label="Tournament bracket"
      >
        {rounds.map((round, i) => (
          <section className={'drawRound' + (step === i ? ' selectedRound' : '')} key={i}>
            <h3>{roundName(round.length)}</h3>
            <div className="drawColumn">
              {round.map((m, j) => {
                const canEdit = editable && !!m.a && !!m.b
                const body = [m.a, m.b].map((id, k) => (
                  <span key={k} className={'seat' + (id && m.winner === id ? ' won' : '')}>
                    {id ? (
                      <Entrant club={club} t={t} id={id} />
                    ) : (
                      <span className="muted">
                        {m.bye ? 'Bye' : 'Winner of match ' + (j * 2 + k + 1)}
                      </span>
                    )}
                    {id && m.winner === id ? <Check aria-label="Winner" /> : null}
                  </span>
                ))
                return (
                  <div className="drawPair" key={m.key}>
                    <div className="drawMatch">
                      <div className="matchLabel">
                        Match {j + 1}
                        {m.bye ? ' · Bye' : canEdit ? <Pencil /> : null}
                      </div>
                      {canEdit ? (
                        <button
                          className="pairing"
                          onClick={() => choose(m)}
                          aria-label={
                            (m.winner ? 'Edit result' : 'Set winner') +
                            ' for ' +
                            entrantName(club, t, m.a!) +
                            ' vs ' +
                            entrantName(club, t, m.b!)
                          }
                        >
                          {body}
                        </button>
                      ) : (
                        <div className="pairing">{body}</div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function EventPage({
  club,
  t,
  admin,
  viewer,
  run,
  busy,
}: {
  club: Club
  t: Tournament
  admin: boolean
  viewer: number
  run: Action
  busy: boolean
}) {
  const [confirm, ask] = useState<{
    op: string
    match?: Match
    player?: number
    version: number
  } | null>(null)
  const [winner, pick] = useState<number | null>(null)
  const rounds = bracket(t)
  const champion = rounds.at(-1)?.[0].winner
  const open = t.status === 'open'
  const entered = t.entrants.some((p) => p.id === viewer)
  const eligible = !club.guest || t.guests
  const match = confirm?.match
  const canStart = t.entrants.length >= 2
  const affected = match ? downstream(rounds, match.key) : []
  const close = () => ask(null)
  function apply() {
    if (!confirm) return
    close()
    run(confirm.op, { match: match?.key, player: confirm.player, winner, version: confirm.version })
  }
  return (
    <>
      <div className="eventBack">
        <a className="link" href={archived(t) ? '#tournaments/history' : '#tournaments'}>
          <ArrowLeft />
          {archived(t) ? 'History' : 'Current tournaments'}
        </a>
        {admin && archived(t) && <DeleteTournament t={t} run={run} busy={busy} />}
      </div>
      <section className="panel eventDetail">
        <div className="eventSummary">
          <div>
            <div className="row">
              <h2>{t.title}</h2>
              <span className={'eventState ' + t.status}>{status[t.status]}</span>
            </div>
            <p className="eventMeta">
              {label(t.mode)} · {t.entrants.length} {t.entrants.length === 1 ? 'player' : 'players'} ·{' '}
              {date(t.finished || t.created)}
            </p>
          </div>
          {admin && !archived(t) && (
            <div className="actions">
              <button
                className="link subdued"
                disabled={busy}
                onClick={() => ask({ op: 'cancel', version: t.version })}
              >
                Cancel tournament
              </button>
              {open && (
                <button
                  className="primary"
                  disabled={busy || !canStart}
                  onClick={() => ask({ op: 'start', version: t.version })}
                >
                  <Shuffle />
                  Draw bracket
                </button>
              )}
            </div>
          )}
          {champion && (
            <div className="champion">
              <Trophy />
              <div>
                <small>Champion</small>
                <Entrant club={club} t={t} id={champion} />
              </div>
            </div>
          )}
        </div>
        {t.slots.length ? (
          <DrawBoard
            t={t}
            club={club}
            admin={admin}
            choose={(m) => {
              pick(m.winner)
              ask({ op: 'result', match: m, version: t.version })
            }}
          />
        ) : (
          <div className="signupLayout">
            <div className="entrants">
              <h3>Registered players</h3>
              {t.entrants.map((p) => (
                <div className="row" key={p.id}>
                  <Entrant club={club} t={t} id={p.id} />
                  {p.id === viewer && <small className="muted">You</small>}
                  {admin && open && (
                    <button
                      className="link subdued push"
                      disabled={busy}
                      onClick={() => ask({ op: 'remove', player: p.id, version: t.version })}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              {!t.entrants.length && <p className="muted">Nobody has signed up yet.</p>}
            </div>
            {open && (
              <div className="joinEvent">
                <h3>{entered ? 'You’re registered' : eligible ? 'Join tournament' : 'Members only'}</h3>
                <p>
                  {!eligible
                    ? 'Guests can follow the bracket once play starts.'
                    : entered
                      ? 'You can withdraw until the bracket is drawn.'
                      : t.guests
                        ? 'Members and guests can sign up until the draw.'
                        : 'Only club members can sign up.'}
                </p>
                {entered ? (
                  <button
                    className="outline"
                    disabled={busy}
                    onClick={() => ask({ op: 'leave', version: t.version })}
                  >
                    Withdraw
                  </button>
                ) : (
                  eligible &&
                  (t.entrants.length >= maxPlayers ? (
                    <b>Registration is full.</b>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        run('enter', { alias: new FormData(e.currentTarget).get('alias') })
                      }}
                    >
                      {club.guest && (
                        <label>
                          Guest name
                          <input
                            name="alias"
                            required
                            maxLength={24}
                            autoComplete="off"
                            placeholder="Choose a nickname"
                          />
                          <small>Visible to everyone signed in. Use a nickname.</small>
                        </label>
                      )}
                      <button className="primary" disabled={busy}>
                        <UserPlus />
                        Sign up
                      </button>
                    </form>
                  ))
                )}
                {admin && !canStart && <p>At least two players are needed for the draw.</p>}
              </div>
            )}
          </div>
        )}
      </section>
      {confirm && (
        <Dialog
          close={close}
          title={
            match
              ? 'Who won?'
              : confirm.op === 'start'
                ? 'Draw the bracket?'
                : confirm.op === 'cancel'
                  ? 'Cancel tournament?'
                  : confirm.op === 'leave'
                    ? 'Withdraw from this tournament?'
                    : 'Remove player?'
          }
        >
          {confirm.version !== t.version ? (
            <p>The tournament has changed. Close this window and check the latest results.</p>
          ) : (
            <>
              {match ? (
                <>
                  <p>
                    {t.entrants.some((e) => e.alias && (e.id === match.a || e.id === match.b))
                      ? 'Guest matches are unrated. Any member matches count once the tournament is complete.'
                      : 'This match counts toward club Elo once the tournament is complete.'}
                  </p>
                  {[match.a!, match.b!].map((id) => (
                    <button
                      key={id}
                      className="resultChoice"
                      aria-pressed={winner === id}
                      onClick={() => pick(id)}
                    >
                      <Entrant club={club} t={t} id={id} />
                      {winner === id && <CircleCheck className="blue" />}
                    </button>
                  ))}
                  {match.winner && (
                    <button className="link" onClick={() => pick(null)} disabled={winner === null}>
                      Clear result
                    </button>
                  )}
                  {t.status === 'finished' &&
                    winner !== match.winner &&
                    (winner === null || affected.length > 0) && (
                      <p className="resultWarning">
                        Reopening this tournament removes it from club Elo until the final is decided
                        again.
                      </p>
                    )}
                  {winner !== match.winner && affected.length > 0 && (
                    <p className="resultWarning">
                      This change clears {affected.length} later{' '}
                      {affected.length === 1 ? 'result' : 'results'} in this player’s path, including the
                      final if it was decided.
                    </p>
                  )}
                </>
              ) : (
                <p>
                  {confirm.op === 'start'
                    ? 'Registration will close and ' +
                      t.entrants.length +
                      ' players will be paired at random.'
                    : confirm.op === 'cancel'
                      ? 'This ends play and saves the tournament in History as cancelled. Cancelled tournaments don’t count toward club Elo.'
                      : confirm.op === 'leave'
                        ? 'You can sign up again while registration is open.'
                        : 'Remove ' +
                          entrantName(club, t, confirm.player!) +
                          ' from the list? They can register again while signups are open.'}
                </p>
              )}
              <div className="formActions">
                <button className="outline" onClick={close}>
                  Back
                </button>
                <button
                  className="primary"
                  disabled={busy || (!!match && winner === match.winner)}
                  onClick={apply}
                >
                  {match
                    ? 'Save result'
                    : confirm.op === 'start'
                      ? 'Draw bracket'
                      : confirm.op === 'cancel'
                        ? 'Cancel tournament'
                        : confirm.op === 'leave'
                          ? 'Withdraw'
                          : 'Remove player'}
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  )
}

export default function Tournaments({
  club,
  request,
  page,
  onResults,
}: {
  club: Club
  request: Request
  page?: string
  onResults: () => void
}) {
  const [data, set] = useState<Events | null>(null)
  const [busy, work] = useState(false)
  const [error, warn] = useState('')
  const [retry, reload] = useState(0)
  const admin = !!club.players.find((p) => p.id === club.self)?.admin && !club.guest
  const creating = page === 'new' && admin
  const event = data?.tournaments.find((t) => t.id === Number(page))
  const history = page === 'history' || (event && archived(event))
  const list = data?.tournaments.filter((t) => archived(t) === !!history) || []
  useEffect(() => warn(''), [page])
  useEffect(() => {
    let active = true
    if (busy) return
    request<Events>(undefined, '?tournaments=1')
      .then((result) => {
        if (active) set(result)
      })
      .catch((e) => {
        if (active) warn(e.message)
      })
    return () => {
      active = false
    }
  }, [club.revision, retry, busy, request])
  const run: Action = async (op, extra = {}) => {
    if (busy) return
    work(true)
    warn('')
    try {
      const result = await request<
        { viewer: number; tournament: Tournament } | { viewer: number; deleted: number }
      >({
        action: 'tournament',
        op,
        id: event?.id,
        version: event?.version,
        ...extra,
      })
      if (op === 'result' || op === 'cancel' || op === 'delete') onResults()
      if ('deleted' in result) {
        set(
          (prev) =>
            prev && { ...prev, tournaments: prev.tournaments.filter((t) => t.id !== result.deleted) },
        )
        if (location.hash === '#tournaments/' + result.deleted) location.replace('#tournaments/history')
        return
      }
      const { viewer, tournament } = result
      set((prev) => ({
        viewer,
        tournaments: [tournament, ...(prev?.tournaments || []).filter((t) => t.id !== tournament.id)],
      }))
      if (op === 'create') location.hash = 'tournaments/' + tournament.id
    } catch (e) {
      warn((e as Error).message)
      window.scrollTo(0, 0)
    } finally {
      work(false)
    }
  }
  return (
    <div className="tournamentPage">
      <div className="pageHeading">
        <h1>{creating ? 'New tournament' : 'Tournaments'}</h1>
        {admin && !creating && (
          <a className="primary" href="#tournaments/new">
            <Plus />
            New tournament
          </a>
        )}
      </div>
      {!creating && (
        <div className="eventTabs">
          <a href="#tournaments" aria-current={!history ? 'page' : undefined}>
            <GitFork />
            Current
          </a>
          <a href="#tournaments/history" aria-current={history ? 'page' : undefined}>
            <History />
            History
          </a>
        </div>
      )}
      {error && (
        <div role="alert" className="error errorBox">
          {error}
          <button
            className="link push"
            onClick={() => {
              warn('')
              reload((n) => n + 1)
            }}
          >
            Refresh
          </button>
        </div>
      )}
      {creating ? (
        <CreateEvent club={club} run={run} busy={busy} />
      ) : !data ? (
        !error && <div className="loadingLine" role="status" aria-label="Loading tournaments" />
      ) : event ? (
        <EventPage
          key={event.id}
          club={club}
          t={event}
          admin={admin}
          viewer={data.viewer}
          run={run}
          busy={busy}
        />
      ) : page && /^\d+$/.test(page) ? (
        <section className="panel noEvents">
          <h2>Tournament unavailable</h2>
          <p>This tournament may have been deleted.</p>
          <a className="link" href="#tournaments/history">
            View tournament history <ChevronRight />
          </a>
        </section>
      ) : !list.length ? (
        <section className="panel noEvents">
          <Trophy />
          <h2>{history ? 'No past tournaments' : 'No current tournaments'}</h2>
          <p>
            {history
              ? 'Completed and cancelled tournaments will appear here.'
              : admin
                ? 'Select members for a random draw or open signups for the club.'
                : 'Check back here for signups and live brackets.'}
          </p>
          {!history && data.tournaments.length > 0 && (
            <a className="link" href="#tournaments/history">
              View tournament history <ChevronRight />
            </a>
          )}
        </section>
      ) : (
        <div className="panel eventList">
          {list.map((t) => {
            const champion = bracket(t).at(-1)?.[0].winner
            return (
              <div key={t.id} className="eventRow">
                <a href={'#tournaments/' + t.id}>
                  <span className="eventIcon">
                    {champion ? <Trophy /> : t.status === 'open' ? <Users /> : <GitFork />}
                  </span>
                  <div className="eventName">
                    <h2>{t.title}</h2>
                    <div className="eventMeta">
                      <Clock3 />
                      {label(t.mode)} · {t.entrants.length}{' '}
                      {t.entrants.length === 1 ? 'player' : 'players'} · {date(t.finished || t.created)}
                    </div>
                  </div>
                  <div className="eventResult">
                    {champion ? (
                      <>
                        <span className="muted">Champion</span>
                        <Entrant t={t} club={club} id={champion} />
                      </>
                    ) : (
                      <>
                        <span className={'eventState ' + t.status}>{status[t.status]}</span>
                        {t.status === 'open' && (
                          <small>
                            {t.entrants.some((e) => e.id === data.viewer)
                              ? 'You’re registered'
                              : t.guests
                                ? 'Guests welcome'
                                : 'Members only'}
                          </small>
                        )}
                      </>
                    )}
                  </div>
                  <ChevronRight className="muted" />
                </a>
                {admin && archived(t) && <DeleteTournament t={t} run={run} busy={busy} />}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
