import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface Props {
  title: string
  onClose: () => void
  toolbar: ReactNode
  children: ReactNode
}

/** Larger preview. Closes on Esc, a click on the backdrop, or "Close". */
export function PreviewModal({ title, onClose, toolbar, children }: Props): React.JSX.Element {
  const downOnBackdrop = useRef(false)
  const closeBtn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    closeBtn.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div
      className="backdrop"
      data-testid="backdrop"
      onPointerDown={(e) => (downOnBackdrop.current = e.target === e.currentTarget)}
      onClick={(e) => {
        // Only a click that both starts and ends on the backdrop closes; a crop drag that ends there does not.
        if (downOnBackdrop.current && e.target === e.currentTarget) onClose()
        downOnBackdrop.current = false
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <strong className="modal-title">{title}</strong>
          <span className="spacer" />
          {toolbar}
          <button ref={closeBtn} onClick={onClose} data-testid="close-modal">
            Close
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body
  )
}
