import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { CropBox } from '@shared/types'

type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
/** Movement below this many CSS px counts as a click (which clears the frame). */
const CLICK_SLOP = 3

interface Point {
  x: number
  y: number
}

interface Drag {
  mode: 'draw' | 'move' | 'resize'
  handle?: Handle
  start: Point
  startPx: Point
  origin: CropBox | null
  moved: boolean
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

function nextBox(d: Drag, p: Point): CropBox {
  if (d.mode === 'move' && d.origin) {
    const o = d.origin
    return {
      x: clamp(o.x + p.x - d.start.x, 0, 1 - o.w),
      y: clamp(o.y + p.y - d.start.y, 0, 1 - o.h),
      w: o.w,
      h: o.h
    }
  }
  if (d.mode === 'resize' && d.origin && d.handle) {
    const o = d.origin
    let l = o.x
    let t = o.y
    let r = o.x + o.w
    let b = o.y + o.h
    if (d.handle.includes('w')) l = p.x
    if (d.handle.includes('e')) r = p.x
    if (d.handle.includes('n')) t = p.y
    if (d.handle.includes('s')) b = p.y
    return { x: Math.min(l, r), y: Math.min(t, b), w: Math.abs(r - l), h: Math.abs(b - t) }
  }
  return {
    x: Math.min(d.start.x, p.x),
    y: Math.min(d.start.y, p.y),
    w: Math.abs(p.x - d.start.x),
    h: Math.abs(p.y - d.start.y)
  }
}

interface Props {
  src: string
  alt: string
  crop: CropBox | null
  onCommit: (box: CropBox | null) => void
  disabled?: boolean
  maxHeight: string
}

/**
 * Drag to draw a frame, drag inside it to move, use the 8 handles to resize, click to clear.
 * Mid-drag state is local; only the finished gesture is committed (one undo step).
 */
export function CropFrame({ src, alt, crop, onCommit, disabled, maxHeight }: Props): React.JSX.Element {
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [draft, setDraft] = useState<CropBox | null>(null)

  const point = (e: ReactPointerEvent): Point => {
    const r = stage.current!.getBoundingClientRect()
    return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) }
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (disabled || e.button !== 0) return
    e.preventDefault()
    const p = point(e)
    const handle = (e.target as HTMLElement).dataset.handle as Handle | undefined
    const inside = !!crop && p.x >= crop.x && p.x <= crop.x + crop.w && p.y >= crop.y && p.y <= crop.y + crop.h
    drag.current = {
      mode: handle && crop ? 'resize' : inside ? 'move' : 'draw',
      handle,
      start: p,
      startPx: { x: e.clientX, y: e.clientY },
      origin: crop,
      moved: false
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.hypot(e.clientX - d.startPx.x, e.clientY - d.startPx.y) < CLICK_SLOP) return
    d.moved = true
    setDraft(nextBox(d, point(e)))
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    setDraft(null)
    if (!d.moved) {
      if (crop) onCommit(null) // click clears the frame
      return
    }
    const box = nextBox(d, point(e))
    onCommit(box.w > 0 && box.h > 0 ? box : null)
  }

  const onPointerCancel = (): void => {
    drag.current = null
    setDraft(null)
  }

  const box = draft ?? crop
  return (
    <div
      ref={stage}
      className={`crop-stage${disabled ? ' is-disabled' : ''}${box ? ' has-box' : ''}`}
      data-testid="crop-stage"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      <img src={src} alt={alt} draggable={false} style={{ maxHeight }} />
      {box && (
        <div
          className="crop-frame"
          data-testid="crop-frame"
          style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
        >
          {HANDLES.map((h) => (
            <span key={h} className={`handle h-${h}`} data-handle={h} />
          ))}
        </div>
      )}
    </div>
  )
}
