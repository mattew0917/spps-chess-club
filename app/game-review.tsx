import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChartNoAxesCombined,
  RefreshCw,
  BookOpen,
  StopCircle,
} from 'lucide-react'
import { Chess } from 'chess.js'
import {
  display,
  label,
  modes,
  reviewLimit,
  type Filter,
  type Club,
  type Game,
  type Player,
} from '../lib/club'
import {
  drills,
  practicePlan,
  type GameReport,
  type Choice,
  type ReviewPage,
  type Source,
  type Lesson,
} from '../lib/game-review'
import { useBoard } from './board'
import { request } from './api'
import { reviewEngine } from './review-engine'
import { dateTime } from './views'
import './game-review.css'

type Item = { report: GameReport; version?: number }
export type ReviewSession = {
  items: Item[]
  source: Source
  index: number
  coaching: boolean
  limit: number
  skipped: string[]
  lesson?: Lesson
  remaining?: number
}
type Props = {
  club: Club
  player: Player
  busy: boolean
  session: RefObject<ReviewSession | null>
  sync: () => void
  connect: () => void
  older: () => void
  analyze: (game: Pick<Game, 'pgn' | 'color'> & { reviewPly: number }) => void
}

function opponent(g: Choice, club: Club) {
  if (!('event' in g)) return g.opponent
  const p = club.players.find((p) => p.id === g.opponent)
  return p ? display(p) : 'Member ' + g.opponent
}
async function load(g: Choice, club: Club): Promise<Game> {
  if (!('event' in g)) return g
  const { pgn } = await request<{ pgn: string }>(
    undefined,
    '?tournaments=' + g.event + '&record=' + g.ref + '&version=' + g.version,
  )
  return {
    ...g,
    opponent: opponent(g, club),
    color: g.white === club.self ? 'white' : 'black',
    rating: null,
    pgn,
    clock: '',
  }
}

function RecordLine({ games }: { games: Choice[] }) {
  const counts = (['Win', 'Draw', 'Loss'] as const).map((s, i) => {
    const n = games.filter((g) => g.result === s).length
    return {
      s,
      n,
      word: [
        ['win', 'wins'],
        ['draw', 'draws'],
        ['loss', 'losses'],
      ][i][n === 1 ? 0 : 1],
    }
  })
  return (
    <div className="batchRecord">
      <div className="batchBar" aria-hidden="true">
        {counts.map(({ s, n }) => n > 0 && <i key={s} className={s} style={{ flexGrow: n }} />)}
      </div>
      <div>
        {counts.map(({ s, n, word }) => (
          <span key={s}>
            <b>{n}</b> {word}
          </span>
        ))}
      </div>
    </div>
  )
}

function Picker({
  player,
  club,
  busy,
  connect,
  sync,
  older,
  onFinish,
}: { onFinish: (r: ReviewSession) => void } & Props) {
  const [source, setSource] = useState<Source>('chesscom')
  const [mode, format] = useState<Filter>('all')
  const [manual, select] = useState(false)
  const [count, type] = useState('3')
  const [checked, choose] = useState<Set<string>>(new Set())
  const [page, setPage] = useState<ReviewPage>()
  const [loading, wait] = useState(true)
  const [error, warn] = useState('')
  const [again, retry] = useState(0)
  const [progress, track] = useState<{ index: number; name: string; percent: number } | null>(null)
  const run = useRef<AbortController | null>(null)
  const requestId = useRef(0)
  const size = Number(count)
  const valid = Number.isInteger(size) && size >= 1 && size <= reviewLimit
  const games = page?.games ?? []
  const selected = manual
    ? games.filter((g) => checked.has(g.game_id))
    : games.slice(0, valid ? size : 0)
  const path = '?review=' + source + '&mode=' + mode
  const revision = source === 'club' ? club.revision : player.synced
  async function getPage(append: boolean) {
    const ticket = ++requestId.current
    wait(true)
    warn('')
    const rows = append ? [...games] : []
    if (!append) setPage(undefined)
    try {
      let data: ReviewPage
      do {
        data = await request<ReviewPage>(undefined, path + '&offset=' + rows.length)
        if (ticket !== requestId.current) return
        rows.push(...data.games)
      } while (data.more && !manual && valid && size > rows.length)
      setPage({ ...data, games: [...new Map(rows.map((g) => [g.game_id, g])).values()] })
    } catch (e) {
      if (ticket === requestId.current) warn((e as Error).message)
    } finally {
      if (ticket === requestId.current) wait(false)
    }
  }
  useEffect(() => {
    if (run.current) return
    choose(new Set())
    void getPage(false)
    return () => {
      requestId.current++
    }
  }, [path, revision, again])
  useEffect(() => {
    if (page?.more && !loading && !error && !manual && valid && size > games.length) void getPage(true)
  }, [manual, size, loading, page, error])
  useEffect(
    () => () => {
      run.current?.abort()
    },
    [],
  )
  function toggle(id: string) {
    const next = new Set(checked)
    if (next.has(id)) next.delete(id)
    else if (next.size < reviewLimit) next.add(id)
    choose(next)
  }
  function cancel() {
    run.current?.abort()
    run.current = null
    track(null)
  }
  async function start() {
    if (!page || run.current || !selected.length || loading) return
    const controller = new AbortController()
    run.current = controller
    const items: Item[] = [],
      skipped: string[] = []
    let engine: ReturnType<typeof reviewEngine> | undefined
    warn('')
    track({ index: 0, name: 'Starting Stockfish…', percent: 0 })
    try {
      engine = reviewEngine(controller.signal)
      await engine.ready
      for (const [index, row] of selected.entries()) {
        if (controller.signal.aborted) return
        const name = opponent(row, club)
        try {
          const game = await load(row, club)
          if (controller.signal.aborted) return
          const report = await engine.analyze(game, (n, max) =>
            track({
              index,
              name: 'Against ' + name,
              percent: Math.floor(((index + n / max) / selected.length) * 100),
            }),
          )
          items.push({ report, version: 'event' in row ? row.version : undefined })
        } catch (e) {
          if (engine.stopped) throw e
          skipped.push(name + ' · ' + dateTime(row.ended))
        }
      }
      if (!controller.signal.aborted) {
        if (items.length)
          onFinish({ items, skipped, source, index: 0, coaching: page.coaching, limit: page.limit })
        else
          warn(
            'No selected game could be read. Refresh the list or try a different game with a complete PGN.',
          )
      }
    } catch {
      if (!controller.signal.aborted)
        warn('Stockfish couldn’t finish this review. Check your connection and try again.')
    } finally {
      engine?.stop()
      if (run.current === controller) {
        run.current = null
        track(null)
      }
    }
  }

  const online = source === 'chesscom'
  if (progress)
    return (
      <section className="panel reviewRunning">
        <h2>
          Reviewing game {progress.index + 1} of {selected.length}
        </h2>
        <p>{progress.name}</p>
        <progress aria-label="Review progress" max={100} value={progress.percent} />
        <p>Stockfish is checking each move on this device. Keep this page open.</p>
        <button className="outline" onClick={cancel}>
          <StopCircle />
          Stop review
        </button>
      </section>
    )

  return (
    <div className="reviewPicker">
      <section className="panel">
        <div className="tabbar" role="group" aria-label="Game selection">
          {['Most recent', 'Pick games'].map((s, i) => (
            <button
              key={s}
              aria-pressed={manual === !!i}
              className={manual === !!i ? 'selected' : ''}
              onClick={() => select(!!i)}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="reviewFields">
          <label>
            Source
            <span className="with-select">
              <select value={source} onChange={(e) => setSource(e.target.value as Source)}>
                <option value="chesscom">Chess.com</option>
                <option value="club">Club tournaments</option>
              </select>
              <ChevronDown />
            </span>
          </label>
          <label>
            Format
            <span className="with-select">
              <select value={mode} onChange={(e) => format(e.target.value as Filter)}>
                <option value="all">All formats</option>
                {modes.map((m) => (
                  <option key={m} value={m}>
                    {label(m)}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </span>
          </label>
          {!manual && (
            <label>
              Games
              <input
                type="number"
                min={1}
                max={reviewLimit}
                value={count}
                onChange={(e) => type(e.target.value)}
              />
            </label>
          )}
        </div>
        {!manual && !valid && (
          <p className="error reviewHint" role="alert">
            Enter 1 to {reviewLimit} games.
          </p>
        )}
        {manual && games.length > 0 && (
          <div className="reviewHint">
            {checked.size} of {reviewLimit} selected{' '}
            <button className="link" disabled={!checked.size} onClick={() => choose(new Set())}>
              Clear selection
            </button>
          </div>
        )}
        {error && (
          <div className="error reviewHint" role="alert">
            {error}
            <button className="link" onClick={() => retry((i) => i + 1)}>
              Refresh list
            </button>
          </div>
        )}
        {!loading && !games.length && !error && (
          <div className="empty">
            {online
              ? !player.handle
                ? 'Connect your Chess.com account to review your games.'
                : 'No synced games with moves for this format. Try another format or sync your games.'
              : 'No rated tournament games with a PGN for this format. An admin can add game records in tournament history.'}
          </div>
        )}
        {!!games.length && (
          <div className="reviewGameRow tableHead">
            <span>Opponent</span>
            <span>Result</span>
            <span>Format</span>
            <span>Date</span>
          </div>
        )}
        {(manual ? games : selected).map((g) => {
          const picked = checked.has(g.game_id)
          const black = 'event' in g ? g.white !== player.id : g.color === 'black'
          return (
            <label
              key={g.game_id}
              className={
                'reviewGameRow' + (manual ? ' selectable' : '') + (manual && picked ? ' picked' : '')
              }
            >
              <span>
                {manual && (
                  <input
                    type="checkbox"
                    checked={picked}
                    disabled={!picked && checked.size >= reviewLimit}
                    onChange={() => toggle(g.game_id)}
                  />
                )}
                <i className={'disc' + (black ? ' black' : '')} title={black ? 'Black' : 'White'} />
                <span>
                  <b>{opponent(g, club)}</b>
                  <small>
                    {'event' in g ? g.title + ' · ' : ''}
                    {black ? 'Black' : 'White'} · {label(g.mode)}
                    {'event' in g ? '' : ' · ' + g.clock}
                  </small>
                </span>
              </span>
              <span className={'result ' + g.result}>{g.result}</span>
              <span>{label(g.mode)}</span>
              <time>{dateTime(g.ended)}</time>
            </label>
          )
        })}
        {loading && (
          <p className="empty" role="status">
            Loading games…
          </p>
        )}
        {!loading && manual && page?.more && (
          <button className="more link" onClick={() => getPage(true)}>
            Load more games
            <ChevronDown />
          </button>
        )}
        {online && player.older && !loading && (
          <button
            className="more link"
            disabled={busy}
            onClick={async () => {
              await older()
              retry((n) => n + 1)
            }}
          >
            Import an older month
          </button>
        )}
      </section>
      <aside className="panel reviewStart">
        <h2>
          {selected.length
            ? selected.length + (selected.length === 1 ? ' game' : ' games') + ' to review'
            : 'Choose games'}
        </h2>
        {!!selected.length && <RecordLine games={selected} />}
        {!manual && valid && page && !page.more && size > games.length && !!games.length && (
          <p>Only {games.length} available for this format.</p>
        )}
        <p>
          See the turning point, the strongest ideas for both players and a practice plan for your next
          game.
        </p>
        {online && !player.handle ? (
          <button className="primary wide" onClick={connect}>
            Connect Chess.com
          </button>
        ) : (
          <button
            className="primary wide"
            disabled={
              busy ||
              loading ||
              !selected.length ||
              (!manual && (!valid || Boolean(page?.more && size > games.length)))
            }
            onClick={start}
          >
            Start review
            <ArrowRight />
          </button>
        )}
        <small>
          Stockfish runs on this device.{' '}
          {page?.coaching
            ? 'You can add OpenAI coaching after the review.'
            : 'No API key is needed for Stockfish.'}
        </small>
        {online && player.handle && (
          <button disabled={busy} className="link" onClick={sync}>
            <RefreshCw />
            {busy ? 'Syncing…' : 'Sync games'}
          </button>
        )}
      </aside>
    </div>
  )
}

function Study({ report, analyze }: { report: GameReport; analyze: Props['analyze'] }) {
  const { focus, game } = report
  const [alternative, compare] = useState(false)
  const board = useMemo(() => {
    const chess = new Chess(focus.before)
    chess.move(alternative ? focus.line[0] : focus.san)
    return chess
  }, [alternative, focus])
  const { squares } = useBoard(board, game.color === 'black', false, () => {})
  const best = focus.line[0]
  const open = (ply: number) => analyze({ pgn: game.pgn, color: game.color, reviewPly: ply })
  return (
    <div className="reviewStudy">
      <div className="reviewBoard">
        <div className="batchBoardLabel">After {alternative ? best : focus.label}</div>
        {squares}
        {best && best !== focus.san && (
          <div className="batchCompare">
            <button aria-pressed={!alternative} onClick={() => compare(false)}>
              Played {focus.san}
            </button>
            <button aria-pressed={alternative} onClick={() => compare(true)}>
              Try {best}
            </button>
          </div>
        )}
        <button className="link" onClick={() => open(focus.ply - 1)}>
          <ChartNoAxesCombined />
          Analyze from here
        </button>
      </div>
      <div className="gameLessons">
        {report.opening && (
          <p className="batchOpening">
            <BookOpen />
            {report.opening}
          </p>
        )}
        <h3>
          {game.result === 'Win'
            ? 'Why you won'
            : game.result === 'Loss'
              ? 'Why you lost'
              : 'Why you drew'}
        </h3>
        <p>{report.reason}</p>
        <p>
          <b>{report.critical ? 'Turning point' : 'Final position'}</b> · {report.insight}
        </p>
        <p className="scoreShift">
          White’s evaluation <b>{focus.score[0]}</b> <ArrowRight />
          <b>{focus.score[1]}</b>
        </p>
        {[report.ours, report.theirs].map(
          (h, i) =>
            h && (
              <div key={i}>
                <h3>
                  {i ? 'Opponent’s' : 'Your'} {h.strong ? 'best idea' : 'best attempt'}{' '}
                  <button className="link" onClick={() => open(h.ply)}>
                    {h.label}
                    <ArrowRight />
                  </button>
                </h3>
                <p>{h.text}</p>
              </div>
            ),
        )}
        <h3>What to practice</h3>
        {report.fix && (
          <p>
            Instead of{' '}
            <button className="link" onClick={() => open(report.fix!.ply - 1)}>
              {report.fix.label}
            </button>
            , consider <b>{report.fix.move}</b>. {report.fix.idea}
          </p>
        )}
        <p>{drills[report.theme][1]}</p>
      </div>
    </div>
  )
}

function Results({
  data,
  update,
  analyze,
}: {
  data: ReviewSession
  update: (r: ReviewSession) => void
  analyze: Props['analyze']
}) {
  const { items, index, lesson } = data
  const reports = items.map((item) => item.report)
  const report = reports[index]
  const [loading, wait] = useState(false)
  const [error, warn] = useState('')
  const mounted = useRef(true)
  useEffect(
    () => () => {
      mounted.current = false
    },
    [],
  )
  async function coaching() {
    if (loading) return
    wait(true)
    warn('')
    try {
      const response = await request<{ lesson: Lesson; remaining: number }>({
        action: 'coach',
        source: data.source,
        games: items.map(({ report: r, version }) => ({
          id: r.game.game_id,
          version,
          ending: r.ending,
          mistakes: r.mistakes,
          ply: r.focus.ply,
          fen: r.focus.before,
          move: r.focus.san,
          before: r.focus.score[0],
          after: r.focus.score[1],
          line: r.focus.line,
          reply: r.focus.reply,
          ours: r.ours?.label.split(' ')[1],
          theirs: r.theirs?.label.split(' ')[1],
        })),
      })
      if (mounted.current) update({ ...data, ...response })
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="reportPage">
      <section className={'panel reviewSummary' + (lesson ? ' withCoaching' : '')}>
        <div>
          <h2>
            {reports.length} {reports.length === 1 ? 'game' : 'games'} reviewed
          </h2>
          <RecordLine games={reports.map((r) => r.game)} />
          <small>Stockfish 18 · Quick review</small>
        </div>
        <div className="practiceGoals">
          <h2>Practice plan</h2>
          {practicePlan(reports).map(([key, group], i) => (
            <details key={key} open={i === 0}>
              <summary>
                <b>{drills[key][0]}</b>{' '}
                <span>
                  {group.length} of {reports.length} {reports.length === 1 ? 'game' : 'games'}
                </span>
              </summary>
              <p>{drills[key][1]}</p>
            </details>
          ))}
        </div>
        <div className="aiLesson">
          {lesson ? (
            <button
              className="link"
              onClick={() => document.getElementById('coachingLesson')?.scrollIntoView()}
            >
              View OpenAI coaching
              <ArrowRight />
            </button>
          ) : data.coaching ? (
            <div>
              <h2>OpenAI coaching</h2>
              <p>
                Optional. Share chess positions, moves, scores and results with OpenAI. Names and PGN
                comments stay out.
              </p>
              <button className="outline" onClick={coaching} disabled={loading}>
                {loading ? 'Writing feedback…' : 'Get coaching'}
              </button>
              <small>{data.limit} requests a day · Club API charges apply</small>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
            </div>
          ) : (
            <p>Optional OpenAI coaching is off. The club owner can enable it in Cloudflare.</p>
          )}
        </div>
      </section>
      {!!data.skipped.length && (
        <p className="error">
          Couldn’t read {data.skipped.join(', ')}. Check the PGN or refresh your games.
        </p>
      )}
      {lesson && (
        <section id="coachingLesson" className="panel aiResponse">
          <div>
            <h2>OpenAI coaching</h2>
            <p>{lesson.summary}</p>
            <p>
              <b>Build on this</b> · {lesson.strength}
            </p>
            <p>
              <b>Next session</b> · {lesson.practice}
            </p>
            <small>
              AI can make mistakes. Check suggested moves on the board. {data.remaining} requests left
              today.
            </small>
          </div>
        </section>
      )}
      <section className="panel gameFindings">
        <div className="panelTop">
          <span className="with-select">
            <select
              disabled={loading}
              aria-label="Reviewed game"
              value={index}
              onChange={(e) => update({ ...data, index: Number(e.target.value) })}
            >
              {reports.map(({ game: g }, i) => (
                <option key={i} value={i}>
                  {i + 1}. {g.opponent} · {g.result} · {label(g.mode)} · {dateTime(g.ended)}
                </option>
              ))}
            </select>
            <ChevronDown />
          </span>
          <div className="row">
            <button
              className="outline"
              aria-label="Previous game"
              disabled={!index || loading}
              onClick={() => update({ ...data, index: index - 1 })}
            >
              <ChevronLeft />
            </button>
            <button
              className="outline"
              aria-label="Next game"
              disabled={index === reports.length - 1 || loading}
              onClick={() => update({ ...data, index: index + 1 })}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
        <Study key={index} report={report} analyze={analyze} />
      </section>
    </div>
  )
}

export default function GameReview(props: Props) {
  const [data, set] = useState(props.session.current)
  function update(next: ReviewSession | null) {
    props.session.current = next
    set(next)
  }
  return (
    <div className="batchReview">
      <div className="pageHeading">
        <h1>Game review</h1>
        {data && (
          <button className="outline" onClick={() => update(null)}>
            Choose other games
          </button>
        )}
      </div>
      {data ? (
        <Results data={data} analyze={props.analyze} update={update} />
      ) : (
        <Picker
          {...props}
          onFinish={(r) => {
            update(r)
            window.scrollTo(0, 0)
          }}
        />
      )}
    </div>
  )
}
