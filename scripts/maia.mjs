// Serve the fixed model and WASM runtime from this site. No player data leaves the browser.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const dir = 'public/engine/maia3/'
mkdirSync(dir, { recursive: true })
for (const file of ['ort.wasm.bundle.min.mjs', 'ort-wasm-simd-threaded.wasm'])
  copyFileSync('node_modules/onnxruntime-web/dist/' + file, dir + file)

const file = 'maia3-5m.fp32.onnx'
const url =
  'https://huggingface.co/bqrio/maia3-onnx/resolve/923df9a2e9396b54a09b168bb858ebbd5e5b76bc/' + file
const digest = '02944645ab2454f628aa814887e5d4bdcd1b4f58b1aed6cfdbd1bbfbc55b7e4a'
function valid(buffer) {
  return createHash('sha256').update(buffer).digest('hex') === digest
}
if (!existsSync(dir + file) || !valid(readFileSync(dir + file))) {
  let bytes
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(60000) })
    if (!res.ok) throw Error('Failed to fetch Maia 3')
    bytes = Buffer.from(await res.arrayBuffer())
  } catch {
    bytes = execFileSync('curl', ['-fsSL', '--max-time', '75', '--retry', '2', url], {
      maxBuffer: 24 * 1024 * 1024,
    })
  }
  if (!valid(bytes)) throw Error('Maia model checksum mismatch')
  writeFileSync(dir + file, bytes)
}
