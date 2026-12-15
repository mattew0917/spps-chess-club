import * as ort from '/engine/maia3/ort.wasm.bundle.min.mjs'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = {
  wasm: new URL('/engine/maia3/ort-wasm-simd-threaded.wasm', self.location.href).href,
}
let model,
  queued,
  running = false
self.onmessage = async (e) => {
  // A single pending frame is enough when the user scrubs through a game.
  queued = e.data
  if (running) return
  running = true
  try {
    if (!model)
      model = await ort.InferenceSession.create('/engine/maia3/maia3-5m.fp32.onnx', {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'basic',
      })
    while (queued) {
      const { id, board, rating } = queued
      queued = null
      const elo = new ort.Tensor('float32', new Float32Array([rating]), [1])
      const output = await model.run({
        tokens: new ort.Tensor('float32', board, [1, 64, 12]),
        elo_self: elo,
        elo_oppo: elo,
      })
      const logits = output.logits_move.data
      self.postMessage({ id, logits })
    }
  } catch {
    model = null
    self.postMessage({ failed: true })
  } finally {
    running = false
  }
}
