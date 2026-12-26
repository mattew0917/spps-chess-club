import { Chess } from 'chess.js'
import type { Game } from '../lib/club'
import { finalReport, type Report } from '../lib/review'
import { readGame, reviewGame } from '../lib/game-review'
import { decode } from './engine'

// A single sequential engine per batch keeps mobile memory bounded. Cache
// shared opening positions within the run and stop immediately on navigation.
export function reviewEngine(signal: AbortSignal) {
  const worker = new Worker('/engine/stockfish-18-lite-single.js')
  const cache = new Map<string, Report>()
  let timer = 0,
    latest = '',
    current = '',
    stopped = false
  let done: ((report: Report) => void) | undefined
  let fail: (e: Error) => void
  function stop() {
    if (stopped) return
    stopped = true
    window.clearTimeout(timer)
    worker.terminate()
    fail(Error('Stockfish stopped. Please restart the review.'))
  }
  function deadline() {
    window.clearTimeout(timer)
    timer = window.setTimeout(stop, 30000)
  }
  const ready = new Promise<void>((resolve, reject) => {
    fail = reject
    deadline()
    worker.onerror = stop
    worker.onmessage = (e) => {
      const line = String(e.data)
      if (line === 'uciok') {
        worker.postMessage('setoption name Hash value 16')
        worker.postMessage('isready')
      } else if (line === 'readyok') {
        window.clearTimeout(timer)
        resolve()
      } else if (line.startsWith('info depth') && line.includes(' pv ') && !line.includes('bound')) {
        latest = line
      } else if (line.startsWith('bestmove') && done) {
        window.clearTimeout(timer)
        const result = decode(current, latest)
        if (!result) {
          stop()
          return
        }
        done(result)
        done = undefined
      }
    }
    worker.postMessage('uci')
  })
  signal.addEventListener('abort', stop, { once: true })
  async function evaluate(fen: string) {
    if (stopped) throw Error('Stockfish stopped.')
    const hit = cache.get(fen)
    if (hit) return hit
    const pos = new Chess(fen)
    if (pos.isGameOver()) return finalReport(pos)
    const report = await new Promise<Report>((resolve, reject) => {
      current = fen
      latest = ''
      done = resolve
      fail = reject
      deadline()
      worker.postMessage('position fen ' + fen)
      worker.postMessage('go depth 10 nodes 8500')
    })
    report.forced = pos.moves().length === 1
    if (cache.size < 3000) cache.set(fen, report)
    return report
  }
  return {
    ready,
    stop,
    get stopped() {
      return stopped
    },
    async analyze(game: Game, progress: (n: number, count: number) => void) {
      const parsed = readGame(game.pgn)
      const fens = [parsed.moves[0].before, ...parsed.moves.map((m) => m.after)]
      const reports: Report[] = []
      for (const [i, fen] of fens.entries()) {
        if (signal.aborted) throw Error('Cancelled')
        reports.push(
          i === fens.length - 1 && parsed.board.isGameOver()
            ? finalReport(parsed.board)
            : await evaluate(fen),
        )
        if (i % 3 === 0 || i === fens.length - 1) progress(i + 1, fens.length)
      }
      return reviewGame(game, parsed, reports)
    },
  }
}
