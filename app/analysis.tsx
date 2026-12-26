'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess, DEFAULT_POSITION, type Move } from 'chess.js'
import {
  ChevronsLeft,
  ChevronsRight,
  ChevronLeft,
  ChevronRight,
  FlipVertical2,
  Upload,
  Plus,
  GitBranch,
  BookOpen,
  ArrowLeft,
  Star,
  Square as Only,
  Cpu,
  FileUp,
  Copy,
  Check,
} from 'lucide-react'
import type { Game } from '../lib/club'
import { useBoard } from './board'
import { bookEntries } from '../lib/book'
import { ideaFor } from '../lib/review'
import { MaiaComparison, useMaia, useSetting } from './maia'
import { useStockfish } from './engine'
import {
  treeFor,
  addMove,
  pathFor,
  sheet,
  exportStudy,
  assess,
  explain,
  grades,
  type Grade,
} from '../lib/review'
import { playMove, playReplay, SoundToggle } from './board-sounds'
type Line = {
  source: string
  start: string
  moves: string[]
  white: string
  black: string
  result: string
}
function Mark({ grade }: { grade: Grade }) {
  const [label, symbol] = grades[grade]
  return (
    <span className={'mark ' + grade} title={label} aria-label={label}>
      {grade === 'book' ? (
        <BookOpen />
      ) : grade === 'best' ? (
        <Star fill="currentColor" />
      ) : grade === 'excellent' ? (
        <Check />
      ) : grade === 'forced' ? (
        <Only />
      ) : (
        symbol
      )}
    </span>
  )
}
function replay(l: Line, n: number) {
  const chess = new Chess(l.start)
  l.moves.slice(0, n).forEach((m) => chess.move(m))
  return chess
}
export function loadLine(pgn: string): Line {
  const c = new Chess()
  if (pgn.trim()) {
    c.loadPgn(pgn.trim())
    if (!c.history().length) throw new Error('The PGN has no moves.')
  }
  const h = c.getHeaders()
  return {
    source: pgn,
    start: h.FEN ? new Chess(h.FEN).fen() : DEFAULT_POSITION,
    moves: c.history(),
    result: h.Result || '*',
    white: h.White && h.White !== '?' ? h.White : 'White',
    black: h.Black && h.Black !== '?' ? h.Black : 'Black',
  }
}
export default function Analysis({
  game,
  onHistory,
}: {
  game: (Pick<Game, 'pgn' | 'color'> & { study?: boolean; eventId?: number; reviewPly?: number }) | null
  onHistory?: () => void
}) {
  const initial = useMemo(() => {
    try {
      return loadLine(game?.pgn || '')
    } catch {
      return null
    }
  }, [game])
  const [line, setLine] = useState(() => initial || loadLine(''))
  const [tree, updateTree] = useState(() => treeFor(line.start, line.moves, line.source))
  const [selected, select] = useState(0)
  const path = useMemo(() => pathFor(tree, selected), [tree, selected])
  const rows = useMemo(() => sheet(tree), [tree])
  const branch = path.some((id) => id && tree[tree[id].parent].children[0] !== id)
  const [n, setN] = useState(
    game?.reviewPly !== undefined
      ? Math.min(game.reviewPly, initial?.moves.length || 0)
      : game?.eventId
        ? 0
        : game?.study
          ? initial?.moves.length || 0
          : Math.min(initial?.moves.length || 0, 14),
  )
  const [flip, rotate] = useState(game?.color === 'black')
  const [error, warn] = useState(
    initial ? '' : 'This game could not be read. Try importing another PGN.',
  )
  const [pgn, type] = useState(''),
    [copied, copy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null),
    scroll = useRef<HTMLDivElement>(null)
  const current = useMemo(
    () => ({ ...line, moves: path.slice(1).map((id) => tree[id].san) }),
    [line, path, tree],
  )
  const id = path[n]
  const chess = useMemo(() => replay(current, n), [current, n])
  const ended = chess.isGameOver(),
    turn = chess.turn() === 'w' ? 'White' : 'Black'
  const [compare, setCompare] = useSetting('compare', false)
  const [rating, setRating] = useSetting('rating', 1500)
  const maia = useMaia(compare, !ended ? tree[id].fen : null, rating)
  const guess = maia.moves?.[0]?.san
  const candidate = useMemo(
    () => (guess ? new Chess(tree[id].fen).move(guess).after : undefined),
    [tree, id, guess],
  )
  const { report, reports, failed, restart } = useStockfish(tree, id, ended, candidate)
  const entries = useMemo(() => bookEntries(tree), [tree])
  const entry = entries[id]
  const before = reports.get(tree[tree[id].parent].fen),
    after = reports.get(tree[id].fen)
  const review = useMemo(
    () => (id && before && after ? explain(before, after, tree[id].san) : null),
    [id, tree, before, after],
  )
  const feedback = useMemo(() => {
    if (!entry) return review
    const idea = entry.idea || ideaFor(tree[tree[id].parent].fen, tree[id].san)
    const risk = review && ['blunder', 'mistake', 'inaccuracy'].includes(review.grade)
    return { grade: 'book' as const, text: idea, detail: risk ? review.text : '' }
  }, [entry, review, tree, id])
  function insert(next: Move, parent = id) {
    const moved = addMove(tree, parent, next)
    updateTree(moved.tree)
    select(moved.id)
    setN(moved.tree[moved.id].ply)
    playMove(next.san)
  }
  const board = useBoard(chess, flip, true, insert, feedback ? <Mark grade={feedback.grade} /> : null)
  const completed = tree
    .slice(1)
    .filter((node) => reports.has(node.fen) && reports.has(tree[node.parent].fen)).length
  function notation(target: number) {
    const node = tree[target]
    const a = reports.get(tree[node.parent].fen),
      b = reports.get(node.fen)
    const grade = entries[target]
      ? 'book'
      : target === id
        ? feedback?.grade
        : a && b
          ? assess(a, b, node.san)
          : undefined
    return (
      <button
        className={target === id ? 'current' : ''}
        aria-current={target === id ? 'step' : undefined}
        onClick={() => jump(target)}
      >
        {node.san}
        {grade && <Mark grade={grade} />}
      </button>
    )
  }
  function jump(target: number) {
    board.clear()
    if (target !== id) playMove(tree[target].san)
    select(target)
    setN(tree[target].ply)
  }
  function go(value: number) {
    board.clear()
    const next = Math.max(0, Math.min(value, current.moves.length))
    playReplay(current.moves, n, next)
    setN(next)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        dialog.current?.open ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        board.promotion
      )
        return
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        go(n + (e.key === 'ArrowRight' ? 1 : -1))
      }
    }
    window.addEventListener('keydown', key)
    const box = scroll.current,
      btn = box?.querySelector<HTMLElement>('.current')
    if (box && btn)
      box.scrollTop +=
        btn.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2 + 18
    return () => window.removeEventListener('keydown', key)
  }, [n, current, board.promotion])
  function replace(next: Line) {
    board.clear()
    setLine(next)
    updateTree(treeFor(next.start, next.moves, next.source))
    select(0)
    setN(0)
    warn('')
    rotate(false)
    dialog.current?.close()
  }
  const mate = chess.isCheckmate()
  const evalText = ended
    ? mate
      ? turn === 'White'
        ? 'Black wins'
        : 'White wins'
      : 'Draw'
    : report?.score || '…'
  return (
    <>
      {game?.eventId && (
        <a href={'#tournaments/' + game.eventId} className="link reviewBack">
          <ArrowLeft />
          Back to tournament
        </a>
      )}
      <div className="pageHeading">
        <h1>Analysis board</h1>
        <div className="actions">
          <button className="outline" onClick={() => replace(loadLine(''))}>
            <Plus />
            New board
          </button>
          <button
            className="primary"
            onClick={() => {
              warn('')
              type('')
              dialog.current?.showModal()
            }}
          >
            <Upload />
            Import PGN
          </button>
        </div>
      </div>
      {!dialog.current?.open && error && <p className="error">{error}</p>}
      {board.ghost}
      <div className="review-grid">
        <div className="board-section">
          <div className="boardName">
            <span className={'disc ' + (flip ? 'white' : 'black')} />
            {flip ? line.white : line.black}
          </div>
          {board.squares}
          <div className="boardName">
            <span className={'disc ' + (flip ? 'black' : 'white')} />
            {flip ? line.black : line.white}
            <button className="link push" onClick={() => rotate(!flip)}>
              <FlipVertical2 />
              Flip board
            </button>
            <SoundToggle />
          </div>
        </div>
        <div className="analysis-side">
          <div className="panel evaluation">
            <div className="row">
              <Cpu className="blue" />
              <h2>Stockfish 18</h2>
              <span className="push muted">
                {ended
                  ? 'Game over'
                  : report
                    ? 'Depth ' + report.depth
                    : failed
                      ? 'Unavailable'
                      : 'Analyzing…'}
              </span>
            </div>
            {failed && !ended ? (
              <p>
                Engine failed to start.{' '}
                <button className="link" onClick={restart}>
                  Retry
                </button>
              </p>
            ) : (
              <>
                <div className="evalText">
                  <strong>{evalText}</strong>
                  <span>
                    {ended
                      ? mate
                        ? 'Checkmate'
                        : 'Drawn position'
                      : turn + ' to move' + (chess.inCheck() ? ' · Check' : '')}
                  </span>
                </div>
                <div className="evalBar">
                  <div
                    style={{
                      width:
                        (ended
                          ? mate
                            ? turn === 'White'
                              ? 0
                              : 100
                            : 50
                          : 50 + 45 * Math.tanh((report?.value || 0) / 500)) + '%',
                    }}
                  />
                </div>
                {!ended && (
                  <p className="best">
                    {report ? (
                      <>
                        <b>Best line</b> {report.variation.join('  ')}
                      </>
                    ) : (
                      'Looking for the best move…'
                    )}
                  </p>
                )}
              </>
            )}
          </div>
          {n > 0 && (
            <div className="panel coach" aria-live="polite">
              {feedback ? (
                <>
                  <div className="row">
                    <Mark grade={feedback.grade} />
                    <h2>
                      {tree[id].san} · {grades[feedback.grade][0]}
                    </h2>
                    {before && after && (
                      <span className="push">
                        {before.score} → {after.score}
                      </span>
                    )}
                  </div>
                  {entry && (
                    <p className="bookName">
                      {entry.id ? <a href={'#openings/' + entry.id}>{entry.name}</a> : entry.name}
                    </p>
                  )}
                  <p>{feedback.text}</p>
                  {feedback.detail && <p className="followLine">{feedback.detail}</p>}
                  {before?.variation[0] && before.variation[0] !== tree[id].san && (
                    <button
                      className="link"
                      onClick={() => {
                        const suggestion = new Chess(before.fen).move(before.variation[0])
                        board.clear()
                        insert(suggestion, tree[id].parent)
                      }}
                    >
                      <GitBranch />
                      Try {before.variation[0]}
                    </button>
                  )}
                </>
              ) : (
                <p>
                  {failed ? 'Move review is unavailable.' : 'Comparing this move with the best line…'}
                </p>
              )}
            </div>
          )}
          <MaiaComparison
            active={compare}
            toggle={setCompare}
            data={maia}
            rating={rating}
            change={setRating}
            report={report}
            evaluated={candidate ? reports.get(candidate) : undefined}
            ended={ended}
            fen={tree[id].fen}
            play={(san) => {
              board.clear()
              insert(new Chess(tree[id].fen).move(san))
            }}
          />
          <div className="panel moveSheet">
            <div className="panelTop">
              <h2>Moves</h2>
              {branch && (
                <button
                  className="link"
                  onClick={() => jump(pathFor(tree, 0)[Math.min(n, pathFor(tree, 0).length - 1)])}
                >
                  <GitBranch />
                  Main line
                </button>
              )}
              <button
                disabled={tree.length === 1}
                className="link"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      exportStudy(tree, line.white, line.black, line.result),
                    )
                    copy(true)
                    setTimeout(() => copy(false), 1800)
                  } catch {
                    warn('Unable to copy in this browser.')
                  }
                }}
              >
                {copied ? <Check /> : <Copy />}
                {copied ? 'Copied' : 'Copy PGN'}
              </button>
            </div>
            <div className="moveList" ref={scroll}>
              {!rows.length ? (
                <div className="empty">
                  {onHistory ? (
                    <>
                      Move a piece, import a PGN, or{' '}
                      <button className="link" onClick={onHistory}>
                        choose a recent game
                      </button>
                      .
                    </>
                  ) : (
                    'Move a piece or import a PGN to start analyzing.'
                  )}
                </div>
              ) : (
                rows.map((row) => (
                  <div
                    className={row.level ? 'variationRow' : 'mainRow'}
                    key={row.white ?? row.black}
                    style={row.level ? { marginLeft: Math.min(4, row.level) * 12 } : undefined}
                  >
                    <span>
                      {row.number}
                      {row.white ? '.' : '…'}
                    </span>
                    {row.white ? notation(row.white) : <span />}
                    {row.black ? notation(row.black) : <span />}
                  </div>
                ))
              )}
            </div>
            <div className="moveBtns">
              {[ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight].map((Icon, i) => (
                <button
                  key={i}
                  aria-label={['First position', 'Previous move', 'Next move', 'Last position'][i]}
                  disabled={i < 2 ? n === 0 : n === current.moves.length}
                  onClick={() => go([0, n - 1, n + 1, current.moves.length][i])}
                >
                  <Icon />
                </button>
              ))}
            </div>
          </div>
          <details className="reviewKey">
            <summary>
              Move grades{' '}
              {tree.length > 1 && (
                <span>
                  {completed} / {tree.length - 1} reviewed
                </span>
              )}
            </summary>
            <div>
              {(Object.keys(grades) as Grade[]).map((g) => (
                <span key={g}>
                  <Mark grade={g} />
                  {grades[g][0]}
                </span>
              ))}
            </div>
            <p className="hint">
              Book marks moves in known opening lines. Other grades estimate how much the move changed
              your chances using a quick Stockfish search. The deeper live line can differ. Positive
              scores favor White.
            </p>
          </details>
          <p className="hint">
            Play another move to add a branch. Copy PGN includes your variations. Use analysis only for
            finished games.
          </p>
        </div>
      </div>
      <dialog ref={dialog} onClose={() => warn('')} aria-label="Import PGN">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            try {
              if (!pgn.trim()) throw Error()
              replace(loadLine(pgn))
            } catch {
              warn('Use a single standard chess game in PGN format with legal moves.')
            }
          }}
        >
          <h2>Import PGN</h2>
          <p>
            Paste the moves from one completed game or open a PGN file. The game stays on this device.
          </p>
          <label className="fileLabel">
            <FileUp />
            Choose PGN file
            <input
              type="file"
              accept=".pgn,.txt"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (f) {
                  if (f.size > 300000) warn('Use a file under 300 KB.')
                  else type(await f.text())
                }
              }}
            />
          </label>
          <label>
            Game notation
            <textarea
              rows={7}
              placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6"
              value={pgn}
              onChange={(e) => type(e.target.value)}
              maxLength={300000}
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="formActions">
            <button type="button" className="outline" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className="primary">Load game</button>
          </div>
        </form>
      </dialog>
    </>
  )
}
