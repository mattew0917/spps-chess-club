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
  RotateCcw,
  Cpu,
  FileUp,
  Copy,
  Check,
} from 'lucide-react'
import type { Game } from '../lib/club'
import { playMove, playReplay, SoundToggle } from './board-sounds'
const pieces: Record<string, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}
type Line = { start: string; moves: string[]; white: string; black: string }
type Report = { fen: string; depth: number; score: string; variation: string[]; value: number }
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
    start: c.history({ verbose: true })[0]?.before || DEFAULT_POSITION,
    moves: c.history(),
    white: h.White && h.White !== '?' ? h.White : 'White',
    black: h.Black && h.Black !== '?' ? h.Black : 'Black',
  }
}
function useStockfish(fen: string, ended: boolean) {
  const [report, update] = useState<Report | null>(null)
  const [failed, fail] = useState(false),
    [retry, reset] = useState(0)
  const ask = useRef<((position: string) => void) | null>(null)
  useEffect(() => {
    let active = '',
      queued = '',
      ready = false,
      closed = false,
      worker: Worker
    const start = () => {
      if (!ready || active || !queued || closed) return
      active = queued
      queued = ''
      worker.postMessage('position fen ' + active)
      worker.postMessage('go depth 15')
    }
    try {
      worker = new Worker('/engine/stockfish-18-lite-single.js')
      worker.onerror = () => {
        if (!closed) fail(true)
      }
      worker.onmessage = (e) => {
        const msg = String(e.data)
        if (msg === 'uciok') {
          worker.postMessage('setoption name Hash value 16')
          worker.postMessage('isready')
        }
        if (msg === 'readyok') {
          ready = true
          start()
        }
        if (msg.startsWith('bestmove')) {
          active = ''
          start()
          return
        }
        if (!active || queued || !msg.startsWith('info depth')) return
        const result = msg.match(/depth (\d+).*score (cp|mate) (-?\d+).* pv (.*)$/)
        if (!result) return
        const pos = new Chess(active)
        const value = (pos.turn() === 'w' ? 1 : -1) * Number(result[3])
        const mate = result[2] === 'mate'
        const variation: string[] = []
        for (const move of result[4].trim().split(/\s+/).slice(0, 6)) {
          try {
            variation.push(pos.move(move).san)
          } catch {
            break
          }
        }
        if (variation.length)
          update({
            fen: active,
            depth: Number(result[1]),
            score: mate
              ? (value > 0 ? 'M' : '−M') + Math.abs(value)
              : (value > 0 ? '+' : '') + (value / 100).toFixed(2),
            variation,
            value: mate ? Math.sign(value) * 1500 : value,
          })
      }
      worker.postMessage('uci')
      ask.current = (position) => {
        queued = position
        if (active) worker.postMessage('stop')
        else start()
      }
    } catch {
      fail(true)
    }
    return () => {
      closed = true
      worker?.terminate()
      ask.current = null
    }
  }, [retry])
  useEffect(() => {
    const timer = setTimeout(() => ask.current?.(ended ? '' : fen), 80)
    return () => clearTimeout(timer)
  }, [fen, ended, retry])
  return {
    report: report?.fen === fen ? report : null,
    failed,
    restart: () => {
      fail(false)
      reset((i) => i + 1)
    },
  }
}
export default function Analysis({
  game,
  onHistory,
}: {
  game: (Pick<Game, 'pgn' | 'color'> & { study?: boolean }) | null
  onHistory?: () => void
}) {
  const initial = useMemo(() => {
    try {
      return loadLine(game?.pgn || '')
    } catch {
      return null
    }
  }, [game])
  const [line, setLine] = useState(initial || loadLine(''))
  const [branch, change] = useState<Line | null>(null)
  const [n, setN] = useState(
    game?.study ? initial?.moves.length || 0 : Math.min(initial?.moves.length || 0, 14),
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
  const current = branch || line
  const chess = useMemo(() => replay(current, n), [current, n])
  const ended = chess.isGameOver(),
    turn = chess.turn() === 'w' ? 'White' : 'Black'
  const { report, failed, restart } = useStockfish(chess.fen(), ended)
  const squares = chess
    .board()
    .flat()
    .map((_, i) => ('abcdefgh'[i % 8] + (8 - Math.floor(i / 8))) as Square)
  if (flip) squares.reverse()
  const last = chess.history({ verbose: true }).at(-1)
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
  function go(value: number, target = current) {
    finishDrag()
    const next = Math.max(0, Math.min(value, target.moves.length))
    if (target === current) playReplay(current.moves, n, next)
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
    if (box && btn) box.scrollTop = btn.offsetTop - box.clientHeight / 2 + 18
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
      if (next.san !== current.moves[n])
        change({ ...current, moves: [...current.moves.slice(0, n), next.san] })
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
    change(null)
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
          <div className="panel moveSheet">
            <div className="panelTop">
              <h2>{branch ? 'Variation' : 'Moves'}</h2>
              {branch ? (
                <button
                  className="link"
                  onClick={() => {
                    change(null)
                    go(n, line)
                  }}
                >
                  <RotateCcw />
                  Original game
                </button>
              ) : (
                <button
                  disabled={!current.moves.length}
                  className="link"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(replay(current, current.moves.length).pgn())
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
              )}
            </div>
            <div className="moveList" ref={scroll}>
              {!current.moves.length ? (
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
                Array.from(
                  {
                    length: Math.ceil(
                      (current.moves.length + (current.start.split(' ')[1] === 'b' ? 1 : 0)) / 2,
                    ),
                  },
                  (_, i) => {
                    const start = i * 2 - (current.start.split(' ')[1] === 'b' ? 1 : 0)
                    return (
                      <div key={i}>
                        <span>{Number(current.start.split(' ')[5]) + i}.</span>
                        {[start, start + 1].map((j) =>
                          current.moves[j] ? (
                            <button
                              className={j + 1 === n ? 'current' : ''}
                              key={j}
                              onClick={() => go(j + 1)}
                            >
                              {current.moves[j]}
                            </button>
                          ) : (
                            <span key={j} />
                          ),
                        )}
                      </div>
                    )
                  },
                )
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
          <p className="hint">
            Select a piece and a square to explore a variation. Positive scores favor White. Use analysis
            only for finished games.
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
