'use client'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Chess, DEFAULT_POSITION, type Square } from 'chess.js'
import {
  ChevronsLeft,
  ChevronsRight,
  ChevronLeft,
  ChevronRight,
  FlipVertical2,
  Upload,
  Plus,
  GitBranch,
  ArrowLeft,
  Star,
  Square as Only,
  Cpu,
  FileUp,
  Copy,
  Check,
} from 'lucide-react'
import type { Game } from '../lib/club'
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
const pieces: Record<string, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}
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
      {grade === 'best' ? (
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
  game: (Pick<Game, 'pgn' | 'color'> & { study?: boolean; eventId?: number }) | null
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
    game?.eventId
      ? 0
      : game?.study
        ? initial?.moves.length || 0
        : Math.min(initial?.moves.length || 0, 14),
  )
  const [flip, rotate] = useState(game?.color === 'black')
  const [source, choose] = useState<Square | null>(null)
  const gesture = useRef<{
    pointer: number
    from: Square
    x: number
    y: number
    moving: boolean
    size: number
  } | null>(null)
  const suppressClick = useRef(false)
  const [dragged, lift] = useState<Square | null>(null)
  const preview = useRef<HTMLSpanElement>(null)
  const [promotion, promote] = useState<Square | null>(null)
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
  const { report, reports, failed, restart } = useStockfish(tree, id, ended)
  const before = reports.get(tree[tree[id].parent].fen),
    after = reports.get(tree[id].fen)
  const feedback = useMemo(
    () => (id && before && after ? explain(before, after, tree[id].san) : null),
    [id, tree, before, after],
  )
  const completed = tree
    .slice(1)
    .filter((node) => reports.has(node.fen) && reports.has(tree[node.parent].fen)).length
  function notation(target: number) {
    const node = tree[target]
    const a = reports.get(tree[node.parent].fen),
      b = reports.get(node.fen)
    const grade = target === id ? feedback?.grade : a && b ? assess(a, b, node.san) : undefined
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
  const squares = chess
    .board()
    .flat()
    .map((_, i) => ('abcdefgh'[i % 8] + (8 - Math.floor(i / 8))) as Square)
  if (flip) squares.reverse()
  const last = useMemo(() => chess.history({ verbose: true }).at(-1), [chess])
  const legal = source ? chess.moves({ square: source, verbose: true }) : []
  function finishDrag() {
    gesture.current = null
    lift(null)
    if (preview.current) preview.current.hidden = true
  }
  function beginDrag(event: PointerEvent<HTMLButtonElement>, from: Square) {
    if (!event.isPrimary || event.button !== 0 || gesture.current) return
    suppressClick.current = false
    if (promotion || chess.get(from)?.color !== chess.turn()) return
    const el = event.currentTarget
    el.setPointerCapture(event.pointerId)
    gesture.current = {
      pointer: event.pointerId,
      from,
      x: event.clientX,
      y: event.clientY,
      moving: false,
      size: el.getBoundingClientRect().width,
    }
  }
  function movePiece(event: PointerEvent<HTMLButtonElement>) {
    const drag = gesture.current,
      ghost = preview.current
    if (!drag || drag.pointer !== event.pointerId || !ghost) return
    if (!drag.moving) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return
      drag.moving = suppressClick.current = true
      const piece = chess.get(drag.from)!
      ghost.className =
        'board-piece floating-piece ' +
        pieces[piece.type] +
        ' ' +
        (piece.color === 'w' ? 'white' : 'black')
      ghost.style.width = ghost.style.height = drag.size + 'px'
      ghost.hidden = false
      lift(drag.from)
      choose(drag.from)
    }
    ghost.style.transform =
      'translate3d(' +
      (event.clientX - drag.size / 2) +
      'px,' +
      (event.clientY - drag.size / 2) +
      'px,0)'
  }
  function dropPiece(event: PointerEvent<HTMLButtonElement>) {
    const drag = gesture.current
    if (!drag || drag.pointer !== event.pointerId) return
    finishDrag()
    if (!drag.moving) return
    const bounds = event.currentTarget.parentElement!.getBoundingClientRect()
    const file = Math.floor(((event.clientX - bounds.left) * 8) / bounds.width)
    const rank = Math.floor(((event.clientY - bounds.top) * 8) / bounds.height)
    if (file < 0 || file >= 8 || rank < 0 || rank >= 8) {
      choose(null)
      return
    }
    play(drag.from, squares[rank * 8 + file])
  }
  function jump(target: number) {
    finishDrag()
    if (target !== id) playMove(tree[target].san)
    select(target)
    setN(tree[target].ply)
    choose(null)
    promote(null)
  }
  function go(value: number) {
    finishDrag()
    const next = Math.max(0, Math.min(value, current.moves.length))
    playReplay(current.moves, n, next)
    setN(next)
    choose(null)
    promote(null)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        dialog.current?.open ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLInputElement ||
        promotion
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
  }, [n, current, promotion])
  function play(from: Square, to: Square, piece?: string) {
    if (!piece && chess.moves({ square: from, verbose: true }).some((m) => m.to === to && m.promotion)) {
      choose(from)
      promote(to)
      return
    }
    try {
      const next = new Chess(chess.fen()).move({ from, to, promotion: piece })
      const moved = addMove(tree, id, next)
      updateTree(moved.tree)
      select(moved.id)
      setN(n + 1)
      playMove(next.san)
    } catch {}
    choose(null)
    promote(null)
  }
  function squareClick(s: Square) {
    if (chess.get(s)?.color === chess.turn()) choose(source === s ? null : s)
    else if (source) play(source, s)
  }
  function replace(next: Line) {
    finishDrag()
    setLine(next)
    updateTree(treeFor(next.start, next.moves, next.source))
    select(0)
    setN(0)
    choose(null)
    promote(null)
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
      <div className="cg-wrap" aria-hidden="true">
        <span ref={preview} hidden />
      </div>
      <div className="review-grid">
        <div className="board-section">
          <div className="boardName">
            <span className={'disc ' + (flip ? 'white' : 'black')} />
            {flip ? line.white : line.black}
          </div>
          <div className="cg-wrap chessboard" aria-label="Chessboard">
            {squares.map((s, i) => {
              const piece = chess.get(s),
                color = piece?.color === 'w' ? 'white' : 'black',
                valid = legal.some((m) => m.to === s)
              return (
                <button
                  aria-label={
                    s +
                    (piece ? ' ' + color + ' ' + pieces[piece.type] : '') +
                    (valid ? ' legal move' : '')
                  }
                  key={s}
                  className={
                    'sq ' +
                    ((i + Math.floor(i / 8)) % 2 ? 'dark' : '') +
                    (source === s ? ' selected' : '') +
                    (last && (s === last.to || s === last.from) ? ' last' : '') +
                    (valid ? ' valid' : '') +
                    (valid && piece ? ' capture' : '')
                  }
                  onClick={(e) => {
                    if (e.detail === 0 || !suppressClick.current) squareClick(s)
                    suppressClick.current = false
                  }}
                  draggable={false}
                  data-movable={piece?.color === chess.turn() || undefined}
                  onPointerDown={(e) => beginDrag(e, s)}
                  onPointerMove={movePiece}
                  onPointerUp={dropPiece}
                  onPointerCancel={finishDrag}
                  onLostPointerCapture={() => {
                    if (gesture.current) finishDrag()
                  }}
                >
                  {i % 8 === 0 && <small className="rowNum">{s[1]}</small>}
                  {i >= 56 && <small className="colNum">{s[0]}</small>}
                  {last?.to === s && feedback && dragged !== s && !source && (
                    <Mark grade={feedback.grade} />
                  )}
                  {piece && dragged !== s && (
                    <span className={'board-piece ' + pieces[piece.type] + ' ' + color} />
                  )}
                </button>
              )
            })}
            {promotion && source && (
              <div className="promote">
                {['q', 'r', 'b', 'n'].map((v) => (
                  <button key={v} onClick={() => play(source, promotion, v)}>
                    {pieces[v]}
                  </button>
                ))}
                <button onClick={() => promote(null)}>Cancel</button>
              </div>
            )}
          </div>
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
              {feedback && before && after ? (
                <>
                  <div className="row">
                    <Mark grade={feedback.grade} />
                    <h2>
                      {tree[id].san} · {grades[feedback.grade][0]}
                    </h2>
                    <span className="push">
                      {before.score} → {after.score}
                    </span>
                  </div>
                  <p>{feedback.text}</p>
                  {before.variation[0] && before.variation[0] !== tree[id].san && (
                    <button
                      className="link"
                      onClick={() => {
                        const suggestion = new Chess(before.fen).move(before.variation[0])
                        const next = addMove(tree, tree[id].parent, suggestion)
                        updateTree(next.tree)
                        select(next.id)
                        playMove(suggestion.san)
                        choose(null)
                        promote(null)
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
              Grades estimate how much the move changed your chances using a quick Stockfish search. The
              deeper live line can differ. Positive scores favor White.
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
