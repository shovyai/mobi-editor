export interface HistoryState<T> {
  past: T[]
  future: T[]
}

export function createHistoryState<T>(): HistoryState<T> {
  return { past: [], future: [] }
}

export function pushHistory<T>(state: HistoryState<T>, entry: T, limit = 60): HistoryState<T> {
  return {
    past: [...state.past, entry].slice(-limit),
    future: [],
  }
}
