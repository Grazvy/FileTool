import type { Format } from './types'

const FORBIDDEN = /[/\\:*?"<>|]/g
const MAX_LEN = 180

/** Restrict a string to printable ASCII that is safe in a macOS/Windows filename. */
export function sanitize(name: string): string {
  const ascii = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '') // strip combining marks: "ą" -> "a"
    .replace(/[^\x20-\x7E]/g, '') // printable ASCII only
    .replace(FORBIDDEN, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s-]+/, '') // no hidden files, no leading junk
    .trim()
  return ascii.slice(0, MAX_LEN).trim()
}

/** The upload's name without directory and extension, sanitized; never empty. */
export function stem(uploadName: string): string {
  const base = uploadName.split(/[/\\]/).pop() ?? ''
  const dot = base.lastIndexOf('.')
  const raw = dot > 0 ? base.slice(0, dot) : base
  return sanitize(raw) || 'file'
}

export const EXT: Record<Format, string> = { pdf: 'pdf', png: 'png', jpg: 'jpg' }

/**
 * Derive an output name from an upload name, e.g.
 * deriveName('Ataskaita ą.pdf', 'edited', 'pdf') -> 'Ataskaita a-edited.pdf'.
 * A suffix the stem already ends with is not repeated.
 */
export function deriveName(uploadName: string, suffix: string, format: Format): string {
  let s = stem(uploadName)
  const tag = suffix ? `-${suffix}` : ''
  if (tag && !s.endsWith(tag)) s += tag
  return `${s}.${EXT[format]}`
}

/** Final guard used right before writing: sanitize a full filename and keep its extension. */
export function safeFilename(name: string, fallbackExt: string): string {
  const base = name.split(/[/\\]/).pop() ?? ''
  const dot = base.lastIndexOf('.')
  const ext = dot > 0 ? sanitize(base.slice(dot + 1)).replace(/[^A-Za-z0-9]/g, '') : ''
  return `${stem(base)}.${ext || fallbackExt}`
}
