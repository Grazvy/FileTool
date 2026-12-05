import type { CropBox } from '@shared/types'
import { imageUrl } from '../lib/imageUrls'
import type { Snapshot } from '../state/session'
import { CropFrame } from './CropFrame'

interface Props {
  snapshot: Snapshot
  large?: boolean
  disabled: boolean
  onCrop: (box: CropBox | null) => void
}

export function ImageView({ snapshot: s, large, disabled, onCrop }: Props): React.JSX.Element {
  if (s.images.length === 1) {
    const img = s.images[0]
    return (
      <div className="image-single">
        <CropFrame
          src={imageUrl(img)}
          alt={img.name}
          crop={s.crop}
          onCommit={onCrop}
          disabled={disabled}
          maxHeight={large ? 'calc(100vh - 160px)' : 'calc(100vh - 260px)'}
        />
      </div>
    )
  }
  return (
    <div className={`image-grid${large ? ' image-grid-large' : ''}`}>
      {s.images.map((img) => (
        <figure key={img.id} className="image-tile">
          <img src={imageUrl(img)} alt={img.name} draggable={false} style={{ maxWidth: `min(100%, ${img.width}px)` }} />
          <figcaption title={img.name}>{img.name}</figcaption>
        </figure>
      ))}
    </div>
  )
}
