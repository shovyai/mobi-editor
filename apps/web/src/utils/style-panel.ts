import type { IStylePreset } from '@mobi/shared/configs'

export interface SavedItemRemoval<T> {
  item: T
  index: number
}

/**
 * 深拷成纯对象。
 * structuredClone 克隆不了 Proxy，而 toRaw 只解顶层一层，
 * 嵌套的响应式对象会让快照直接抛 DataCloneError。
 */
export function toPlainSnapshot<T>(value: T): T {
  if (Array.isArray(value))
    return value.map(item => toPlainSnapshot(item)) as unknown as T

  if (!value || typeof value !== `object`)
    return value

  const plain: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === `function`)
      continue
    plain[key] = toPlainSnapshot(item)
  }
  return plain as T
}

export function loadStylePresets(storage: Pick<Storage, `getItem`>, key: string): IStylePreset[] {
  try {
    const parsed = JSON.parse(storage.getItem(key) || `[]`)
    return Array.isArray(parsed) ? parsed : []
  }
  catch {
    return []
  }
}

export function removeSavedItem<T>(
  items: T[],
  predicate: (item: T) => boolean,
): { items: T[], removal: SavedItemRemoval<T> } | null {
  const index = items.findIndex(predicate)
  if (index < 0)
    return null

  return {
    items: items.filter((_, itemIndex) => itemIndex !== index),
    removal: { item: items[index], index },
  }
}

export function restoreSavedItem<T>(items: T[], removal: SavedItemRemoval<T>): T[] {
  const next = [...items]
  next.splice(Math.min(Math.max(removal.index, 0), next.length), 0, removal.item)
  return next
}
