'use client'
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Bell,
  GitFork,
  GraduationCap,
  Pencil,
  MessageSquare,
  Check,
  ChessPawn,
  ChevronDown,
  ChevronLeft,
  Info,
  Link2,
  Plus,
  RefreshCw,
  Unlink,
  UserRound,
  X,
  CalendarDays,
} from 'lucide-react'
import {
  playerName,
  label,
  modes,
  standings,
  type Club,
  type Filter,
  type Game,
  type Player,
  type Task,
} from '../lib/club'
import { getAuth, signOut } from 'firebase/auth'
import { GuestPortal, Management } from './membership'
import { LogOut, ShieldCheck } from 'lucide-react'
import {
  Avatar,
  PlayerLabel,
  Ranking,
  Feature,
  GameList,
  AnalysisTile,
  TaskList,
  TaskDetails,
  isoDay,
  dateTime,
  Format,
} from './views'
import { ClubHeader } from './navigation'
import { About } from './about'
import AdminEmail from './admin-email'
import { ProfileEditor, ProfileDetails, GradeField } from './profile'
import { FeedbackPage, FeedbackInbox } from './feedback'
const Tournaments = lazy(() => import('./tournaments'))
const Analysis = lazy(() => import('./analysis'))
const Practice = lazy(() => import('./practice'))
const Openings = lazy(() => import('./openings'))

type Modal =
  | 'profile'
  | 'connect'
  | 'settings'
  | 'disconnect'
  | 'delete'
  | 'create'
  | 'edit'
  | 'notices'
  | 'account'
type RequestData = Record<string, unknown>
function api(body?: RequestData, path = '') {
  return request<Club>(body, path)
}
async function request<T>(body?: RequestData, path = '') {
  const token = await getAuth().currentUser?.getIdToken()
  if (!token) throw Error('Sign in to view the club.')
  const authHeaders = { Authorization: 'Bearer ' + token }
  const res = await fetch(
    '/api/club' + path,
    body
      ? {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store', headers: authHeaders },
  )
  if (res.status === 401) throw Error('Sign in to view the club.')
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error('The club server is unavailable. Please try again.')
  const payload = (await res.json()) as T & { error?: string }
  if (!res.ok)
    throw Object.assign(Error(payload.error || 'The request could not be completed.'), {
      status: res.status,
    })
  return payload
}
const blankHistory = { games: [] as Game[], more: false }
export default function ClubApp() {
  const [data, set] = useState<Club | null>(null)
  const refreshRatings = useRef<() => void>(() => {})
  const [route, setRoute] = useState('dashboard')
  const [modal, show] = useState<Modal | null>(null),
    dia = useRef<HTMLDialogElement>(null)
  const [error, warn] = useState(''),
    [fatal, stop] = useState(''),
    [busy, work] = useState(false),
    [status, notify] = useState('')
  const [format, setFormat] = useState<Filter>('all')
  const [onlyClub, only] = useState(false),
    [history, records] = useState(blankHistory),
    [historyError, hError] = useState(''),
    [loading, wait] = useState(false)
  const [page, more] = useState(20),
    [position, review] = useState<
      (Pick<Game, 'pgn' | 'color'> & { study?: boolean; eventId?: number }) | null
    >(null),
    [version, refresh] = useState(0)
  const [seen, mark] = useState(0)
  const [area, param] = route.split('/'),
    id = Number(param)
  const club = data
  const self = club?.players.find((p) => p.id === club.self),
    player = club?.players.find((p) => p.id === id)
  const target = club?.tasks.find((t) => t.id === id)
  const active = (club?.tasks || []).filter((t) => t.due > Date.now()).sort((a, b) => a.due - b.due)
  const current = active.find((t) => (t.counts[club!.self] || 0) < t.target) || active[0]
  const start = useCallback(async () => {
    try {
      const d: Club = await api()
      set(d)
      stop('')
      const p = d.players.find((m) => m.id === d.self)
      if (p?.handle && Date.now() - (p.synced || 0) > 600000) {
        work(true)
        try {
          set(await api({ action: 'sync' }))
        } catch {
          notify('Sync unavailable. Showing your saved games.')
        } finally {
          work(false)
        }
      }
    } catch (e) {
      stop((e as Error).message)
    }
  }, [])
  useEffect(() => {
    function changed() {
      setRoute(location.hash.slice(1) || 'dashboard')
      warn('')
      show(null)
      only(false)
      more(20)
      window.scrollTo(0, 0)
    }
    changed()
    mark(Number(localStorage.getItem('spps-read') || 0))
    window.addEventListener('hashchange', changed)
    start()
    return () => window.removeEventListener('hashchange', changed)
  }, [start])
  // Check one database revision while the page is visible. Keep active boards and form state mounted.
  useEffect(() => {
    if (!data || busy || loading) return
    let stopped = false,
      checking = false
    async function refreshClub() {
      if (checking || document.hidden || stopped) return
      checking = true
      try {
        const next = await request<Club | { unchanged: true }>(undefined, '?since=' + data!.revision)
        if (stopped || 'unchanged' in next) return
        set((prev) =>
          prev !== data
            ? prev
            : {
                ...next,
                code:
                  next.inviteExpires && next.inviteExpires === prev?.inviteExpires
                    ? prev?.code
                    : undefined,
              },
        )
      } catch (e) {
        if (!stopped && (e as { status?: number }).status === 403) {
          set(null)
          open(null)
          stop((e as Error).message)
        }
      } finally {
        checking = false
      }
    }
    refreshRatings.current = refreshClub
    const interval = window.setInterval(refreshClub, 15000)
    window.addEventListener('focus', refreshClub)
    window.addEventListener('online', refreshClub)
    document.addEventListener('visibilitychange', refreshClub)
    return () => {
      stopped = true
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshClub)
      window.removeEventListener('online', refreshClub)
      document.removeEventListener('visibilitychange', refreshClub)
    }
  }, [data, busy, loading])
  useEffect(() => {
    if (!modal) return
    dia.current?.showModal()
  }, [modal])
  useEffect(() => {
    if (status) {
      const timer = setTimeout(() => notify(''), 4500)
      return () => clearTimeout(timer)
    }
  }, [status])
  function open(m: Modal | null) {
    warn('')
    show(m)
  }
  function go(page: string) {
    open(null)
    if (location.hash !== '#' + page) location.hash = page
    else window.scrollTo(0, 0)
  }
  function profile(user: number) {
    go('profile/' + user)
  }
  function analyze(g: typeof position) {
    review(g)
    refresh((x) => x + 1)
    go('analysis')
  }
  useEffect(() => {
    if (area !== 'profile' || !data || !player) return
    let valid = true
    wait(true)
    hError('')
    records(blankHistory)
    api(undefined, '?player=' + id)
      .then((r) => {
        if (valid) records(r)
      })
      .catch((e) => {
        if (valid) hError(e.message)
      })
      .finally(() => {
        if (valid) wait(false)
      })
    return () => {
      valid = false
    }
  }, [route, player?.id, player?.handle, player?.synced])
  async function nextPage() {
    wait(true)
    hError('')
    try {
      if (!history.more && player?.older) {
        const snapshot = await api({ action: 'older', owner: id })
        const updated = snapshot.players.find((p: Player) => p.id === id)
        if (player) player.older = !!updated?.older
      }
      const r = await api(undefined, '?player=' + id + '&offset=' + history.games.length)
      records({ games: [...history.games, ...r.games], more: r.more })
    } catch (e) {
      hError((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function save(body: RequestData, message: string, redirect?: string) {
    if (busy) return
    work(true)
    warn('')
    try {
      const updated = await api(body)
      set(updated)
      open(null)
      notify(message)
      if (redirect) go(redirect)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      work(false)
    }
  }
  async function saveRead() {
    work(true)
    warn('')
    try {
      set(await api())
      notify('Roster refreshed.')
    } catch (e) {
      warn((e as Error).message)
    } finally {
      work(false)
    }
  }
  async function syncClub() {
    work(true)
    warn('')
    let failed = 0,
      count = 0
    for (const p of club!.players.filter((p) => p.handle)) {
      try {
        set(await api({ action: 'sync', owner: p.id }))
        count++
      } catch {
        failed++
      }
    }
    work(false)
    notify(
      failed ? 'Synced ' + count + ' profiles. ' + failed + ' could not refresh.' : 'Club games synced.',
    )
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    if (modal === 'connect')
      save({ action: 'connect', handle: form.get('handle') }, 'Chess.com connected.', 'dashboard')
    if (modal === 'create' || modal === 'edit')
      save(
        {
          action: modal,
          id: target?.id,
          title: form.get('title'),
          notes: form.get('notes'),
          target: Number(form.get('target')),
          mode: form.get('mode'),
          due: new Date(String(form.get('due')) + 'T23:59:59.999').getTime(),
        },
        modal === 'create' ? 'Assignment published.' : 'Assignment updated.',
        'assignments',
      )
  }
  const library =
    area === 'maia' ? (
      <Suspense
        fallback={<div className="loadingLine" role="status" aria-label="Loading practice board" />}
      >
        <Practice analyze={analyze} />
      </Suspense>
    ) : (
      area === 'openings' && (
        <Suspense fallback={<div className="loadingLine" role="status" aria-label="Loading openings" />}>
          <Openings slug={param} analyze={analyze} />
        </Suspense>
      )
    )
  const events = club && area === 'tournaments' && (
    <Suspense fallback={<div className="loadingLine" role="status" aria-label="Loading tournaments" />}>
      <Tournaments
        club={club}
        request={request}
        page={param}
        onResults={() => refreshRatings.current()}
        analyze={(pgn, eventId) => analyze({ pgn, color: 'white', eventId })}
      />
    </Suspense>
  )
  const about = club && area === 'about' && (
    <About page={club.about} admin={!!self?.admin} edit={param === 'edit'} busy={busy} save={save} />
  )
  if (club?.needsGrade)
    return (
      <main className="wrap gradeSetup">
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault()
            save(
              { action: 'grade', grade: Number(new FormData(e.currentTarget).get('grade')) },
              'Grade saved.',
            )
          }}
        >
          <img src="/spps.png" width="58" height="58" alt="SPPS Chess Club" />
          <h1>What grade are you in?</h1>
          <p>
            Club members will see your grade next to your name, like John (G10). Guests won’t see it. You
            can change it in My profile.
          </p>
          <GradeField />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="formActions">
            <button type="button" className="link" onClick={() => signOut(getAuth())}>
              Sign out
            </button>
            <button className="primary" disabled={busy}>
              <GraduationCap />
              {busy ? 'Saving…' : 'Continue'}
            </button>
          </div>
        </form>
      </main>
    )
  if (club?.guest)
    return (
      <GuestPortal
        club={club}
        route={route}
        api={api}
        accept={set}
        library={
          library ||
          events ||
          about ||
          (area === 'analysis' && (
            <Suspense
              fallback={<div className="loadingLine" role="status" aria-label="Loading analysis" />}
            >
              <Analysis key={version} game={position} />
            </Suspense>
          ))
        }
      />
    )
  if (!club || !self)
    return (
      <main className="waiting">
        <img src="/spps.png" alt="" width="68" />
        <h1>SPPS Chess Club</h1>
        {fatal ? (
          <>
            <p role="alert">{fatal}</p>
            <div className="actions">
              <button className="outline" onClick={start}>
                Retry
              </button>
              <button className="link" onClick={() => signOut(getAuth())}>
                Sign out
              </button>
            </div>
          </>
        ) : (
          <div className="loadingLine" />
        )}
      </main>
    )
  const me = self.id
  const sync = () => save({ action: 'sync' }, 'Games synced.')
  const connect = () => open('connect')
  const newTask = () => open('create')
  const details = (t: Task) => go('assignment/' + t.id)
  const modalTask = modal === 'edit' ? target : null
  const asAdmin = !!self.admin
  const adminPage = club.owner && (area === 'inbox' || route === 'admin/email')
  const historyList = history.games
  const canLoad = history.more || player?.older
  const alertCount = active.filter((t) => t.start > seen).length
  const ranks = standings(club.players)
  const rank = ranks.find((r) => r.p.id === id)
  const isMe = id === me
  const leader = () => go('leaderboard')
  const viewNotice = () => {
    open('notices')
    localStorage.setItem('spps-read', String(Date.now()))
    mark(Date.now())
  }
  const avatar = <Avatar player={self} size={38} />
  const connectAction = !self.handle ? (
    <button className="outline connect" onClick={connect}>
      <ChessPawn />
      Connect Chess.com
    </button>
  ) : (
    <button className="outline" onClick={sync} disabled={busy}>
      <RefreshCw className={busy ? 'spinning' : ''} />
      {busy ? 'Syncing…' : 'Sync games'}
    </button>
  )
  return (
    <>
      <ClubHeader route={route} admin={asAdmin}>
        <div className="account">
          <button className="bell" aria-label="Notifications" onClick={viewNotice}>
            <Bell />
            {!!alertCount && <span />}
          </button>
          <button className="userBtn" onClick={() => open('account')} aria-label="Account menu">
            {avatar}
            <ChevronDown />
          </button>
        </div>
      </ClubHeader>
      <main className="wrap">
        {area !== 'dashboard' && !(area === 'analysis' && position?.eventId) && (
          <div className="crumb">
            <button
              className="link subdued"
              onClick={() =>
                go(area === 'assignment' ? 'assignments' : adminPage ? 'admin' : 'dashboard')
              }
            >
              <ChevronLeft />
              {area === 'assignment' ? 'Assignments' : adminPage ? 'Club administration' : 'Dashboard'}
            </button>
          </div>
        )}
        {error && !modal && (
          <div role="alert" className="error errorBox">
            {error}
            <button aria-label="Close" onClick={() => warn('')}>
              <X />
            </button>
          </div>
        )}
        {library || events || about ? (
          library || events || about
        ) : area === 'feedback' ? (
          <FeedbackPage request={request} player={self} owner={!!club.owner} />
        ) : area === 'inbox' && club.owner ? (
          <FeedbackInbox request={request} />
        ) : route === 'admin/email' && club.owner ? (
          <AdminEmail />
        ) : area === 'admin' && asAdmin ? (
          <Management club={club} busy={busy} send={save} refresh={() => saveRead()} />
        ) : area === 'dashboard' ? (
          <>
            <div className="pageHeading homeHeading">
              <div>
                <h1>
                  {self.nickname || self.handle
                    ? 'Welcome back, ' + playerName(self) + '!'
                    : 'Welcome to SPPS Chess Club!'}
                </h1>
                <div className="today">
                  {new Date().toLocaleDateString('en-US', {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </div>
              </div>
              <div className="actions">
                {asAdmin && (
                  <button className="primary" onClick={() => go('admin')}>
                    <ShieldCheck />
                    Admin
                  </button>
                )}
                {connectAction}
              </div>
            </div>
            <div className="dashboard">
              <Feature
                club={club}
                task={current}
                details={() => current && details(current)}
                create={newTask}
                link={connect}
                review={() => analyze(null)}
              />
              <div className="aside">
                <Ranking
                  club={club}
                  open={profile}
                  all={leader}
                  filter="all"
                  setFilter={setFormat}
                  busy={busy}
                />
                <AnalysisTile open={() => analyze(null)} />
              </div>
              <GameList
                games={club.games.slice(0, 5)}
                players={club.players}
                analyze={analyze}
                profile={profile}
                action={
                  <button className="link" onClick={() => profile(me)}>
                    View all
                  </button>
                }
              />
            </div>
          </>
        ) : area === 'leaderboard' ? (
          <>
            <div className="pageHeading">
              <h1>Leaderboard</h1>
              <a className="outline" href="#tournaments">
                <GitFork /> Tournaments
              </a>
            </div>
            <Ranking
              club={club}
              open={profile}
              filter={format}
              setFilter={setFormat}
              busy={busy}
              sync={asAdmin && ranks.some((r) => r.p.handle) ? syncClub : undefined}
            />
          </>
        ) : area === 'assignments' ? (
          <>
            <div className="pageHeading">
              <h1>Assignments</h1>
              {asAdmin ? (
                <button className="primary" onClick={newTask}>
                  <Plus />
                  New assignment
                </button>
              ) : (
                connectAction
              )}
            </div>
            <TaskList club={club} open={details} />
          </>
        ) : area === 'assignment' && target ? (
          <TaskDetails
            task={target}
            club={club}
            edit={() => open('edit')}
            remove={() => open('delete')}
            open={profile}
            connect={connect}
            sync={sync}
            busy={busy}
          />
        ) : area === 'analysis' ? (
          <Suspense
            fallback={<div className="loadingLine" role="status" aria-label="Loading analysis" />}
          >
            <Analysis key={version} game={position} onHistory={() => profile(me)} />
          </Suspense>
        ) : area === 'profile' && player ? (
          <>
            <div className="pageHeading profile">
              <div className="row">
                <Avatar player={player} size={68} />
                <div>
                  <h1>
                    <PlayerLabel player={player} />
                  </h1>
                  <div className="profileMeta">
                    {player.handle && <span>@{player.handle}</span>}
                    {isMe && <span>Member #{player.id}</span>}
                    {rank && (
                      <>
                        <span>{rank.rank ? 'Rank #' + rank.rank : 'Unranked'}</span>
                        <b>Club Elo {rank.elo}</b>
                        <span>
                          {rank.games} rated {rank.games === 1 ? 'match' : 'matches'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              {isMe ? (
                <div className="actions">
                  <button className="primary" onClick={() => open('profile')}>
                    <Pencil />
                    Edit profile
                  </button>
                  {connectAction}
                  {player.handle && (
                    <button className="outline" onClick={() => open('settings')}>
                      Account
                    </button>
                  )}
                </div>
              ) : asAdmin && player.handle ? (
                <button
                  disabled={busy}
                  className="outline"
                  onClick={() => save({ action: 'sync', owner: id }, 'Games synced.')}
                >
                  <RefreshCw />
                  Sync player
                </button>
              ) : null}
            </div>
            <ProfileDetails player={player} />
            {player.handle && (
              <div className="ratingLine">
                {modes
                  .filter((m) => player[m])
                  .map((m) => (
                    <span key={m}>
                      {label(m)} <b>{player[m]}</b>
                    </span>
                  ))}
                {player.synced && <small>Synced {dateTime(player.synced)}</small>}
              </div>
            )}
            <GameList
              title="Game history"
              games={historyList.filter((g) => !onlyClub || g.club)}
              players={club.players}
              profile={profile}
              analyze={analyze}
              action={
                <label className="check">
                  <input type="checkbox" checked={onlyClub} onChange={(e) => only(e.target.checked)} />
                  Club games only
                </label>
              }
              footer={
                <>
                  {loading && (
                    <p className="empty" role="status">
                      Loading games…
                    </p>
                  )}
                  {historyError && <p className="error">{historyError}</p>}
                  {canLoad && !loading && (
                    <button className="more link" onClick={nextPage}>
                      Load older games
                      <ChevronDown />
                    </button>
                  )}
                </>
              }
            />
          </>
        ) : (
          <div className="empty">
            This record isn’t available.{' '}
            <button className="link" onClick={() => go('dashboard')}>
              Return to dashboard
            </button>
          </div>
        )}
        <footer>
          SPPS Chess Club{' '}
          <a href="#feedback" className="link">
            Feedback
          </a>
          <a href="/credits.txt" target="_blank" rel="noreferrer">
            Credits
          </a>
        </footer>
      </main>
      {status && (
        <div className="toast" role="status">
          {status}
        </div>
      )}
      {modal && (
        <dialog
          ref={dia}
          onCancel={() => open(null)}
          aria-labelledby="dialog-heading"
          onClick={(e) => {
            if (e.target === dia.current) open(null)
          }}
        >
          <div className="dialogBody">
            <button className="close" aria-label="Close" onClick={() => open(null)}>
              <X />
            </button>
            {modal === 'profile' ? (
              <ProfileEditor
                player={self}
                busy={busy}
                cancel={() => open(null)}
                save={(body) => save(body, 'Profile saved.')}
              />
            ) : modal === 'connect' ? (
              <form onSubmit={submit}>
                <h2 id="dialog-heading">Connect Chess.com</h2>
                <p>
                  Link your username to share games with members. Signed-in guests see your handle,
                  ratings and club results. No password is needed.
                </p>
                <label>
                  Chess.com username
                  <input
                    name="handle"
                    placeholder="Your username"
                    required
                    minLength={2}
                    maxLength={32}
                    autoComplete="off"
                    autoFocus
                  />
                </label>
                <p className="hint">
                  Use your own account. Chess.com’s public data does not verify ownership. Linking tracks
                  games and assignments. Your club Elo comes from tournaments.
                </p>
                <button className="primary wide" disabled={busy}>
                  <Link2 />
                  {busy ? 'Connecting…' : 'Connect account'}
                </button>
              </form>
            ) : modal === 'account' ? (
              <>
                <div className="row accountName">
                  {avatar}
                  <div>
                    <h2 id="dialog-heading">
                      <PlayerLabel player={self} />
                    </h2>
                    <span>{club.owner ? 'Club owner' : asAdmin ? 'Administrator' : 'Club member'}</span>
                  </div>
                </div>
                <div className="menu">
                  {asAdmin && (
                    <button onClick={() => go('admin')}>
                      <ShieldCheck />
                      Club administration
                    </button>
                  )}
                  <button onClick={() => profile(me)}>
                    <UserRound />
                    My profile
                  </button>
                  {asAdmin && (
                    <button onClick={newTask}>
                      <Plus />
                      New assignment
                    </button>
                  )}
                  <button onClick={() => open(!self.handle ? 'connect' : 'settings')}>
                    <ChessPawn />
                    {!self.handle ? 'Connect Chess.com' : 'Chess.com account'}
                  </button>
                  <button onClick={() => go('feedback')}>
                    <MessageSquare />
                    Feedback
                  </button>
                  <button onClick={() => signOut(getAuth())}>
                    <LogOut />
                    Sign out
                  </button>
                </div>
              </>
            ) : modal === 'settings' ? (
              <>
                <h2 id="dialog-heading">Chess.com account</h2>
                <p>
                  Connected as <b>@{self.handle}</b>. Sync to update your games, assignment progress and
                  Chess.com ratings. Chess.com may take time to publish a game.
                </p>
                <div className="actions">
                  <button className="primary" disabled={busy} onClick={sync}>
                    <RefreshCw />
                    Sync games
                  </button>
                  <button className="outline danger" onClick={() => open('disconnect')}>
                    <Unlink />
                    Disconnect
                  </button>
                </div>
              </>
            ) : modal === 'disconnect' ? (
              <>
                <h2 id="dialog-heading">Disconnect account?</h2>
                <p>
                  This removes your imported games and assignment progress. Your tournament results and
                  club Elo will stay on your club account.
                </p>
                <div className="formActions">
                  <button className="outline" onClick={() => open('settings')}>
                    Cancel
                  </button>
                  <button
                    className="primary red"
                    disabled={busy}
                    onClick={() => save({ action: 'disconnect' }, 'Account disconnected.', 'dashboard')}
                  >
                    Disconnect
                  </button>
                </div>
              </>
            ) : modal === 'notices' ? (
              <>
                <h2 id="dialog-heading">Notifications</h2>
                {active.length ? (
                  active.map((t) => (
                    <button className="notice" key={t.id} onClick={() => details(t)}>
                      <CalendarDays />
                      <span>
                        <b>{t.title}</b>
                        <small>Due {dateTime(t.due)}</small>
                      </span>
                    </button>
                  ))
                ) : (
                  <p>You have no upcoming deadlines.</p>
                )}
              </>
            ) : modal === 'delete' ? (
              <>
                <h2 id="dialog-heading">Delete assignment?</h2>
                <p>
                  “{target?.title}” will be removed for all members. Games will stay in their profiles.
                </p>
                <div className="formActions">
                  <button className="outline" onClick={() => open(null)}>
                    Cancel
                  </button>
                  <button
                    className="primary red"
                    disabled={busy}
                    onClick={() => save({ action: 'delete', id }, 'Assignment deleted.', 'assignments')}
                  >
                    Delete
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={submit}>
                <h2 id="dialog-heading">{modalTask ? 'Edit assignment' : 'New assignment'}</h2>
                <p>Assign games to every club member. Games against any opponent count.</p>
                <label>
                  Title
                  <input
                    name="title"
                    autoFocus
                    required
                    maxLength={70}
                    placeholder="Play 10 rapid games"
                    defaultValue={modalTask?.title}
                  />
                </label>
                <div className="formRow">
                  <label>
                    Number of games
                    <input
                      type="number"
                      name="target"
                      min={1}
                      max={500}
                      required
                      defaultValue={modalTask?.target || 10}
                    />
                  </label>
                  <label>
                    Format
                    <div className="with-select">
                      <select name="mode" defaultValue={modalTask?.mode || 'rapid'}>
                        <option value="all">All formats</option>
                        {modes.map((m) => (
                          <option key={m} value={m}>
                            {label(m)}
                          </option>
                        ))}
                      </select>
                      <ChevronDown />
                    </div>
                  </label>
                </div>
                <label>
                  Due date · 11:59 PM local time
                  <input
                    type="date"
                    name="due"
                    required
                    min={isoDay(new Date())}
                    defaultValue={isoDay(new Date(modalTask?.due || Date.now() + 7 * 86400000))}
                  />
                </label>
                <label>
                  Instructions (optional)
                  <textarea
                    rows={3}
                    name="notes"
                    maxLength={700}
                    defaultValue={modalTask?.notes}
                    placeholder="What should members focus on?"
                  />
                </label>
                <button className="primary wide" disabled={busy}>
                  <Check />
                  {busy ? 'Saving…' : modalTask ? 'Save changes' : 'Publish assignment'}
                </button>
              </form>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
          </div>
        </dialog>
      )}
    </>
  )
}
