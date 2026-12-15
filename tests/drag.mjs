// Exercise the analysis component's pointer events with a simulated square and board.
import { readFileSync } from 'node:fs'
import { setImmediate as settle } from 'node:timers/promises'
import { buildSync } from 'esbuild'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const load = createRequire(import.meta.url)
const values = []
let idx = 0
const hooks = {
  useState(init) {
    const at = idx++
    if (!(at in values)) values[at] = typeof init === 'function' ? init() : init
    return [
      values[at],
      (value) => (values[at] = typeof value === 'function' ? value(values[at]) : value),
    ]
  },
  useRef(initial) {
    const at = idx++
    return (values[at] ??= { current: initial })
  },
  useMemo(fn) {
    return fn()
  },
  useEffect() {},
}
const out = buildSync({
  entryPoints: ['app/analysis.tsx'],
  platform: 'node',
  bundle: true,
  packages: 'external',
  format: 'cjs',
  jsx: 'automatic',
  write: false,
}).outputFiles[0].text
const mod = { exports: {} }
const sounds = []
const requests = []
const sampleFiles = ['move-self.mp3', 'capture.mp3', 'move-check.mp3']
const audioFiles = new Map(sampleFiles.map((f) => [f, readFileSync('public/sounds/' + f)]))
const fetchClip = async (url) => {
  requests.push(url)
  return new Response(audioFiles.get(url.slice('/sounds/'.length)) || null)
}
class AudioContext {
  state = 'running'
  async decodeAudioData(data) {
    const file = sampleFiles.find((name) => audioFiles.get(name).equals(Buffer.from(data)))
    if (!file) throw Error('Unrecognized move sound')
    return file
  }
  createBufferSource() {
    return {
      connect() {},
      start() {
        sounds.push(this.buffer)
      },
    }
  }
}
new Function('module', 'require', 'AudioContext', 'fetch', out)(
  mod,
  (name) => (name === 'react' ? hooks : load(name)),
  AudioContext,
  fetchClip,
)
const target = mod.exports
let ghost = { style: {}, hidden: true }
function render() {
  idx = 0
  const elements = []
  function walk(element) {
    if (Array.isArray(element)) return element.forEach(walk)
    if (!element?.props) return
    elements.push(element.props)
    walk(element.props.children)
  }
  walk(target.default({ game: null, onHistory() {} }))
  elements.find((p) => p.ref && p.hidden).ref.current = ghost
  return (name) => elements.find((p) => p['aria-label']?.startsWith(name))
}
const square = {
  setPointerCapture() {},
  getBoundingClientRect: () => ({ width: 60 }),
  parentElement: { getBoundingClientRect: () => ({ top: 50, left: 50, width: 480, height: 480 }) },
}
const pointer = {
  pointerId: 1,
  currentTarget: square,
  isPrimary: true,
  button: 0,
  clientX: 320,
  clientY: 440,
}
let pawn = render()('e2 white pawn')
assert.equal(pawn.draggable, false)
pawn.onPointerDown(pointer)
pawn.onPointerMove({ ...pointer, clientY: 320 })
assert.equal(ghost.hidden, false)
assert.equal(sounds.length, 0)
assert.equal(ghost.className, 'board-piece floating-piece pawn white')
assert.equal(ghost.style.background, undefined)
assert.equal(ghost.style.transform, 'translate3d(290px,290px,0)')
pawn.onPointerUp({ ...pointer, clientY: 320 })
assert.equal(ghost.hidden, true)
assert.ok(render()('e4 white pawn'))
await settle()
assert.equal(sounds[0], 'move-self.mp3')
assert.equal(sounds.length, 1)
pawn = render()('e7 black pawn')
pawn.onPointerDown({ ...pointer, clientY: 140 })
pawn.onPointerMove({ ...pointer, clientY: 250 })
pawn.onPointerCancel()
assert.equal(ghost.hidden, true)
assert.ok(render()('e7 black pawn'))
assert.equal(sounds.length, 1)
function clickSquare(name) {
  render()(name).onClick({ detail: 0 })
}
clickSquare('e7')
clickSquare('e3') // Invalid pawn move
assert.equal(sounds.length, 1)
async function move(from, to) {
  clickSquare(from)
  clickSquare(to)
  await settle()
}
await move('d7', 'd5')
await move('e4', 'd5')
assert.deepEqual(sounds, ['move-self.mp3', 'move-self.mp3', 'capture.mp3'])
render()('Previous move').onClick()
await settle()
render()('Next move').onClick()
await settle()
assert.deepEqual(sounds.slice(3), ['move-self.mp3', 'capture.mp3'])
await move('d8', 'd5')
await move('b1', 'c3')
await move('d5', 'e5') // Qe5+
await move('f1', 'e2')
await move('e5', 'e2') // Qxe2+ plays check only
assert.deepEqual(sounds.slice(5), [
  'capture.mp3',
  'move-self.mp3',
  'move-check.mp3',
  'move-self.mp3',
  'move-check.mp3',
])
assert.deepEqual(requests.sort(), sampleFiles.map((name) => '/sounds/' + name).sort())
console.log(
  'PASS drag preview, cancelled and illegal moves, MP3 selection, replay, check priority and audio caching',
)
