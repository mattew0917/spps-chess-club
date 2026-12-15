import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Users, GitBranch } from 'lucide-react'
import { encodeBoard, levels, percent, predictions, type Prediction } from '../lib/maia'
import { explain, ideaFor, type Report } from '../lib/review'

export function useSetting<T extends boolean | number>(
  key: string,
  fallback: T,
): [T extends boolean ? boolean : number, (next: T extends boolean ? boolean : number) => void] {
  type Value = T extends boolean ? boolean : number
  const name = 'spps.maia.' + key
  const [value, set] = useState<Value>(() => {
    try {
      const prior = JSON.parse(localStorage.getItem(name) ?? 'null')
      if (typeof fallback === 'number' ? levels.includes(prior) : typeof prior === 'boolean')
        return prior
    } catch {}
    return fallback
  })
  return [
    value,
    (next: Value) => {
      set(next)
      try {
        localStorage.setItem(name, JSON.stringify(next))
      } catch {}
    },
  ]
}
export function useMaia(enabled: boolean, fen: string | null, rating: number) {
  const [attempt, retry] = useState(0)
  const [error, fail] = useState(false)
  const [data, save] = useState<{ key: string; moves: Prediction[] } | null>(null)
  const worker = useRef<Worker | null>(null)
  const key = enabled && fen ? rating + ' ' + fen : ''
  useEffect(() => {
    if (!enabled) {
      save(null)
      return
    }
    fail(false)
    try {
      const session = new Worker('/maia-worker.js', { type: 'module' })
      worker.current = session
      session.onerror = () => {
        if (worker.current === session) fail(true)
      }
      return () => {
        worker.current = null
        session.terminate()
      }
    } catch {
      fail(true)
    }
  }, [enabled, attempt])
  useEffect(() => {
    const session = worker.current
    if (!enabled || !session || !fen) return
    let active = true
    const timer = setTimeout(() => {
      const board = encodeBoard(fen)
      session.postMessage({ id: key, board, rating }, [board.buffer])
    }, 80)
    const timeout = setTimeout(() => {
      if (active) fail(true)
    }, 90000)
    session.onmessage = (e) => {
      if (!active) return
      if (e.data.failed) {
        fail(true)
        return
      }
      if (e.data.id !== key) return
      clearTimeout(timeout)
      try {
        const moves = predictions(fen, e.data.logits)
        if (!moves.length) throw Error()
        save({ key, moves })
        fail(false)
      } catch {
        fail(true)
      }
    }
    return () => {
      active = false
      clearTimeout(timer)
      clearTimeout(timeout)
      session.onmessage = null
    }
  }, [enabled, fen, rating, attempt])
  return {
    moves: key && data?.key === key ? data.moves : null,
    failed: error,
    restart: () => {
      save(null)
      fail(false)
      retry((i) => i + 1)
    },
  }
}
export function Switch({
  label,
  on,
  toggle,
}: {
  label: string
  on: boolean
  toggle: (v: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={on}
      className="maiaToggle"
      onClick={() => toggle(!on)}
    >
      <span />
    </button>
  )
}
export function RatingSelect({ value, change }: { value: number; change: (v: number) => void }) {
  return (
    <span className="with-select maiaRating">
      <select aria-label="Maia rating" value={value} onChange={(e) => change(Number(e.target.value))}>
        {levels.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <ChevronDown />
    </span>
  )
}
export function LoadError({ retry }: { retry: () => void }) {
  return (
    <p className="error" role="alert">
      Maia couldn’t load. Check your connection and use a current browser.{' '}
      <button className="link" onClick={retry}>
        Retry
      </button>
    </p>
  )
}
export function MaiaComparison({
  active,
  toggle,
  data,
  rating,
  change,
  report,
  evaluated,
  ended,
  fen,
  play,
}: {
  active: boolean
  toggle: (v: boolean) => void
  data: ReturnType<typeof useMaia>
  rating: number
  change: (v: number) => void
  report?: Report | null
  evaluated?: Report
  ended: boolean
  fen: string
  play: (san: string) => void
}) {
  const guess = data.moves?.[0].san
  const best = report?.variation[0]
  const side = fen.split(' ')[1] === 'w' ? 'White' : 'Black'
  const summary = useMemo(() => {
    if (!guess || !best || !report) return ''
    if (guess === best) return 'Both favor ' + best + '. ' + ideaFor(fen, best)
    const reason = (move: string) => ideaFor(fen, move).split(/(?<=\.) /)[0]
    const human = 'Maia favors ' + guess + '. ' + reason(guess)
    const engine = 'Stockfish prefers ' + best + '. ' + reason(best)
    if (!evaluated) return human + ' ' + engine
    const result = explain(report, evaluated, guess)
    const risk = ['inaccuracy', 'mistake', 'blunder'].includes(result.grade)
    if (risk) return human + ' ' + result.text + ' ' + engine
    return human + ' ' + engine + ' Stockfish scores ' + guess + ' at ' + evaluated.score + '.'
  }, [guess, best, fen, evaluated, report])
  return (
    <section className="panel maiaCompare">
      <div className="row">
        <Users className="blue" />
        <h2>Compare with Maia</h2>
        <Switch label="Compare with Maia" on={active} toggle={toggle} />
      </div>
      {active && (
        <>
          <div className="row skillRow">
            <span>Maia rating</span>
            <RatingSelect value={rating} change={change} />
          </div>
          {ended ? (
            <p>Go back a move to compare predictions.</p>
          ) : data.failed ? (
            <LoadError retry={data.restart} />
          ) : !data.moves ? (
            <p role="status">Loading Maia’s predictions… The first download is about 33 MB.</p>
          ) : (
            <>
              <div className="predictionTitle">Predicted moves for {side}</div>
              <div className="policyRows">
                {data.moves.slice(0, 3).map((move) => (
                  <button
                    key={move.san}
                    className="policyRow"
                    aria-label={'Try ' + move.san + ' from Maia'}
                    onClick={() => play(move.san)}
                  >
                    <b>{move.san}</b>
                    <span className="policyBar">
                      <span style={{ width: move.p * 100 + '%' }} />
                    </span>
                    <span>{percent(move.p)}</span>
                    <GitBranch />
                  </button>
                ))}
              </div>
              {best && (
                <button className="stockChoice" onClick={() => play(best)}>
                  <span>Stockfish</span>
                  <b>{best}</b>
                  <GitBranch />
                </button>
              )}
              {summary && <p className="comparisonText">{summary}</p>}
              <p className="predictionNote">
                Maia estimates what players around {rating} might play. Select any move to try it.
              </p>
            </>
          )}
        </>
      )}
    </section>
  )
}
