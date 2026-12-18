import { useState, useEffect } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Shuffle, Pencil } from 'lucide-react'
import { display, type Club } from '../lib/club'
import {
  archived,
  gameLimit,
  played,
  points,
  results,
  seriesLabel,
  table,
  type Match,
  type Tournament,
} from '../lib/tournaments'
import { PlayerLabel } from './views'

export function entrantName(club: Club, t: Tournament, id: number) {
  const guest = t.entrants.find((p) => p.id === id)?.alias
  const player = club.players.find((p) => p.id === id)
  return guest ? guest + ' (Guest)' : player ? display(player) : 'Member ' + id
}
export function Entrant({ club, t, id }: { club: Club; t: Tournament; id: number }) {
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

export function PairingBoard({
  t,
  club,
  admin,
  choose,
  busy,
  run,
  rounds,
}: {
  t: Tournament
  club: Club
  admin: boolean
  choose: (m: Match) => void
  busy: boolean
  run: (op: string) => Promise<void>
  rounds: Match[][]
}) {
  const [selected, select] = useState<number | null>(null)
  const [showTable, toggle] = useState(false)
  const count = rounds.length
  const firstOpen = rounds.findIndex((r) => r.some((m) => !m.bye && m.winner === null))
  const current = firstOpen < 0 ? count - 1 : firstOpen
  const step = Math.min(selected ?? current, count - 1)
  const matches = rounds[step]
  const done = matches.filter((m) => !m.bye && m.winner !== null).length
  const boards = matches.filter((m) => !m.bye).length
  const swiss = t.format === 'swiss'
  const canPair = swiss && t.status === 'live' && count < t.roundLimit! && played(rounds)
  const editable = admin && t.status !== 'cancelled'
  const rows = table(t, rounds)
  const tie = swiss ? 'Buchholz' : 'Sonneborn–Berger'
  useEffect(() => {
    select(null)
  }, [count])
  function setRound(r: number) {
    select(r === current ? null : r)
  }
  return (
    <>
      <div className="pointsTabs">
        <button aria-pressed={!showTable} onClick={() => toggle(false)}>
          Pairings
        </button>
        <button aria-pressed={showTable} onClick={() => toggle(true)}>
          Standings
        </button>
      </div>
      <div className={'pointsBoard' + (showTable ? ' showTable' : '')}>
        <section className="schedulePane" aria-label="Round pairings">
          <div className="scheduleTop">
            <div className="roundNav">
              <button aria-label="Previous round" disabled={!step} onClick={() => setRound(step - 1)}>
                <ChevronLeft />
              </button>
              <span className="with-select">
                <select
                  aria-label="Go to round"
                  value={step}
                  onChange={(e) => setRound(Number(e.target.value))}
                >
                  {rounds.map((r, i) => (
                    <option key={i} value={i}>
                      Round {i + 1} of {t.roundLimit}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
              <button
                aria-label="Next round"
                disabled={step + 1 === count}
                onClick={() => setRound(step + 1)}
              >
                <ChevronRight />
              </button>
            </div>
            <span className="muted" role="status">
              {done} / {boards} complete
            </span>
          </div>
          {canPair && (
            <div className="pairNext">
              <span>
                {admin ? 'All results are in.' : 'Waiting for round ' + (count + 1) + ' pairings.'}
              </span>
              {admin && (
                <button className="primary" disabled={busy} onClick={() => run('pair')}>
                  <Shuffle /> Pair round {count + 1}
                </button>
              )}
            </div>
          )}
          <div className="scheduleCaption">
            <span>{seriesLabel(gameLimit(t, matches[0].key))} per pairing</span>
            {step !== current && firstOpen >= 0 && (
              <button className="link" onClick={() => select(null)}>
                Go to round {current + 1}
              </button>
            )}
          </div>
          {matches.map((m, i) => {
            if (m.bye)
              return (
                <div key={m.key} className="restLine">
                  <Entrant t={t} club={club} id={(m.a || m.b)!} />
                  <span>{swiss ? 'Bye · 1 point' : 'Rest · 0 points'}</span>
                </div>
              )
            const games = results(t, m)
            const records = games.filter((_, j) => t.records?.[m.key + '.' + j]).length
            const canOpen = editable || (archived(t) && games.length > 0)
            const body = (
              <>
                <span className="boardIndex" title={'Board ' + (i + 1)}>
                  {i + 1}
                </span>
                <span className="fixturePlayers">
                  {[m.a!, m.b!].map((id) => (
                    <span key={id} className={'fixtureSeat' + (m.winner === id ? ' winner' : '')}>
                      <span
                        className={
                          'disc ' + ((t.records?.[m.key + '.0'] ?? m.a) === id ? 'white' : 'black')
                        }
                        title={
                          (t.records?.[m.key + '.0'] ?? m.a) === id
                            ? 'White in game 1'
                            : 'Black in game 1'
                        }
                      />
                      <Entrant t={t} club={club} id={id} />
                      <strong>{games.length ? points(games, id) : '–'}</strong>
                    </span>
                  ))}
                </span>
                <span className="fixtureAction">
                  <span>
                    {m.winner === 0
                      ? 'Draw'
                      : m.winner !== null
                        ? 'Final'
                        : games.length
                          ? 'Playing'
                          : editable
                            ? 'Record'
                            : 'Pending'}
                  </span>
                  {canOpen && records > 0 && (
                    <small>
                      {records} PGN{records > 1 ? 's' : ''}
                    </small>
                  )}
                </span>
                {canOpen ? editable ? <Pencil /> : <ChevronRight /> : <span />}
              </>
            )
            return canOpen ? (
              <button
                className="fixture"
                key={m.key}
                disabled={busy}
                aria-label={
                  (editable ? (games.length ? 'Edit result' : 'Record result') : 'View games') +
                  ' for ' +
                  entrantName(club, t, m.a!) +
                  ' vs ' +
                  entrantName(club, t, m.b!)
                }
                onClick={() => choose(m)}
              >
                {body}
              </button>
            ) : (
              <div key={m.key} className="fixture">
                {body}
              </div>
            )
          })}
          <p className="hint">
            {editable
              ? 'Select a pairing to record results or upload a PGN.'
              : archived(t)
                ? 'Select a pairing to review the games.'
                : 'Results update as games are recorded.'}{' '}
            {swiss &&
              t.status === 'live' &&
              !canPair &&
              count < t.roundLimit! &&
              'The next round can be paired once every result is in.'}
          </p>
        </section>
        <section className="resultsPane">
          <h3>
            {t.status === 'live'
              ? 'Live standings'
              : t.status === 'finished'
                ? 'Final standings'
                : 'Standings'}
          </h3>
          <table aria-label="Tournament standings">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Player</th>
                <th scope="col" title="Wins, draws, losses">
                  W–D–L
                </th>
                <th scope="col" title={tie}>
                  {swiss ? 'BH' : 'SB'}
                </th>
                <th scope="col">Pts</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className={p.rank === 1 && t.status === 'finished' ? 'firstPlace' : ''}>
                  <td>{p.rank}</td>
                  <th scope="row">
                    <Entrant t={t} club={club} id={p.id} />
                  </th>
                  <td>
                    {p.wins}–{p.draws}–{p.losses}
                  </td>
                  <td>{p.tiebreak}</td>
                  <td>{p.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="scoreNote">
            Win 1 · Draw ½ · Loss 0{t.entrants.length % 2 !== 0 && (swiss ? ' · Bye 1' : ' · Rest 0')}
          </p>
          <details className="scoreRules">
            <summary>How are ties decided?</summary>
            <p>
              {swiss
                ? 'Buchholz (BH) adds the current scores of opponents you’ve played. A bye adds no tiebreak points.'
                : 'Sonneborn–Berger (SB) adds the points of opponents you beat and half the points of those you drew with.'}{' '}
              Higher scores break ties. Players still tied share a place.
            </p>
            <p>
              W–D–L counts completed pairings. A best-of series counts as one pairing. Club Elo counts
              each eligible game when the tournament finishes.
            </p>
          </details>
        </section>
      </div>
    </>
  )
}
