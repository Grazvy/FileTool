import type { Result } from '../state/session'

interface Props {
  result: Result | null
  busy: boolean
  onDownload: () => void
  onSaveAs: () => void
}

export function OutputBar({ result, busy, onDownload, onSaveAs }: Props): React.JSX.Element | null {
  if (!result) return null
  const names = result.files.map((f) => f.name)
  return (
    <div className="output-bar" data-testid="output-bar">
      <div className="output-info">
        <span className="output-note">{result.note}</span>
        <span className="output-files" title={names.join('\n')}>
          {names.length === 1 ? names[0] : `${names.length} files: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}`}
        </span>
      </div>
      <button onClick={onDownload} disabled={busy} data-testid="download">
        Download
      </button>
      <button onClick={onSaveAs} disabled={busy} data-testid="save-as">
        Save as…
      </button>
    </div>
  )
}
