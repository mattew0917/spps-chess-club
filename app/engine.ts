import { useState, useEffect, useRef } from 'react'
import { Chess } from 'chess.js'
import { finalReport, type Report, type Tree } from '../lib/review'

export function decode(fen: string, msg: string): Report | null {
  const parts = msg.match(/depth (\d+).*score (cp|mate) (-?\d+).* pv (.+)$/)
  if (!parts) return null
  const pos = new Chess(fen)
  const raw = (pos.turn() === 'w' ? 1 : -1) * Number(parts[3])
  const mate = parts[2] === 'mate'
  const variation: string[] = []
  for (const uci of parts[4].trim().split(/\s+/).slice(0, 6)) {
    try {
      variation.push(pos.move(uci).san)
    } catch {
      break
    }
  }
  if (!variation.length) return null
  return {
    fen,
    depth: Number(parts[1]),
    variation,
    score: mate ? (raw > 0 ? 'M' : '−M') + Math.abs(raw) : (raw > 0 ? '+' : '') + (raw / 100).toFixed(2),
    value: mate ? Math.sign(raw) * 10000 : raw,
    mate: mate ? raw : undefined,
  }
}

// One worker per board. Prioritize the positions either side of the selected
// move, then grade the rest at a consistent depth without blocking navigation.
export function useStockfish(tree: Tree, id: number, ended: boolean, candidate?: string) {
  const [failed, fail] = useState(false),
    [retry, reset] = useState(0)
  const [reports, set] = useState<Map<string, Report>>(() => new Map())
  const [live, show] = useState<Report | null>(null)
  const schedule = useRef<((tree: Tree, id: number, ended: boolean, candidate?: string) => void) | null>(
    null,
  )
  useEffect(() => {
    let worker: Worker,
      ready = false,
      closed = false
    let active = '',
      depth = 0,
      interrupted = false
    let queue: { fen: string; depth: number }[] = []
    let selected = ''
    const cache = new Map<string, Report>(),
      deep = new Map<string, Report>()
    let latest: Report | null = null
    const save = (fen: string, report: Report) => {
      cache.set(fen, report)
      set(new Map(cache))
    }
    const start = () => {
      if (closed || !ready || active || document.hidden) return
      while (queue.length) {
        const job = queue.shift()!
        const cached = (job.depth > 11 ? deep : cache).get(job.fen)
        if (cached) continue
        const pos = new Chess(job.fen)
        if (pos.isGameOver()) {
          const report = finalReport(pos)
          save(job.fen, report)
          deep.set(job.fen, report)
          continue
        }
        active = job.fen
        depth = job.depth
        latest = null
        interrupted = false
        worker.postMessage('position fen ' + active)
        worker.postMessage('go depth ' + depth)
        break
      }
    }
    try {
      worker = new Worker('/engine/stockfish-18-lite-single.js')
      worker.onerror = () => {
        if (!closed) fail(true)
      }
      worker.onmessage = (e) => {
        if (closed) return
        const msg = String(e.data)
        if (msg === 'uciok') {
          worker.postMessage('setoption name Hash value 16')
          worker.postMessage('isready')
        }
        if (msg === 'readyok') {
          ready = true
          start()
          return
        }
        if (!active) return
        if (msg.startsWith('bestmove')) {
          if (!interrupted && latest) {
            if (depth === 11) save(active, { ...latest, forced: new Chess(active).moves().length === 1 })
            else deep.set(active, latest)
            if (active === selected) show(latest)
          }
          active = ''
          start()
        } else if (
          !interrupted &&
          msg.startsWith('info depth') &&
          !msg.includes('bound') &&
          msg.includes(' pv ')
        ) {
          const d = Number(msg.split(' ')[2])
          if (active !== selected && d < depth && !msg.includes('score mate')) return
          const report = decode(active, msg)
          if (report) {
            latest = report
            if (active === selected && d >= 6 && (depth === 11 || d >= 12)) show(report)
          }
        }
      }
      worker.postMessage('uci')
      schedule.current = (tree, id, ended, candidate) => {
        const node = tree[id]
        selected = node.fen
        if (cache.size > 1700) {
          cache.clear()
          deep.clear()
          set(new Map())
        }
        if (ended && !cache.has(selected)) {
          const report = finalReport(new Chess(selected))
          cache.set(selected, report)
          deep.set(selected, report)
          set(new Map(cache))
        }
        show(deep.get(selected) ?? cache.get(selected) ?? null)
        const fens = [...new Set([selected, tree[node.parent].fen, ...tree.map((m) => m.fen)])]
        queue = fens.map((fen) => ({ fen, depth: 11 }))
        if (!ended)
          queue.splice(2, 0, ...(candidate ? [{ fen: candidate, depth: 11 }] : []), {
            fen: selected,
            depth: 15,
          })
        if (active && active !== selected && active !== tree[node.parent].fen && !interrupted) {
          interrupted = true
          worker.postMessage('stop')
        }
        start()
      }
      document.addEventListener('visibilitychange', start)
    } catch {
      fail(true)
    }
    return () => {
      closed = true
      worker?.terminate()
      schedule.current = null
      document.removeEventListener('visibilitychange', start)
    }
  }, [retry])
  useEffect(() => {
    const timer = setTimeout(() => schedule.current?.(tree, id, ended, candidate), 65)
    return () => clearTimeout(timer)
  }, [tree, id, ended, retry, candidate])
  const fen = tree[id].fen
  return {
    reports,
    report: live?.fen === fen ? live : reports.get(fen),
    failed,
    restart: () => {
      fail(false)
      reset((i) => i + 1)
    },
  }
}
