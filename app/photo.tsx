import { useEffect, useRef, useState, type RefObject } from 'react'
import { Upload } from 'lucide-react'
import type { Player } from '../lib/club'
import { Avatar } from './views'

const center = { x: 0, y: 0, zoom: 1 }
const clamp = (n: number, max: number) => Math.max(-max, Math.min(max, n))

export function PhotoPicker({
  player,
  canvas,
  busy,
  onChange,
  onLoading,
}: {
  player: Player
  canvas: RefObject<HTMLCanvasElement | null>
  busy: boolean
  onChange: (value: string) => void
  onLoading: (value: boolean) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [image, setImage] = useState<HTMLImageElement>()
  const [crop, setCrop] = useState(center)
  const [error, warn] = useState('')
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const custom = player.avatar === 'photo'
  const scale = image ? (256 * crop.zoom) / Math.min(image.width, image.height) : 1
  const width = (image?.width || 0) * scale
  const height = (image?.height || 0) * scale
  const x = clamp(crop.x, (width - 256) / 2)
  const y = clamp(crop.y, (height - 256) / 2)
  useEffect(() => {
    if (!image || !custom) return
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 256, 256)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, (256 - width) / 2 + x, (256 - height) / 2 + y, width, height)
  }, [image, custom, width, height, x, y, canvas])

  async function upload(file: File) {
    warn('')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      warn('Choose a JPG, PNG or WebP file up to 10 MB.')
      return
    }
    onLoading(true)
    const src = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = src
      await img.decode()
      if (!img.width || !img.height || img.width * img.height > 50000000) throw Error()
      setImage(img)
      setCrop(center)
      onChange('photo')
    } catch {
      warn('This image couldn’t be opened. Try a smaller JPG, PNG or WebP.')
    } finally {
      URL.revokeObjectURL(src)
      onLoading(false)
    }
  }
  function move(dx: number, dy: number) {
    setCrop({ x: x + dx, y: y + dy, zoom: crop.zoom })
  }
  return (
    <div className="photoPicker">
      <div className="photoTools">
        {custom && image ? (
          <canvas
            ref={canvas}
            width={256}
            height={256}
            role="img"
            tabIndex={0}
            aria-label="Photo preview. Drag or use the arrow keys to reposition."
            onKeyDown={(e) => {
              const shift: Record<string, number[]> = {
                ArrowLeft: [-8, 0],
                ArrowRight: [8, 0],
                ArrowUp: [0, -8],
                ArrowDown: [0, 8],
              }
              const step = shift[e.key]
              if (step) {
                e.preventDefault()
                move(step[0], step[1])
              }
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
            }}
            onPointerMove={(e) => {
              if (drag.current?.id !== e.pointerId) return
              const ratio = 256 / e.currentTarget.clientWidth
              move((e.clientX - drag.current.x) * ratio, (e.clientY - drag.current.y) * ratio)
              drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
            }}
            onLostPointerCapture={() => {
              drag.current = null
            }}
          />
        ) : (
          <Avatar player={player} size={72} />
        )}
        <div>
          <input
            hidden
            ref={input}
            type="file"
            aria-label="Profile photo"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void upload(file)
            }}
          />
          <div className="photoButtons">
            <button
              type="button"
              className="outline"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              <Upload />
              {custom ? 'Change photo' : 'Upload photo'}
            </button>
            {custom && (
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={() => {
                  onChange('initials')
                  setImage(undefined)
                  warn('')
                }}
              >
                Remove
              </button>
            )}
          </div>
          {image && custom ? (
            <label>
              Zoom
              <input
                type="range"
                min="1"
                max="3"
                step="0.01"
                value={crop.zoom}
                onChange={(e) => {
                  const zoom = Number(e.target.value)
                  setCrop({ x: (x * zoom) / crop.zoom, y: (y * zoom) / crop.zoom, zoom })
                }}
              />
              <span>Drag to reposition.</span>
            </label>
          ) : (
            <span>JPG, PNG or WebP up to 10 MB</span>
          )}
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
