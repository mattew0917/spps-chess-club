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
    let noise = 0
    for (let i = 0; i < rate * 0.11; i++) {
      const t = i / rate
      const phase = 2 * Math.PI * pitch * t
      noise = 0.55 * noise + 0.45 * (2 * Math.random() - 1)
      wave[offset + i] +=
        level *
        Math.min(1, t * 3500) *
        (0.23 * Math.sin(phase * 248) * Math.exp(-67 * t) +
          0.21 * Math.sin(phase * 584) * Math.exp(-99 * t) +
          0.17 * Math.sin(phase * 1075) * Math.exp(-157 * t) +
          0.13 * Math.sin(phase * 1912) * Math.exp(-220 * t) +
          0.43 * noise * Math.exp(-285 * t))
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
    tap(0, 1, 0.88)
    tap(0.012, 1.19, 0.21)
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
