import { canRemovePage, type Snapshot } from '../state/session'
import { PageCard } from './PageCard'

interface Props {
  snapshot: Snapshot
  large?: boolean
  disabled: boolean
  onRemove: (index: number) => void
  onMove: (index: number, delta: -1 | 1) => void
}

export function PdfPages({ snapshot: s, large, disabled, onRemove, onMove }: Props): React.JSX.Element {
  const docs = new Map(s.docs.map((d) => [d.id, d]))
  const several = s.docs.length > 1
  return (
    <div className={`pages${large ? ' pages-large' : ''}`}>
      {s.pageOrder.map((entry, i) => {
        const doc = docs.get(entry.docId)
        if (!doc) return null
        return (
          <PageCard
            key={`${entry.docId}:${entry.page}`}
            doc={doc}
            page={entry.page}
            index={i}
            total={s.pageOrder.length}
            source={several ? doc.name : null}
            canRemove={canRemovePage(s)}
            disabled={disabled}
            onRemove={() => onRemove(i)}
            onMove={(d) => onMove(i, d)}
          />
        )
      })}
    </div>
  )
}
