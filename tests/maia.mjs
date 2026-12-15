// Exercise the same pinned model, encoding, and inference provider as the study board.
import assert from 'node:assert/strict'
import * as ort from 'onnxruntime-web/wasm'
import { Chess } from 'chess.js'
import { readFileSync } from 'node:fs'
import { encodeBoard, predictions } from '../lib/maia.ts'
ort.env.wasm.numThreads = 1
const model = await ort.InferenceSession.create(readFileSync('public/engine/maia3/maia3-5m.fp32.onnx'), {
  graphOptimizationLevel: 'basic',
  executionProviders: ['wasm'],
})
try {
  const chess = new Chess()
  chess.move('e4')
  const tokens = new ort.Tensor('float32', encodeBoard(chess.fen()), [1, 64, 12])
  for (const [rating, expected] of [
    [800, 'e5'],
    [2300, 'c5'],
  ]) {
    const elo = new ort.Tensor('float32', Float32Array.of(rating), [1])
    const output = await model.run({ tokens, elo_self: elo, elo_oppo: elo })
    const moves = predictions(chess.fen(), output.logits_move.data)
    assert.equal(moves[0].san, expected)
    assert.deepEqual(moves.map((m) => m.san).sort(), chess.moves().sort())
    console.log('PASS Maia 3 at', rating, 'after 1.e4 predicts', expected)
  }
} finally {
  await model.release()
}
