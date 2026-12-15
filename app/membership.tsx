import { useState, useEffect, useRef, type ReactNode, type FormEvent } from 'react'
import { getAuth, signOut } from 'firebase/auth'
import {
  KeyRound,
  Mail,
  ChevronDown,
  Inbox,
  Copy,
  Check,
  ChevronLeft,
  LogOut,
  Users,
  RefreshCw,
  ShieldCheck,
  Clock3,
} from 'lucide-react'
import {
  type Club,
  type Game,
  type Filter,
  type RosterRecord,
  standings,
  modes,
  label,
  display,
} from '../lib/club'
import { Avatar, Ranking, GameList, PlayerLabel, shortDate, dateTime } from './views'
import { ClubHeader } from './navigation'
import { GradeField } from './profile'

type Call = (body?: Record<string, unknown>, path?: string) => Promise<Club>
export function GuestPortal({
  club,
  api,
  accept,
  library,
  route,
}: {
  club: Club
  api: Call
  accept: (c: Club) => void
  library: ReactNode
  route: string
}) {
  const area = route.split('/')[0]
  const [filter, filterBy] = useState<Filter>('all'),
    [selected, show] = useState<number>()
  const [games, list] = useState<Game[]>([]),
    [error, warn] = useState(''),
    [busy, wait] = useState(false)
  const [loading, fetching] = useState(false)
  const member = club.players.find((p) => p.id === selected)
  const rank = standings(club.players).find((r) => r.p.id === selected)
  useEffect(() => {
    let valid = true
    warn('')
    list([])
    if (!selected) return
    fetching(true)
    api(undefined, '?player=' + selected)
      .then((data) => {
        if (valid) list(data.games)
      })
      .catch((err) => {
        if (valid) warn(err.message)
      })
      .finally(() => {
        if (valid) fetching(false)
      })
    return () => {
      valid = false
    }
  }, [selected, club.revision])
  useEffect(() => {
    if (area !== 'dashboard') show(undefined)
    if (area === 'join') document.querySelector<HTMLInputElement>('.joinPanel input[name=code]')?.focus()
  }, [area])
  async function join(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    wait(true)
    warn('')
    const form = new FormData(e.currentTarget)
    const code = form.get('code')
    try {
      const c = await api({ action: 'join', code, grade: Number(form.get('grade')) })
      location.hash = 'dashboard'
      accept(c)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <ClubHeader guest route={route} onNavigate={() => show(undefined)}>
        <div className="row">
          <span className="guestTitle">Guest</span>
          <button className="link" onClick={() => signOut(getAuth())}>
            <LogOut />
            Sign out
          </button>
        </div>
      </ClubHeader>
      <main className="wrap">
        {library ? (
          <>
            <a className="link" href="#dashboard" onClick={() => show(undefined)}>
              <ChevronLeft />
              Club leaderboard
            </a>
            {library}
          </>
        ) : (
          <>
            <div className="pageHeading">
              <h1>{member ? 'Player profile' : 'Club leaderboard'}</h1>

              {member && (
                <button className="link" onClick={() => show(undefined)}>
                  <ChevronLeft />
                  All players
                </button>
              )}
            </div>
            <div className="guestLayout">
              <div>
                {member ? (
                  <>
                    <div className="panel publicProfile">
                      <div className="row">
                        <Avatar player={member} size={58} />
                        <div>
                          <h2>
                            <PlayerLabel player={member} />
                          </h2>
                          <p>
                            {rank?.rank ? 'Rank #' + rank.rank : 'Unranked'} · Club Elo {rank?.elo} ·{' '}
                            {rank?.games} rated {rank?.games === 1 ? 'match' : 'matches'}
                          </p>
                        </div>
                      </div>
                      <div className="ratingLine">
                        {modes
                          .filter((m) => member[m])
                          .map((m) => (
                            <span key={m}>
                              {label(m)} <b>{member[m]}</b>
                            </span>
                          ))}
                      </div>
                    </div>
                    {loading ? (
                      <div className="empty" role="status">
                        Loading games…
                      </div>
                    ) : (
                      <GameList
                        title="Recent club games"
                        players={club.players}
                        games={games}
                        profile={show}
                      />
                    )}
                  </>
                ) : (
                  <Ranking
                    club={club}
                    open={(id) => {
                      show(id)
                      window.scrollTo(0, 0)
                    }}
                    filter={filter}
                    setFilter={filterBy}
                    busy={busy}
                  />
                )}
              </div>
              <aside id="join" className="joinPanel panel">
                <h2>
                  <KeyRound className="blue" />
                  Join as a member
                </h2>
                <p>
                  You’re viewing the club as a guest. Use an invite code from your admin to link
                  Chess.com and complete assignments. Only members and the admin see your grade.
                </p>
                <form onSubmit={join}>
                  <label>
                    Invite code
                    <input
                      name="code"
                      maxLength={32}
                      placeholder="Enter your code"
                      required
                      autoCapitalize="characters"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                  <GradeField />
                  <button className="primary wide" disabled={busy}>
                    {busy ? 'Joining…' : 'Join club'}
                  </button>
                </form>
                {error && (
                  <p role="alert" className="error">
                    {error}
                  </p>
                )}
              </aside>
            </div>
          </>
        )}
        <footer>
          SPPS Chess Club{' '}
          <a target="_blank" href="/credits.txt" rel="noreferrer">
            Credits
          </a>
        </footer>
      </main>
    </>
  )
}
type Change =
  | { action: 'role'; id: number; role: 'admin' | 'member' }
  | { action: 'import'; schema: string; assignments: unknown[] }
  | { action: 'invite' | 'revoke-invite' | 'membership'; id?: number; decision?: string }
export function Management({
  club,
  busy,
  send,
  refresh,
}: {
  club: Club
  busy: boolean
  send: (payload: Change, msg: string) => Promise<void>
  refresh: () => void
}) {
  const [uploadError, fileWarn] = useState('')
  const [copied, copy] = useState(false)
  const [pending, confirm] = useState<{ text: string; label: string; change: Change } | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (pending) dialog.current?.showModal()
  }, [pending])
  const expires = club.inviteExpires && club.inviteExpires > Date.now() ? club.inviteExpires : 0
  function roleAction(row: RosterRecord, role: 'admin' | 'member') {
    const person = club.players.find((p) => p.id === row.id)
    if (!club.owner || !person || row.role === role) return
    const name =
      display(person) + (person.handle ? ' · @' + person.handle : '') + ' (member #' + row.id + ')'
    confirm({
      label: role === 'admin' ? 'Make admin' : 'Change to member',
      text:
        role === 'admin'
          ? 'Make ' +
            name +
            ' an admin? They can manage tournaments, assignments, invitations, regular members and About Us. Only you can change roles, read feedback or manage email.'
          : 'Remove admin access for ' +
            name +
            '? They will keep their membership, games and tournament results.',
      change: { action: 'role', id: row.id, role },
    })
  }
  function memberAction(row: RosterRecord) {
    const paused = row.membership === 'suspended'
    const member = club.players.find((p) => p.id === row.id)
    const whom = member
      ? display(member) + ' · ' + (member.handle ? '@' + member.handle : 'Member ' + member.id)
      : row.handle || 'member ' + row.id
    confirm({
      label: paused ? 'Restore access' : 'Pause access',
      text: paused
        ? 'Restore club access for ' + whom + '?'
        : 'Pause access for ' + whom + '? They will be hidden from the leaderboard until restored.',
      change: { action: 'membership', id: row.id, decision: paused ? 'restore' : 'suspend' },
    })
  }
  return (
    <>
      <div className="pageHeading">
        <h1>Club administration</h1>
        <div className="actions">
          {club.owner && (
            <>
              <a className="outline" href="#admin/email">
                <Mail />
                Change sign-in email
              </a>
              <a className="outline" href="#inbox">
                <Inbox />
                Feedback inbox
              </a>
            </>
          )}
          <button disabled={busy} className="outline" onClick={refresh}>
            <RefreshCw />
            Refresh roster
          </button>
        </div>
      </div>
      <div className="detailGrid">
        <section className="panel roster">
          <div className="panelTop">
            <h2>
              <Users className="blue" />
              Members
            </h2>
          </div>
          <div className="row rosterRow">
            <ShieldCheck className="blue" />
            <PlayerLabel player={club.players.find((p) => p.id === club.self)!} />
            <span className="push muted">{club.owner ? 'Owner' : 'Admin'} · You</span>
          </div>
          {club.management?.map((row) => {
            const member = club.players.find((p) => p.id === row.id)
            return (
              <div className="rosterRow" key={row.id}>
                <div>
                  {member ? <PlayerLabel player={member} /> : <b>{row.handle || 'Member ' + row.id}</b>}
                  <small>
                    Member #{row.id}
                    {row.membership === 'suspended'
                      ? ' · Paused'
                      : !row.handle
                        ? ' · Awaiting Chess.com link'
                        : member?.nickname
                          ? ' · @' + row.handle
                          : row.requested
                            ? ' · Joined ' + shortDate(row.requested)
                            : ''}
                  </small>
                </div>
                <div className="rosterActions">
                  {club.owner && member && row.role !== 'owner' ? (
                    <span className="with-select">
                      <select
                        aria-label={'Role for ' + display(member) + ', member ' + row.id}
                        value={row.role}
                        disabled={busy}
                        onChange={(e) =>
                          roleAction(row, e.target.value === 'admin' ? 'admin' : 'member')
                        }
                      >
                        <option value="member">Member</option>
                        <option value="admin">Admin</option>
                      </select>
                      <ChevronDown />
                    </span>
                  ) : (
                    row.role !== 'member' && (
                      <span className="muted">{row.role === 'owner' ? 'Owner' : 'Admin'}</span>
                    )
                  )}
                  {row.role === 'member' && (
                    <button className="link" onClick={() => memberAction(row)} disabled={busy}>
                      {row.membership === 'suspended' ? 'Restore access' : 'Pause access'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
          {!club.management?.length && (
            <div className="empty">Members will appear here after they redeem an invite code.</div>
          )}
        </section>
        <section className="panel joinPanel">
          <h2>
            <KeyRound className="blue" />
            Club invite code
          </h2>
          <p>
            Share the code privately with club members. Multiple people can use it for 30 days. You can
            replace or revoke it at any time.
          </p>
          {expires > 0 && (
            <p className="row">
              <Clock3 />
              Expires {dateTime(expires)}
            </p>
          )}
          {club.code && expires > 0 && (
            <>
              <div className="inviteCode">
                <code>{club.code}</code>
                <button
                  className="link"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(club.code!)
                      copy(true)
                      setTimeout(() => copy(false), 2000)
                    } catch {
                      window.prompt('Copy this code', club.code)
                    }
                  }}
                >
                  {copied ? <Check /> : <Copy />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="hint">
                Copy this code now. You won’t be able to see it again after refreshing.
              </p>
            </>
          )}
          <div className="actions">
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                expires
                  ? confirm({
                      label: 'Replace code',
                      text: 'The old code will stop working immediately. Existing members keep access.',
                      change: { action: 'invite' },
                    })
                  : send({ action: 'invite' }, 'Invite code created.')
              }
            >
              {expires ? 'Replace code' : 'Create invite code'}
            </button>
            {expires > 0 && (
              <button
                className="outline danger"
                disabled={busy}
                onClick={() =>
                  confirm({
                    label: 'Revoke code',
                    text: 'Stop new members from joining with this code? Existing accounts keep their roles.',
                    change: { action: 'revoke-invite' },
                  })
                }
              >
                Revoke
              </button>
            )}
          </div>
        </section>
      </div>
      <section className="panel joinPanel transfer">
        <h2>Import assignments</h2>
        <p>
          Choose the JSON file exported by the original SPPS dashboard. Dates and instructions carry
          over. Matching assignments are skipped. Members start with fresh progress.
        </p>
        <label className="fileLabel">
          {busy ? 'Working…' : 'Choose export file'}
          <input
            aria-label="Import assignments"
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              fileWarn('')
              if (!file) return
              try {
                if (file.size > 180000) throw Error()
                const source = JSON.parse(await file.text())
                if (source.schema !== 'spps-assignments-v1' || !Array.isArray(source.assignments))
                  throw Error()
                const { schema, assignments } = source
                confirm({
                  label: 'Import assignments',
                  text:
                    'Add ' +
                    assignments.length +
                    ' assignment(s) for all club members? Duplicate entries will be skipped.',
                  change: { action: 'import', schema, assignments },
                })
              } catch {
                fileWarn('Select the original spps-assignments.json file.')
              }
            }}
          />
        </label>
        {uploadError && (
          <div role="alert" className="error">
            {uploadError}
          </div>
        )}
      </section>
      {pending && (
        <dialog ref={dialog} aria-label="Confirm access change" onCancel={() => confirm(null)}>
          <div className="dialogBody">
            <h2>{pending.label}</h2>
            <p>{pending.text}</p>
            <div className="formActions">
              <button className="outline" onClick={() => confirm(null)}>
                Cancel
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={() => {
                  send(
                    pending.change,
                    pending.change.action === 'import'
                      ? 'Assignment import complete.'
                      : pending.change.action === 'role'
                        ? 'Role updated.'
                        : 'Club access updated.',
                  )
                  confirm(null)
                }}
              >
                {pending.label}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  )
}
