import { useEffect, useState } from 'react'
import { Check, ChevronDown, Clipboard, Download, FileUp, Microscope, Trash2 } from 'lucide-react'
import { display, type Club } from '../lib/club'
import {
  gameLimit,
  isFinal,
  pointsEvent,
  maxSeries,
  points,
  results,
  revised,
  roundCount,
  roundName,
  seriesLabel,
  type Match,
  type Tournament,
} from '../lib/tournaments'
import { gameNotation, notationLimit, parseRecord, resultCode } from '../lib/notation'

export type Review = (pgn: string, eventId: number) => void
type FetchClub = <T>(body?: Record<string, unknown>, path?: string) => Promise<T>
export function MatchSettings({
  lengths,
  set,
  count,
  base,
  change,
}: {
  lengths: number[]
  set: (v: number[]) => void
  count: number
  base: number
  change: (v: number) => void
}) {
  const choices = Array.from({ length: maxSeries }, (_, i) => (
    <option key={i} value={i + 1}>
      {seriesLabel(i + 1)}
    </option>
  ))
  const edits = lengths.slice(0, count).filter((n) => n !== base).length
  return (
    <fieldset className="roundSettings scheduleSettings">
      <legend>Games per pairing</legend>
      <label className="settingLine">
        All rounds
        <span className="with-select">
          <select
            value={base}
            onChange={(e) => {
              const n = Number(e.target.value)
              change(n)
              set(lengths.map(() => n))
            }}
          >
            {choices}
          </select>
          <ChevronDown />
        </span>
      </label>
      {count > 1 && (
        <details>
          <summary>Customize by round{edits ? ' (' + edits + ' changed)' : ''}</summary>
          <div className="perRound">
            {lengths.slice(0, count).map((value, i) => (
              <label className="settingLine" key={i}>
                Round {i + 1}
                <span className="with-select">
                  <select
                    value={value}
                    onChange={(e) => set(lengths.map((n, j) => (j === i ? Number(e.target.value) : n)))}
                  >
                    {choices}
                  </select>
                  <ChevronDown />
                </span>
              </label>
            ))}
          </div>
        </details>
      )}
      <p className="hint">
        A pairing is worth 1 point for a win or ½ for a draw.{' '}
        {lengths.slice(0, count).some((n) => n > 1) &&
          'Stop when one player can’t catch up. A tied series ends in a draw.'}
      </p>
    </fieldset>
  )
}

export function RoundSettings({
  signup,
  count,
  lengths,
  set,
}: {
  signup: boolean
  count: number
  lengths: number[]
  set: (values: number[]) => void
}) {
  const size = signup ? roundCount : Math.max(1, Math.ceil(Math.log2(Math.max(2, count))))
  return (
    <fieldset className="roundSettings">
      <legend>Games per pairing</legend>
      <p className="hint">
        {signup
          ? 'Only rounds needed for the final player count will be used.'
          : 'Each pairing in a round uses the same number of games.'}
      </p>
      <div className="roundFields">
        {Array.from({ length: size }, (_, i) => size - i - 1).map((i) => (
          <label key={i}>
            {roundName(2 ** i)}
            <span className="with-select">
              <select
                value={lengths[i]}
                onChange={(e) => set(lengths.map((n, j) => (j === i ? Number(e.target.value) : n)))}
              >
                {Array.from({ length: maxSeries }, (_, j) => (
                  <option key={j} value={j + 1}>
                    {j + 1}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </span>
          </label>
        ))}
      </div>
      {(size > 1 || lengths.slice(0, size).some((n) => n > 1)) && (
        <p className="hint">
          {lengths.slice(0, size).some((n) => n > 1)
            ? 'Stop when the other player can’t catch up. '
            : ''}
          {size > 1 && 'Before the final, tied matches continue until someone wins.'}
        </p>
      )}
    </fieldset>
  )
}

type Props = {
  club: Club
  t: Tournament
  m: Match
  edit: boolean
  request: FetchClub
  analyze: Review
  close: () => void
  save: (fields: Record<string, unknown>) => Promise<void>
}
export function Series(props: Props) {
  const { t, m, edit } = props
  const games = results(t, m)
  const limit = gameLimit(t, m.key)
  const first = games.findIndex((_, i) => !!t.records?.[m.key + '.' + i])
  const [index, select] = useState(edit && m.winner === null ? games.length : Math.max(0, first))
  const len = games.length + (edit && m.winner === null ? 1 : 0)
  return (
    <>
      <div className="seriesScore">
        <span>{seriesLabel(limit)}</span>
        <b>
          {points(games, m.a!)} – {points(games, m.b!)}
        </b>
      </div>
      {len > 1 && (
        <div className="gameTabs" aria-label="Games">
          {Array.from({ length: len }, (_, i) => (
            <button key={i} aria-pressed={index === i} onClick={() => select(i)}>
              {i >= limit ? 'Tiebreak ' + (i - limit + 1) : 'Game ' + (i + 1)}
              {t.records?.[m.key + '.' + i] && <span>PGN</span>}
            </button>
          ))}
        </div>
      )}
      <GameRecord key={index} {...props} index={index} />
    </>
  )
}
function GameRecord({
  t,
  m,
  club,
  index,
  close,
  edit,
  request,
  analyze,
  save,
}: Props & { index: number }) {
  const games = results(t, m)
  const prev = games[index] ?? null
  const [winner, pick] = useState<number | null>(prev)
  const ref = m.key + '.' + index
  const existing = t.records?.[ref]
  const pair = [m.a!, m.b!]
  const name = (id: number) => {
    const player = club.players.find((p) => p.id === id)
    return t.entrants.find((p) => p.id === id)?.alias || (player ? display(player) : 'Member ' + id)
  }
  const guest = t.entrants.some((e) => e.alias && pair.includes(e.id))
  const [white, setWhite] = useState(existing ?? pair[index % 2])
  const [loaded, load] = useState('')
  const [draft, type] = useState<string | null | undefined>()
  const [adding, upload] = useState(false)
  const [error, warn] = useState('')
  const [copied, copy] = useState(false)
  const [busy, wait] = useState(false)
  useEffect(() => {
    if (!existing) return
    let active = true
    request<{ pgn: string }>(
      undefined,
      '?tournaments=' + t.id + '&record=' + ref + '&version=' + t.version,
    )
      .then((r) => {
        if (active) load(r.pgn)
      })
      .catch((e) => {
        if (active) warn(e.message)
      })
    return () => {
      active = false
    }
  }, [ref, t.id, t.version, request, existing])
  let parsed: ReturnType<typeof parseRecord> | undefined
  let invalid = ''
  if (draft || (loaded && draft === undefined)) {
    try {
      parsed = parseRecord(draft || loaded)
    } catch (e) {
      invalid = (e as Error).message
    }
  }
  const other = pair.find((n) => n !== white)!
  const selected = winner !== null
  const code = resultCode(winner ?? 0, white)
  const pgnName = (id: number) =>
    t.entrants.find((p) => p.id === id)?.alias ||
    club.players.find((p) => p.id === id)?.handle ||
    'Member ' + id
  const pgn = parsed
    ? gameNotation(parsed, selected ? code : parsed.result, pgnName(white), pgnName(other))
    : ''
  const changed = winner !== prev
  const mismatch = selected && parsed && parsed.result !== '*' && parsed.result !== code
  const next = revised(t, m, index, winner)
  const canSave =
    !(existing && draft === undefined && !loaded && selected) &&
    !busy &&
    !invalid &&
    !mismatch &&
    !error &&
    (!adding || !!draft) &&
    (changed || draft !== undefined) &&
    (selected || prev !== null)
  function paste(value: string, side = white) {
    warn('')
    type(value)
    try {
      const rec = parseRecord(value)
      const actual = pair.find(
        (id) =>
          club.players.find((p) => p.id === id)?.handle?.toLowerCase() === rec.white?.toLowerCase(),
      )
      if (actual !== undefined && actual !== side) setWhite(actual)
      resultFromFile(rec.result, actual ?? side)
    } catch {}
  }
  function resultFromFile(result: string, side: number) {
    if (result === '1-0') pick(side)
    if (result === '0-1') pick(pair.find((n) => n !== side)!)
    if (result === '1/2-1/2') pick(0)
  }
  async function commit() {
    if (!canSave) return
    wait(true)
    try {
      await save({ winner, index, pgn: winner === null ? null : draft, white })
    } finally {
      wait(false)
    }
  }
  return (
    <div className="gameRecord">
      {edit ? (
        <>
          <p className="seriesHint">
            {isFinal(t, m.key) && t.finalTiebreak === false
              ? 'A tied final gives both players first place.'
              : 'Choose a winner or a draw.'}{' '}
            {guest
              ? 'Games against guests are unrated.'
              : 'Wins, draws and losses count toward club Elo when the tournament ends.'}
          </p>
          {pair.map((id) => (
            <button
              key={id}
              className="resultChoice"
              aria-pressed={id === winner}
              onClick={() => pick(id)}
            >
              <b>{name(id)}</b>
              {winner === id && (
                <span>
                  Winner <Check />
                </span>
              )}
            </button>
          ))}
          <div className="gameOptions">
            <button className="drawChoice" aria-pressed={winner === 0} onClick={() => pick(0)}>
              Draw ½–½
            </button>
            {prev !== null && (
              <button className="link" disabled={winner === null} onClick={() => pick(null)}>
                Clear result
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="seriesOutcome">
          <strong>{name(m.a!)}</strong> vs <strong>{name(m.b!)}</strong>
          <br />
          {prev === 0 ? 'Draw' : name(prev!) + ' won this game.'}
        </p>
      )}
      {existing && draft === undefined && !loaded && !error && <p role="status">Loading PGN…</p>}
      {pgn && !adding && (
        <div className="recordView">
          <div className="row">
            <b>PGN</b>
            <button
              className="link push"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(pgn)
                  copy(true)
                } catch {
                  warn('Select and copy the text below.')
                }
              }}
            >
              <Clipboard />
              {copied ? 'Copied' : 'Copy'}
            </button>
            <a
              download={'tournament-' + t.id + '-' + ref + '.pgn'}
              className="link"
              href={'data:application/x-chess-pgn;charset=utf-8,' + encodeURIComponent(pgn)}
            >
              <Download />
              Download
            </a>
          </div>
          <pre>{pgn}</pre>
          <button className="primary wide" onClick={() => analyze(pgn, t.id)}>
            <Microscope />
            Analyze game
          </button>
        </div>
      )}
      {!edit && !existing && <p>No PGN has been uploaded for this game.</p>}
      {edit &&
        (adding ? (
          <div className="gameUpload">
            <label className="fileLabel">
              <FileUp />
              Choose PGN file
              <input
                type="file"
                accept=".pgn,.txt"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (file)
                    try {
                      if (file.size > notationLimit) throw Error('Choose a file under 64 KB.')
                      paste(await file.text())
                    } catch (e) {
                      warn((e as Error).message)
                    }
                }}
              />
            </label>
            <label>
              Or paste PGN
              <textarea
                rows={3}
                maxLength={notationLimit}
                placeholder="1. e4 e5 2. Nf3 Nc6"
                value={draft ?? ''}
                onChange={(e) => paste(e.target.value)}
              />
            </label>
            <label>
              White
              <span className="with-select">
                <select
                  value={white}
                  onChange={(e) => {
                    setWhite(Number(e.target.value))
                    if (parsed) resultFromFile(parsed.result, Number(e.target.value))
                  }}
                >
                  {pair.map((id) => (
                    <option key={id} value={id}>
                      {name(id)}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            </label>
            <p className="hint">
              {parsed ? 'PGN loaded. ' : ''}Confirm the colors and result. Members and guests can review
              the moves in History. File headers and comments stay private.
            </p>
            <button
              className="link"
              onClick={() => {
                upload(false)
                type(undefined)
                setWhite(existing ?? pair[index % 2])
                pick(prev)
                warn('')
              }}
            >
              Cancel upload
            </button>
          </div>
        ) : (
          <div className="recordActions">
            <button
              className="link"
              onClick={() => {
                upload(true)
                type('')
                warn('')
              }}
            >
              <FileUp />
              {existing && draft !== null ? 'Replace PGN' : 'Upload PGN'}
            </button>
            {existing && (
              <button
                className="link"
                onClick={() => {
                  type(draft === null ? undefined : null)
                  warn('')
                }}
              >
                <Trash2 />
                {draft === null ? 'Undo removal' : 'Remove PGN'}
              </button>
            )}
          </div>
        ))}
      {(invalid || error || mismatch) && (
        <p className="error" role="alert">
          {invalid || error || 'The result differs from the PGN. Check the colors or remove the file.'}
        </p>
      )}
      {edit && (
        <>
          {pointsEvent(t) &&
            changed &&
            prev !== null &&
            t.format === 'swiss' &&
            Number(m.key.split('-')[0]) + 1 < (t.pairings?.length ?? 0) && (
              <p className="resultWarning">
                This changes the standings. Published pairings and games in later rounds stay in place.
              </p>
            )}
          {isFinal(t, m.key) && changed && next.winner === 0 && (
            <p className="seriesHint" role="status">
              Saving this score will finish the tournament with both finalists in first place.
            </p>
          )}
          {t.status === 'finished' && changed && (next.winner === null || next.clear.length > 0) && (
            <p className="resultWarning">
              Reopening this tournament removes its Elo changes until all results are in again.
            </p>
          )}
          {changed && next.removed.length > 0 && (
            <p className="resultWarning">
              This clears {next.removed.length} game {next.removed.length === 1 ? 'result' : 'results'}{' '}
              and any attached PGNs
              {pointsEvent(t) ? ' in this pairing' : ' in this pairing and affected later rounds'}.
            </p>
          )}
          {draft === null && selected && (
            <p className="resultWarning">Saving will remove this PGN from the tournament.</p>
          )}
          <div className="formActions">
            <button className="outline" onClick={close}>
              Back
            </button>
            <button className="primary" disabled={!canSave} onClick={commit}>
              {changed ? 'Save result' : draft !== undefined ? 'Save PGN' : 'Save result'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
