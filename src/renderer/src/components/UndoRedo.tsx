interface Props {
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
}

const mod = navigator.platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl+'

export function UndoRedo({ canUndo, canRedo, onUndo, onRedo }: Props): React.JSX.Element {
  return (
    <span className="undo-redo">
      <button className="ghost" onClick={onUndo} disabled={!canUndo} title={`Undo (${mod}Z)`} data-testid="undo">
        ↶ Undo
      </button>
      <button className="ghost" onClick={onRedo} disabled={!canRedo} title={`Redo (⇧${mod}Z)`} data-testid="redo">
        ↷ Redo
      </button>
    </span>
  )
}
