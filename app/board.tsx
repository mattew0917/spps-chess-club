import { useState, useRef, useMemo, type PointerEvent, type ReactNode } from 'react'
import { Chess, type Move, type Square } from 'chess.js'

const pieces: Record<string, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}

export function useBoard(
  chess: Chess,
  flip: boolean,
  enabled: boolean,
  move: (m: Move) => void,
  mark?: ReactNode,
) {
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
    if (!enabled || !event.isPrimary || event.button !== 0 || gesture.current) return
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

  function play(from: Square, to: Square, piece?: string) {
    if (!enabled) return
    if (!piece && chess.moves({ square: from, verbose: true }).some((m) => m.to === to && m.promotion)) {
      choose(from)
      promote(to)
      return
    }
    try {
      const next = new Chess(chess.fen()).move({ from, to, promotion: piece })
      move(next)
    } catch {}
    choose(null)
    promote(null)
  }
  function squareClick(s: Square) {
    if (!enabled) return
    if (chess.get(s)?.color === chess.turn()) choose(source === s ? null : s)
    else if (source) play(source, s)
  }

  function clear() {
    finishDrag()
    choose(null)
    promote(null)
  }
  return {
    clear,
    promotion,
    ghost: (
      <div className="cg-wrap" aria-hidden="true">
        <span ref={preview} hidden />
      </div>
    ),
    squares: (
      <div className="cg-wrap chessboard" aria-label="Chessboard">
        {squares.map((s, i) => {
          const piece = chess.get(s),
            color = piece?.color === 'w' ? 'white' : 'black',
            valid = legal.some((m) => m.to === s)
          return (
            <button
              aria-label={
                s + (piece ? ' ' + color + ' ' + pieces[piece.type] : '') + (valid ? ' legal move' : '')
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
              disabled={!enabled}
              data-movable={(enabled && piece?.color === chess.turn()) || undefined}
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
              {last?.to === s && dragged !== s && !source && mark}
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
    ),
  }
}
