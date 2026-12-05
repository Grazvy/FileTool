import type { CropBox, PixelRect } from './types'

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/** Clamp a fractional box into the unit square, keeping it non-negative. */
export function normalizeBox(box: CropBox): CropBox {
  const x = clamp(Number.isFinite(box.x) ? box.x : 0, 0, 1)
  const y = clamp(Number.isFinite(box.y) ? box.y : 0, 0, 1)
  const w = clamp(Number.isFinite(box.w) ? box.w : 0, 0, 1 - x)
  const h = clamp(Number.isFinite(box.h) ? box.h : 0, 0, 1 - y)
  return { x, y, w, h }
}

/**
 * Convert a fractional crop box to a pixel rectangle inside a width×height image.
 * The result always lies inside the image and is at least 1×1 px.
 */
export function cropToPixels(box: CropBox, width: number, height: number): PixelRect {
  const W = Math.max(1, Math.floor(width))
  const H = Math.max(1, Math.floor(height))
  const b = normalizeBox(box)
  const left = clamp(Math.round(b.x * W), 0, W - 1)
  const top = clamp(Math.round(b.y * H), 0, H - 1)
  const right = clamp(Math.round((b.x + b.w) * W), left + 1, W)
  const bottom = clamp(Math.round((b.y + b.h) * H), top + 1, H)
  return { left, top, width: right - left, height: bottom - top }
}

/** True when cropping with this box would actually remove pixels. */
export function wouldCut(box: CropBox | null, width: number, height: number): boolean {
  if (!box) return false
  const r = cropToPixels(box, width, height)
  return r.left > 0 || r.top > 0 || r.width < Math.floor(width) || r.height < Math.floor(height)
}
