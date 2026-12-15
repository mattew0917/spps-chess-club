import { useEffect, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'

const preference = 'spps.moveSounds'
let enabled = true
try {
  enabled = localStorage.getItem(preference) !== 'off'
} catch {
  // Use the in-memory setting when browser storage is unavailable.
}

const clips = { move: 'move-self.mp3', capture: 'capture.mp3', check: 'move-check.mp3' }
const samples = new Map<string, Promise<AudioBuffer | null>>()
let context: AudioContext | undefined
let sequence = 0

async function loadClip(audio: AudioContext, file: string) {
  try {
    const response = await fetch('/sounds/' + file)
    if (!response.ok) throw Error('Missing move sound')
    return await audio.decodeAudioData(await response.arrayBuffer())
  } catch {
    // Retry on the next interaction after a network or decoding failure.
    samples.delete(file)
    return null
  }
}

// Unlock audio during a gesture, including Start game when Maia moves first.
function prepareSounds() {
  if (!enabled || typeof AudioContext === 'undefined') return
  try {
    if (!context || context.state === 'closed') {
      context = new AudioContext({ latencyHint: 'interactive' })
      samples.clear()
    }
    if (context.state !== 'running') void context.resume().catch(() => {})
    for (const file of Object.values(clips)) {
      if (!samples.has(file)) samples.set(file, loadClip(context, file))
    }
    return context
  } catch {
    // The board remains usable when audio is unavailable.
  }
}

export async function playMove(san: string) {
  const audio = prepareSounds()
  if (!audio) return
  // Play only the check cue for a checking capture, promotion or castle.
  const file = /[+#]$/.test(san) ? clips.check : san.includes('x') ? clips.capture : clips.move
  const ticket = ++sequence
  const sample = await samples.get(file)
  // Avoid playing a stale move after a fast replay or while muted.
  if (!sample || !enabled || ticket !== sequence || audio.state === 'closed') return
  const source = audio.createBufferSource()
  source.buffer = sample
  source.connect(audio.destination)
  source.start()
}

export function playReplay(moves: string[], from: number, to: number) {
  if (from === to) return
  // One sound per action, even when skipping several moves. Undo uses a simple tap.
  playMove(to > from ? moves[to - 1] : '')
}

export function SoundToggle() {
  const [on, setOn] = useState(enabled)
  useEffect(() => {
    if (!on) return
    window.addEventListener('pointerup', prepareSounds, { once: true })
    window.addEventListener('keydown', prepareSounds, { once: true })
    return () => {
      window.removeEventListener('pointerup', prepareSounds)
      window.removeEventListener('keydown', prepareSounds)
    }
  }, [on])
  function toggle() {
    enabled = !on
    sequence++
    if (enabled) prepareSounds()
    setOn(enabled)
    try {
      localStorage.setItem(preference, enabled ? 'on' : 'off')
    } catch {
      // All boards can still share the preference until the page closes.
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
