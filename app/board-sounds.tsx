import { useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'

const preference = 'spps.moveSounds'
let enabled = true
try {
  enabled = localStorage.getItem(preference) !== 'off'
} catch {
  // Use the in-memory setting when browser storage is unavailable.
}

type Effect = 'move' | 'capture' | 'castle' | 'check'
let context: AudioContext | undefined
const samples = new Map<Effect, AudioBuffer>()

// A brief contact sound followed by the board and piece resonating at different pitches.
function renderSound(audio: AudioContext, effect: Effect) {
  const rate = audio.sampleRate
  const buffer = audio.createBuffer(1, Math.ceil(rate * 0.19), rate)
  const wave = buffer.getChannelData(0)
  function tap(delay: number, pitch: number, level: number) {
    const offset = Math.round(delay * rate)
    // A dry, low wooden knock with a very short bright contact transient.
    let low = 0,
      middle = 0,
      seed = 78423
    for (let i = 0; i < rate * 0.11; i++) {
      const t = i / rate
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const noise = seed / 2147483648 - 1
      low += (noise - low) * (1 - Math.exp(-4200 / rate))
      middle += (noise - middle) * (1 - Math.exp(-15800 / rate))
      const phase = 2 * Math.PI * pitch * (t + 0.00017 * (1 - Math.exp(-260 * t)))
      const wood =
        0.37 * Math.sin(phase * 196) * Math.exp(-53 * t) +
        0.26 * Math.sin(phase * 401 + 0.3) * Math.exp(-79 * t) +
        0.18 * Math.sin(phase * 788) * Math.exp(-115 * t) +
        0.09 * Math.sin(phase * 1470) * Math.exp(-185 * t)
      const contact = 1.04 * (middle - low) * Math.exp(-267 * t) + 0.55 * low * Math.exp(-85 * t)
      wave[offset + i] += 0.78 * Math.tanh(level * Math.min(1, t * 7200) * (wood + contact))
    }
  }
  if (effect === 'capture') {
    tap(0, 1.54, 0.7)
    tap(0.029, 0.84, 1.05)
  } else if (effect === 'castle') {
    tap(0, 0.92, 0.8)
    tap(0.071, 1.12, 0.85)
  } else if (effect === 'check') {
    tap(0, 1.28, 1)
    tap(0.044, 1.83, 0.54)
  } else {
    tap(0, 1, 1.08)
  }
  return buffer
}

// Start audio only in response to a user move, never when a board renders.
export function playMove(san: string) {
  if (!enabled || typeof AudioContext === 'undefined') return
  const effect: Effect = /[+#]$/.test(san)
    ? 'check'
    : san.includes('x')
      ? 'capture'
      : san.startsWith('O-O')
        ? 'castle'
        : 'move'
  try {
    if (!context || context.state === 'closed')
      context = new AudioContext({ latencyHint: 'interactive' })
    if (context.state !== 'running') void context.resume().catch(() => {})
    const sample = samples.get(effect) ?? renderSound(context, effect)
    samples.set(effect, sample)
    const source = context.createBufferSource()
    source.buffer = sample
    source.connect(context.destination)
    source.start()
  } catch {
    // Board controls still work when audio is blocked.
  }
}

export function playReplay(moves: string[], from: number, to: number) {
  if (from === to) return
  // One sound per action, even when skipping several moves. Undo uses a simple tap.
  playMove(to > from ? moves[to - 1] : '')
}

export function SoundToggle() {
  const [on, setOn] = useState(enabled)
  function toggle() {
    enabled = !on
    setOn(enabled)
    try {
      localStorage.setItem(preference, enabled ? 'on' : 'off')
    } catch {
      // Both boards can still share the preference until the page closes.
    }
  }
  return (
    <button
      type="button"
      className="soundToggle"
      aria-label="Move sounds"
      aria-pressed={on}
      title={on ? 'Mute move sounds' : 'Enable move sounds'}
      onClick={toggle}
    >
      {on ? <Volume2 /> : <VolumeX />}
    </button>
  )
}
