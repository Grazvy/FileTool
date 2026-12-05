/** Linear undo/redo history of immutable snapshots. */
export interface History<T> {
  past: T[]
  present: T
  future: T[]
}

export type HistoryAction<T> =
  | { type: 'commit'; next: T }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; present: T }

export const HISTORY_LIMIT = 100

export function initHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] }
}

export function historyReducer<T>(h: History<T>, a: HistoryAction<T>): History<T> {
  switch (a.type) {
    case 'commit':
      if (a.next === h.present) return h
      return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: a.next, future: [] }
    case 'undo':
      if (h.past.length === 0) return h
      return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] }
    case 'redo':
      if (h.future.length === 0) return h
      return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) }
    case 'reset':
      return initHistory(a.present)
  }
}

export const canUndo = <T>(h: History<T>): boolean => h.past.length > 0
export const canRedo = <T>(h: History<T>): boolean => h.future.length > 0
