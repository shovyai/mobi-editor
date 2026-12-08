/**
 * token 的校验与统计
 * 读取已保存的主题和草稿时必须先过一遍 sanitize，避免把任意字符串拼进注入的 CSS 里
 */

import type { ThemeField, ThemeTokenGroupValues, ThemeTokens, ThemeTokenValue } from './types'
import { PRIMARY_COLOR_TOKEN, themeDesignerGroups } from './schema'

const SAFE_COLOR_PATTERN = /^(?:#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\)|hsla?\([\d\s.,%/a-z]+\)|transparent|inherit|currentcolor)$/i

export function isSafeColorValue(value: unknown): value is string {
  if (typeof value !== `string`)
    return false

  const raw = value.trim()
  if (!raw)
    return false

  if (raw === PRIMARY_COLOR_TOKEN)
    return true

  return SAFE_COLOR_PATTERN.test(raw)
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function sanitizeFieldValue(field: ThemeField, value: unknown): ThemeTokenValue | null {
  switch (field.type) {
    case `color`:
      return isSafeColorValue(value) ? value.trim() : null

    case `number`: {
      const parsed = Number(value)
      if (!Number.isFinite(parsed))
        return null

      const min = field.min ?? Number.NEGATIVE_INFINITY
      const max = field.max ?? Number.POSITIVE_INFINITY
      return clamp(parsed, min, max)
    }

    case `select`: {
      const raw = String(value)
      return field.options?.some(option => option.value === raw) ? raw : null
    }

    case `switch`:
      return typeof value === `boolean` ? value : null

    default:
      return null
  }
}

export function sanitizeThemeTokens(raw: unknown): ThemeTokens {
  if (!raw || typeof raw !== `object`)
    return {}

  const source = raw as Record<string, unknown>
  const result: ThemeTokens = {}

  for (const group of themeDesignerGroups) {
    const groupValues = source[group.id]
    if (!groupValues || typeof groupValues !== `object`)
      continue

    const entries = groupValues as Record<string, unknown>
    const next: ThemeTokenGroupValues = {}

    for (const field of group.fields) {
      if (!(field.key in entries))
        continue

      const value = sanitizeFieldValue(field, entries[field.key])
      if (value !== null) {
        next[field.key] = value
      }
    }

    if (Object.keys(next).length) {
      result[group.id] = next
    }
  }

  return result
}

export function countThemeTokens(tokens: ThemeTokens): number {
  return Object.values(tokens).reduce((total, group) => total + Object.keys(group || {}).length, 0)
}

export function cloneThemeTokens(tokens: ThemeTokens): ThemeTokens {
  const result: ThemeTokens = {}
  for (const [groupId, values] of Object.entries(tokens)) {
    result[groupId] = { ...values }
  }
  return result
}
