import { describe, expect, it } from 'vitest'
import type { LoadedFile } from '../../src/shared/types'
import { canRedo, canUndo, historyReducer, initHistory, type History } from '../../src/renderer/src/state/history'
import {
  EMPTY,
  addFiles,
  applyLabel,
  canCrop,
  canRemovePage,
  isPdfDirty,
  movePage,
  pageRefs,
  removePage,
  sessionFrom,
  withAppliedPdf,
  withCropBox,
  withCropped,
  type Snapshot
} from '../../src/renderer/src/state/session'

const pdf = (name: string, pages: number): LoadedFile => ({ name, format: 'pdf', bytes: new Uint8Array([1]), pageCount: pages })
const png = (name: string, w = 100, h = 50): LoadedFile => ({ name, format: 'png', bytes: new Uint8Array([2]), width: w, height: h })

describe('PDF session rules', () => {
  it('is clean until something changes', () => {
    const s = sessionFrom([pdf('a.pdf', 3)])
    expect(isPdfDirty(s)).toBe(false)
    expect(applyLabel(s)).toBe('Apply changes')
    expect(isPdfDirty(movePage(s, 0, 1))).toBe(true)
    expect(isPdfDirty(movePage(movePage(s, 0, 1), 0, 1))).toBe(false) // moved back
    expect(isPdfDirty(removePage(s, 1))).toBe(true)
  })

  it('several documents are merged and always applicable', () => {
    const s = sessionFrom([pdf('a.pdf', 2), pdf('b.pdf', 1)])
    expect(s.pageOrder).toHaveLength(3)
    expect(isPdfDirty(s)).toBe(true)
    expect(applyLabel(s)).toBe('Merge & apply changes')
    expect(pageRefs(movePage(s, 2, -1))).toEqual([
      { doc: 0, page: 0 },
      { doc: 1, page: 0 },
      { doc: 0, page: 1 }
    ])
  })

  it('cannot remove the last page or move past the ends', () => {
    let s = sessionFrom([pdf('a.pdf', 2)])
    s = removePage(s, 0)
    expect(canRemovePage(s)).toBe(false)
    expect(removePage(s, 0)).toBe(s)
    expect(movePage(s, 0, -1)).toBe(s)
    expect(movePage(s, 0, 1)).toBe(s)
  })

  it('the applied result becomes the working file', () => {
    const s = removePage(sessionFrom([pdf('a.pdf', 2), pdf('b.pdf', 2)]), 0)
    const out = withAppliedPdf(s, { name: 'a-merged.pdf', mime: 'application/pdf', bytes: new Uint8Array([9]) })
    expect(out.docs).toHaveLength(1)
    expect(out.docs[0].pageCount).toBe(3)
    expect(isPdfDirty(out)).toBe(false)
    expect(applyLabel(out)).toBe('Apply changes')
    expect(out.result?.files[0].name).toBe('a-merged.pdf')
  })

  it('only same-format files can be added', () => {
    const s = sessionFrom([pdf('a.pdf', 1)])
    expect(() => addFiles(s, [png('x.png')])).toThrow(/Only PDF files/)
    expect(() => sessionFrom([pdf('a.pdf', 1), png('x.png')])).toThrow(/same format/)
    expect(addFiles(s, [pdf('b.pdf', 2)]).pageOrder).toHaveLength(3)
  })
})

describe('image session rules', () => {
  it('crop is only possible for one image with a frame that cuts', () => {
    const s = sessionFrom([png('a.png')])
    expect(canCrop(s)).toBe(false)
    expect(canCrop(withCropBox(s, { x: 0, y: 0, w: 1, h: 1 }))).toBe(false)
    const framed = withCropBox(s, { x: 0.1, y: 0, w: 0.5, h: 1 })
    expect(canCrop(framed)).toBe(true)
    const two = addFiles(framed, [png('b.png')])
    expect(two.crop).toBeNull()
    expect(canCrop(withCropBox(two, { x: 0.1, y: 0, w: 0.5, h: 1 }))).toBe(false)
  })

  it('a crop result replaces the working image', () => {
    const s = withCropBox(sessionFrom([png('a.png')]), { x: 0, y: 0, w: 0.5, h: 1 })
    const out = withCropped(s, { file: { name: 'a-cropped.png', mime: 'image/png', bytes: new Uint8Array([7]) }, width: 50, height: 50 })
    expect(out.images[0]).toMatchObject({ name: 'a.png', width: 50, height: 50 })
    expect(out.crop).toBeNull()
    expect(out.result?.files[0].name).toBe('a-cropped.png')
  })
})

describe('history', () => {
  const step = (h: History<Snapshot>, next: Snapshot): History<Snapshot> => historyReducer(h, { type: 'commit', next })

  it('undo steps back over an apply and redo restores it', () => {
    const start = sessionFrom([pdf('a.pdf', 3)])
    let h = initHistory(start)
    const removed = removePage(start, 2)
    h = step(h, removed)
    const applied = withAppliedPdf(removed, { name: 'a-edited.pdf', mime: 'application/pdf', bytes: new Uint8Array([5]) })
    h = step(h, applied)
    expect(h.present.result).not.toBeNull()

    h = historyReducer(h, { type: 'undo' })
    expect(h.present).toBe(removed)
    expect(h.present.result).toBeNull()
    h = historyReducer(h, { type: 'undo' })
    expect(h.present).toBe(start)
    expect(canUndo(h)).toBe(false)
    h = historyReducer(h, { type: 'redo' })
    h = historyReducer(h, { type: 'redo' })
    expect(h.present).toBe(applied)
    expect(canRedo(h)).toBe(false)
  })

  it('a new commit drops the redo branch; a new upload clears everything', () => {
    let h = initHistory<Snapshot>(EMPTY)
    const a = sessionFrom([pdf('a.pdf', 2)])
    h = step(h, a)
    h = step(h, movePage(a, 0, 1))
    h = historyReducer(h, { type: 'undo' })
    h = step(h, removePage(a, 0))
    expect(canRedo(h)).toBe(false)
    h = historyReducer(h, { type: 'reset', present: sessionFrom([png('x.png')]) })
    expect([canUndo(h), canRedo(h)]).toEqual([false, false])
  })

  it('a no-op change does not create an undo step', () => {
    const s = sessionFrom([pdf('a.pdf', 1)])
    const h = initHistory(s)
    expect(step(h, removePage(s, 0))).toBe(h)
  })
})
