import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess, type Color } from 'chess.js'
import {
  ArrowRight,
  FlipVertical2,
  Lightbulb,
  Undo2,
  Flag,
  RotateCcw,
  ChartNoAxesCombined,
} from 'lucide-react'
import { useBoard } from './board'
import { SoundToggle, playMove } from './board-sounds'
import { RatingSelect, Switch, useMaia, useSetting, LoadError } from './maia'
import { sample } from '../lib/maia'
import { ideaFor } from '../lib/review'
import { bookFor } from '../lib/book'

type Game = { color: Color; rating: number; moves: string[]; resigned?: boolean }
function replay(moves: string[]) {
  const c = new Chess()
  for (const san of moves) c.move(san)
  return c
}
function result(c: Chess, resigned: boolean) {
  if (resigned) return 'Maia wins by resignation'
  if (c.isCheckmate()) return (c.turn() === 'w' ? 'Black' : 'White') + ' wins by checkmate'
  if (c.isStalemate()) return 'Draw by stalemate'
  if (c.isThreefoldRepetition()) return 'Draw by repetition'
  if (c.isInsufficientMaterial()) return 'Draw by insufficient material'
  if (c.isDraw()) return 'Draw by the fifty-move rule'
  return ''
}
function reviewGame(game: Game) {
  const c = replay(game.moves)
  const won = c.isCheckmate() || game.resigned
  const whiteWins = game.resigned ? game.color === 'b' : c.turn() === 'b'
  const bot = 'Maia ' + game.rating
  c.setHeader('White', game.color === 'w' ? 'You' : bot)
  c.setHeader('Black', game.color === 'b' ? 'You' : bot)
  c.setHeader('Result', won ? (whiteWins ? '1-0' : '0-1') : '1/2-1/2')
  return {
    pgn: c.pgn(),
    study: true,
    color: game.color === 'w' ? ('white' as const) : ('black' as const),
  }
}
export default function Practice({
  analyze,
}: {
  analyze: (game: ReturnType<typeof reviewGame>) => void
}) {
  const [rating, change] = useSetting('opponent', 1500)
  const [ideas, toggle] = useSetting('ideas', true)
  const [color, choose] = useState<Color>('w')
  const [flip, rotate] = useState(false)
  const [game, set] = useState<Game | null>(null)
  const [confirm, ask] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  const boardSection = useRef<HTMLDivElement>(null)
  const moves = game?.moves ?? []
  const chess = useMemo(() => replay(moves), [game])
  const outcome = result(chess, !!game?.resigned)
  const onMove = !!game && !outcome && game.color === chess.turn()
  const waiting = !!game && !outcome && !onMove
  const maia = useMaia(!!game && !outcome, waiting ? chess.fen() : null, rating)
  const board = useBoard(chess, flip, onMove && !confirm, (m) => {
    if (!onMove || !game) return
    playMove(m.san)
    set({ ...game, moves: [...moves, m.san] })
  })
  useEffect(() => {
    if (!waiting || !maia.moves || !game || confirm) return
    const reply = sample(maia.moves)
    if (!reply) return
    const timer = setTimeout(() => {
      playMove(reply)
      set({ ...game, moves: [...game.moves, reply] })
    }, 450)
    return () => clearTimeout(timer)
  }, [maia.moves, waiting, game, confirm])
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [moves.length])
  const idea = useMemo(() => {
    if (!ideas || !game) return
    const last = chess
      .history({ verbose: true })
      .reverse()
      .find((m) => m.color !== game.color)
    if (!last) return
    const index = moves.length - (chess.turn() === game.color ? 0 : 1)
    const entry = bookFor(moves.slice(0, index))
    return { san: last.san, name: entry?.name, body: entry?.idea || ideaFor(last.before, last.san) }
  }, [game, ideas, chess])
  function start() {
    board.clear()
    rotate(color === 'b')
    ask(false)
    set({ rating, color, moves: [] })
    if ((boardSection.current?.getBoundingClientRect().top ?? 0) < 0)
      boardSection.current?.scrollIntoView({ block: 'start' })
  }
  function undo() {
    if (!game) return
    ask(false)
    board.clear()
    set({ ...game, moves: moves.slice(0, waiting ? -1 : -2) })
    playMove('')
  }
  const player = (c: Color) => (c === color ? 'You' : 'Maia · ' + rating)
  const subtitle =
    outcome ||
    (!game
      ? 'Choose your settings'
      : maia.failed && waiting
        ? 'Maia is unavailable'
        : onMove
          ? 'Your move'
          : maia.moves
            ? 'Maia is thinking…'
            : 'Loading Maia…')
  return (
    <>
      <div className="pageHeading">
        <h1>Play Maia</h1>
        <span className="muted practiceLabel">Unrated practice</span>
      </div>
      {board.ghost}
      <div className="review-grid playGrid">
        <div className="board-section" ref={boardSection}>
          <div className="boardName">
            <span className={'disc ' + (flip ? 'white' : 'black')} />
            {player(flip ? 'w' : 'b')}
          </div>
          {board.squares}
          <div className="boardName">
            <span className={'disc ' + (flip ? 'black' : 'white')} />
            {player(flip ? 'b' : 'w')}
            <button
              className="link push"
              onClick={() => {
                board.clear()
                rotate(!flip)
              }}
            >
              <FlipVertical2 />
              Flip board
            </button>
            <SoundToggle />
          </div>
        </div>
        <div className="analysis-side">
          <section className="panel practicePanel">
            <h2 role="status">{subtitle}</h2>
            {!game ? (
              <>
                <p>Maia plays moves that people at your chosen rating are likely to make.</p>
                <div className="row skillRow">
                  <span>Maia rating</span>
                  <RatingSelect value={rating} change={change} />
                </div>
                <fieldset className="sideChoice">
                  <legend>Play as</legend>
                  <div>
                    {(['w', 'b'] as const).map((side) => (
                      <button
                        key={side}
                        aria-pressed={color === side}
                        onClick={() => {
                          choose(side)
                          rotate(side === 'b')
                        }}
                      >
                        <span className={'disc ' + (side === 'w' ? 'white' : 'black')} />
                        {side === 'w' ? 'White' : 'Black'}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </>
            ) : (
              <>
                <p>
                  {color === 'w' ? 'White' : 'Black'} against Maia {rating}
                  {!outcome && chess.inCheck() ? ' · Check' : ''}
                </p>
                {waiting && maia.failed && <LoadError retry={maia.restart} />}
              </>
            )}
            <div className="row ideasToggle">
              <Lightbulb />
              <span>Explain Maia’s moves</span>
              <Switch label="Explain Maia’s moves" on={ideas} toggle={toggle} />
            </div>
            {!game && (
              <>
                {ideas && (
                  <p className="hint">After each reply, see a possible plan based on the position.</p>
                )}
                <button className="primary wide" onClick={start}>
                  Start game <ArrowRight />
                </button>
                <p className="modelNote">
                  First game downloads about 33 MB. Practice has no effect on club Elo.
                </p>
              </>
            )}
            {ideas && idea && (
              <div className="practiceIdea">
                <h3>{idea.san} · Move idea</h3>
                {idea.name && <strong>{idea.name}</strong>}
                <p>{idea.body}</p>
              </div>
            )}
            {game &&
              (outcome ? (
                <div className="finishActions">
                  {moves.length > 0 && (
                    <button className="primary wide" onClick={() => analyze(reviewGame(game))}>
                      <ChartNoAxesCombined />
                      Analyze game
                    </button>
                  )}
                  <button
                    className="outline wide"
                    onClick={() => {
                      board.clear()
                      set(null)
                    }}
                  >
                    <RotateCcw />
                    New game
                  </button>
                </div>
              ) : confirm ? (
                <div className="resignBox">
                  <p>End this practice game?</p>
                  <div className="formActions">
                    <button className="outline" onClick={() => ask(false)}>
                      Keep playing
                    </button>
                    <button
                      className="primary"
                      onClick={() => {
                        board.clear()
                        ask(false)
                        set({ ...game, resigned: true })
                      }}
                    >
                      Resign game
                    </button>
                  </div>
                </div>
              ) : (
                <div className="practiceControls">
                  <button
                    className="link"
                    disabled={moves.length < (color === 'w' ? 1 : 2)}
                    onClick={undo}
                  >
                    <Undo2 />
                    Take back
                  </button>
                  <button
                    className="link"
                    onClick={() => {
                      board.clear()
                      ask(true)
                    }}
                  >
                    <Flag />
                    Resign
                  </button>
                </div>
              ))}
          </section>
          {game && (
            <section className="panel moveSheet practiceMoves">
              <div className="panelTop">
                <h2>Moves</h2>
                <span className="muted">{moves.length ? Math.ceil(moves.length / 2) : ''}</span>
              </div>
              <div className="moveList" ref={log}>
                {!moves.length ? (
                  <div className="empty">
                    {color === 'w' ? 'Move a white piece to begin.' : 'Maia plays White.'}
                  </div>
                ) : (
                  Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => (
                    <div key={i}>
                      <span>{i + 1}.</span>
                      {[i * 2, i * 2 + 1].map((j) => (
                        <b key={j} className={j === moves.length - 1 ? 'recentPly' : ''}>
                          {moves[j]}
                        </b>
                      ))}
                    </div>
                  ))
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  )
}
