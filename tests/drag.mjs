// Exercise the analysis component's pointer events with a simulated square and board.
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
class AudioContext {
  state = 'running'
  sampleRate = 44100
  createBuffer(_, length) {
    const samples = new Float32Array(length)
    return { getChannelData: () => samples }
  }
  createBufferSource() {
    return {
      connect() {},
      start() {
        sounds.push(this.buffer.getChannelData(0))
      },
    }
  }
}
new Function('module', 'require', 'AudioContext', out)(
  mod,
  (name) => (name === 'react' ? hooks : load(name)),
  AudioContext,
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
clickSquare('d7')
clickSquare('d5')
clickSquare('e4')
clickSquare('d5')
assert.equal(sounds.length, 3)
assert.equal(sounds[0], sounds[1])
assert.notDeepEqual(sounds[0], sounds[2])
for (const wave of sounds) {
  const peak = Math.max(...wave.map(Math.abs))
  assert.ok(peak > 0.1 && peak < 1)
}
render()('Previous move').onClick()
render()('Next move').onClick()
assert.equal(sounds.length, 5)
assert.equal(sounds[4], sounds[2])
console.log('PASS drag preview, cancelled and illegal moves, move and capture sounds, replay')
