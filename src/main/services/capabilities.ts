import type { Format, Target } from '@shared/types'

/** Conversion targets offered per input format. The UI renders exactly this list. */
const TARGETS: Record<Format, Target[]> = {
  png: ['jpg', 'pdf'],
  jpg: ['png', 'pdf'],
  pdf: []
}

export function targetsFor(format: Format): Target[] {
  return [...(TARGETS[format] ?? [])]
}
