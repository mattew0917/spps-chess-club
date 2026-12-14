// Exercise the analysis component's pointer events with a simulated square and board.
import ts from 'typescript'
import { readFileSync } from 'node:fs'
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
const out = ts.transpileModule(readFileSync('app/analysis.tsx', 'utf8'), {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText
const target = {}
new Function('exports', 'require', out)(target, (name) => (name === 'react' ? hooks : load(name)))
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
assert.equal(ghost.className, 'board-piece floating-piece pawn white')
assert.equal(ghost.style.background, undefined)
assert.equal(ghost.style.transform, 'translate3d(290px,290px,0)')
pawn.onPointerUp({ ...pointer, clientY: 320 })
assert.equal(ghost.hidden, true)
assert.ok(render()('e4 white pawn'))
pawn = render()('e7 black pawn')
pawn.onPointerDown({ ...pointer, clientY: 140 })
pawn.onPointerMove({ ...pointer, clientY: 250 })
pawn.onPointerCancel()
assert.equal(ghost.hidden, true)
assert.ok(render()('e7 black pawn'))
console.log('PASS transparent drag preview, pawn move and cancelled pointer gesture')
