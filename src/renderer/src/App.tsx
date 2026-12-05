import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { CropBox, OpenResult, Target } from '@shared/types'
import { canRedo, canUndo, historyReducer, initHistory } from './state/history'
import {
  EMPTY,
  addFiles,
  applyLabel,
  canCrop,
  canUseCrop,
  isPdfDirty,
  movePage,
  pageRefs,
  removePage,
  sessionFrom,
  summary,
  withAppliedPdf,
  withConverted,
  withCropBox,
  withCropped,
  type Snapshot
} from './state/session'
import { clearPdfCache } from './lib/pdfRender'
import { clearImageUrls } from './lib/imageUrls'
import { PdfPages } from './components/PdfPages'
import { ImageView } from './components/ImageView'
import { UndoRedo } from './components/UndoRedo'
import { PreviewModal } from './components/PreviewModal'
import { OutputBar } from './components/OutputBar'

type Status = { kind: 'info' | 'error'; text: string } | null

const errorText = (e: unknown): string => {
  const msg = e instanceof Error ? e.message : String(e)
  // Strip Electron's "Error invoking remote method 'x': Error: " prefix.
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

const targetLabel = (t: Target, many: boolean): string =>
  t.toUpperCase() + (many ? (t === 'pdf' ? ' (one file)' : ' (each file)') : '')

export function App(): React.JSX.Element {
  const [history, dispatch] = useReducer(historyReducer<Snapshot>, EMPTY, initHistory)
  const s = history.present
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)
  const [expanded, setExpanded] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [targets, setTargets] = useState<Target[]>([])
  const [target, setTarget] = useState<Target | ''>('')
  const dragDepth = useRef(0)
  const closeModal = useCallback(() => setExpanded(false), [])

  const commit = useCallback((next: Snapshot) => dispatch({ type: 'commit', next }), [])
  const undo = useCallback(() => !busy && dispatch({ type: 'undo' }), [busy])
  const redo = useCallback(() => !busy && dispatch({ type: 'redo' }), [busy])

  /** Run an async operation with the UI locked so results never land on a stale session. */
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setStatus({ kind: 'error', text: errorText(e) })
    } finally {
      setBusy(false)
    }
  }, [])

  // ----- sessions -----

  const startSession = useCallback((r: OpenResult) => {
    if (r.files.length === 0) {
      if (r.errors.length) setStatus({ kind: 'error', text: r.errors.join('\n') })
      return
    }
    const next = sessionFrom(r.files) // throws on mixed formats
    clearPdfCache()
    clearImageUrls()
    setExpanded(false)
    dispatch({ type: 'reset', present: next }) // a new upload clears the history
    setStatus(r.errors.length ? { kind: 'error', text: `Skipped:\n${r.errors.join('\n')}` } : null)
  }, [])

  const openPaths = useCallback(
    (paths: string[]) => run(async () => startSession(await window.api.openPaths(paths))),
    [run, startSession]
  )
  const chooseFiles = (): Promise<void> => run(async () => startSession(await window.api.pickFiles()))

  const addFile = (): Promise<void> =>
    run(async () => {
      const r = await window.api.pickFiles()
      if (r.files.length) commit(addFiles(s, r.files)) // throws if the format differs
      setStatus(r.errors.length ? { kind: 'error', text: r.errors.join('\n') } : null)
    })

  // ----- drag & drop anywhere in the window starts a new session -----

  useEffect(() => {
    const hasFiles = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files')
    const onEnter = (e: DragEvent): void => {
      if (!hasFiles(e)) return
      dragDepth.current++
      setDragging(true)
    }
    const onLeave = (e: DragEvent): void => {
      if (!hasFiles(e)) return
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDragging(false)
    }
    const onOver = (e: DragEvent): void => {
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = busy ? 'none' : 'copy'
    }
    const onDrop = (e: DragEvent): void => {
      e.preventDefault()
      dragDepth.current = 0
      setDragging(false)
      if (busy) return
      const paths = Array.from(e.dataTransfer?.files ?? [])
        .map((f) => window.api.pathForFile(f))
        .filter(Boolean)
      if (paths.length) void openPaths(paths)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [busy, openPaths])

  // ----- undo / redo shortcuts -----

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'z') return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA)$/.test(el.tagName))) return
      e.preventDefault()
      if (e.shiftKey) redo()
      else undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  // ----- conversion targets come from the backend -----

  useEffect(() => {
    let alive = true
    if (!s.kind || s.kind === 'pdf') {
      setTargets([])
      return
    }
    window.api.targets(s.kind).then((t) => {
      if (!alive) return
      setTargets(t)
      setTarget((cur) => (cur && t.includes(cur) ? cur : (t[0] ?? '')))
    })
    return () => {
      alive = false
    }
  }, [s.kind])

  // ----- operations -----

  const apply = (): Promise<void> =>
    run(async () => {
      const file = await window.api.applyPdf(
        s.docs.map((d) => ({ name: d.name, bytes: d.bytes })),
        pageRefs(s)
      )
      commit(withAppliedPdf(s, file))
      setStatus(null)
    })

  const convert = (): Promise<void> =>
    run(async () => {
      if (!target) return
      const files = await window.api.convertImages(
        s.images.map((i) => ({ name: i.name, bytes: i.bytes })),
        target
      )
      commit(withConverted(s, files, target))
      setStatus(null)
    })

  const crop = (): Promise<void> =>
    run(async () => {
      if (!s.crop) return
      const img = s.images[0]
      commit(withCropped(s, await window.api.cropImage({ name: img.name, bytes: img.bytes }, s.crop)))
      setStatus(null)
    })

  const output = (how: 'download' | 'saveAs'): Promise<void> =>
    run(async () => {
      if (!s.result) return
      const r = await window.api[how](s.result.files)
      if (r.canceled) return
      const where = r.saved.length === 1 ? r.saved[0] : `${r.saved.length} files in ${r.saved[0].replace(/\/[^/]*$/, '')}`
      setStatus({ kind: 'info', text: `Saved ${where}` })
    })

  const onRemove = (i: number): void => commit(removePage(s, i))
  const onMove = (i: number, d: -1 | 1): void => commit(movePage(s, i, d))
  const onCropBox = (box: CropBox | null): void => commit(withCropBox(s, box))

  // ----- view -----

  const undoRedo = (
    <UndoRedo canUndo={!busy && canUndo(history)} canRedo={!busy && canRedo(history)} onUndo={undo} onRedo={redo} />
  )

  const preview = (large: boolean): React.JSX.Element | null =>
    s.kind === 'pdf' ? (
      <PdfPages snapshot={s} large={large} disabled={busy} onRemove={onRemove} onMove={onMove} />
    ) : s.kind ? (
      <ImageView snapshot={s} large={large} disabled={busy} onCrop={onCropBox} />
    ) : null

  const actions =
    s.kind === 'pdf' ? (
      <button className="primary" onClick={apply} disabled={busy || !isPdfDirty(s)} data-testid="apply">
        {applyLabel(s)}
      </button>
    ) : s.kind ? (
      <>
        <label className="target">
          <span>Convert to</span>
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value as Target)}
            disabled={busy || targets.length === 0}
            data-testid="target"
          >
            {targets.map((t) => (
              <option key={t} value={t}>
                {targetLabel(t, s.images.length > 1)}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" onClick={convert} disabled={busy || !target} data-testid="convert">
          Convert
        </button>
        {canUseCrop(s) && (
          <button onClick={crop} disabled={busy || !canCrop(s)} data-testid="crop">
            Crop
          </button>
        )}
      </>
    ) : null

  return (
    <div className={`app${dragging ? ' is-dragging' : ''}`}>
      <header className="topbar">
        <strong className="brand">FileTool</strong>
        <span className="session" data-testid="summary">
          {summary(s)}
        </span>
        <span className="spacer" />
        {s.kind && (
          <>
            <button onClick={chooseFiles} disabled={busy} title="Start a new session" data-testid="open">
              Open…
            </button>
            <button onClick={addFile} disabled={busy} data-testid="add-file">
              + Add file
            </button>
          </>
        )}
        {undoRedo}
      </header>

      {s.kind ? (
        <main className="panel">
          <div className="panel-toolbar">
            {actions}
            <span className="spacer" />
            {s.kind !== 'pdf' && s.images.length === 1 && (
              <span className="hint">{s.crop ? 'Drag to move · handles resize · click to clear' : 'Drag on the image to select a crop area'}</span>
            )}
            <button onClick={() => setExpanded(true)} data-testid="expand">
              Expand
            </button>
          </div>
          <div className="panel-body">{preview(false)}</div>
        </main>
      ) : (
        <main className="empty">
          <div className="dropzone">
            <div className="dropzone-title">Drop a PDF, PNG or JPG here</div>
            <div className="dropzone-sub">Everything stays on this Mac. Nothing is uploaded.</div>
            <button className="primary" onClick={chooseFiles} disabled={busy} data-testid="choose">
              Choose file…
            </button>
          </div>
        </main>
      )}

      {status && (
        <div className={`status status-${status.kind}`} role={status.kind === 'error' ? 'alert' : 'status'} data-testid="status">
          <span>{status.text}</span>
          <button className="icon" aria-label="Dismiss" onClick={() => setStatus(null)}>
            ×
          </button>
        </div>
      )}

      <OutputBar result={s.result} busy={busy} onDownload={() => output('download')} onSaveAs={() => output('saveAs')} />

      {dragging && <div className="drop-overlay">Drop to start a new session</div>}

      {expanded && s.kind && (
        <PreviewModal
          title={summary(s)}
          onClose={closeModal}
          toolbar={
            <>
              {actions}
              {undoRedo}
            </>
          }
        >
          {preview(true)}
        </PreviewModal>
      )}
    </div>
  )
}
