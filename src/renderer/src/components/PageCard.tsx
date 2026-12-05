import { useEffect, useRef, useState } from 'react'
import { peekPage, renderPage, type RenderedPage } from '../lib/pdfRender'
import type { PdfDoc } from '../state/session'

interface Props {
  doc: PdfDoc
  page: number
  index: number
  total: number
  source: string | null
  canRemove: boolean
  disabled: boolean
  onRemove: () => void
  onMove: (delta: -1 | 1) => void
}

/** One page of the working set. The preview renders lazily when the card scrolls into view. */
export function PageCard({ doc, page, index, total, source, canRemove, disabled, onRemove, onMove }: Props): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [img, setImg] = useState<RenderedPage | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    const start = (): void => {
      renderPage(doc, page).then(
        (r) => alive && setImg(r),
        () => alive && setFailed(true)
      )
    }
    if (peekPage(doc, page) || !('IntersectionObserver' in window)) {
      start()
      return () => {
        alive = false
      }
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect()
          start()
        }
      },
      { rootMargin: '600px' }
    )
    if (ref.current) io.observe(ref.current)
    return () => {
      alive = false
      io.disconnect()
    }
  }, [doc, page])

  return (
    <div className="page-card" ref={ref} data-testid="page-card">
      <div className="thumb">
        {img ? (
          <img src={img.url} alt={`Page ${index + 1}`} draggable={false} style={{ maxWidth: `${img.width}px` }} />
        ) : (
          <div className="thumb-placeholder">{failed ? 'Preview unavailable' : 'Rendering…'}</div>
        )}
      </div>
      <div className="page-bar">
        <span className="page-no" data-testid="page-no">
          {index + 1}
        </span>
        {source !== null && (
          <span className="page-source" title={`${source}, page ${page + 1}`} data-testid="page-source">
            {source} · p. {page + 1}
          </span>
        )}
        <span className="page-actions">
          <button className="icon" title="Remove page" aria-label="Remove page" disabled={disabled || !canRemove} onClick={onRemove}>
            −
          </button>
          <button className="icon" title="Move up" aria-label="Move page up" disabled={disabled || index === 0} onClick={() => onMove(-1)}>
            ↑
          </button>
          <button
            className="icon"
            title="Move down"
            aria-label="Move page down"
            disabled={disabled || index === total - 1}
            onClick={() => onMove(1)}
          >
            ↓
          </button>
        </span>
      </div>
    </div>
  )
}
