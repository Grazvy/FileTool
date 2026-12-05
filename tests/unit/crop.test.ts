import { describe, expect, it } from 'vitest'
import { cropToPixels, wouldCut } from '../../src/shared/crop'

describe('crop math', () => {
  it('maps fractions to pixels', () => {
    expect(cropToPixels({ x: 0.25, y: 0.5, w: 0.5, h: 0.5 }, 100, 40)).toEqual({ left: 25, top: 20, width: 50, height: 20 })
  })

  it('always keeps at least 1 px inside the image', () => {
    expect(cropToPixels({ x: 0.5, y: 0.5, w: 0, h: 0 }, 10, 10)).toEqual({ left: 5, top: 5, width: 1, height: 1 })
    expect(cropToPixels({ x: 1, y: 1, w: 0, h: 0 }, 10, 10)).toEqual({ left: 9, top: 9, width: 1, height: 1 })
    expect(cropToPixels({ x: 0, y: 0, w: 0.0001, h: 0.0001 }, 3, 3)).toEqual({ left: 0, top: 0, width: 1, height: 1 })
  })

  it('clamps out-of-range and invalid boxes', () => {
    expect(cropToPixels({ x: -1, y: -1, w: 5, h: 5 }, 8, 6)).toEqual({ left: 0, top: 0, width: 8, height: 6 })
    expect(cropToPixels({ x: NaN, y: 0, w: 1, h: Infinity }, 8, 6)).toEqual({ left: 0, top: 0, width: 8, height: 1 }) // non-finite → 0 → 1 px minimum
  })

  it('reports whether a frame would cut anything off', () => {
    expect(wouldCut(null, 100, 100)).toBe(false)
    expect(wouldCut({ x: 0, y: 0, w: 1, h: 1 }, 100, 100)).toBe(false)
    expect(wouldCut({ x: 0.001, y: 0, w: 0.999, h: 1 }, 100, 100)).toBe(false) // rounds to the full image
    expect(wouldCut({ x: 0.02, y: 0, w: 0.98, h: 1 }, 100, 100)).toBe(true)
    expect(wouldCut({ x: 0, y: 0, w: 1, h: 0.9 }, 100, 100)).toBe(true)
  })
})
