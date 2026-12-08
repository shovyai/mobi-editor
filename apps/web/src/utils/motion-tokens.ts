import motionCss from '@/assets/motion.css?raw'

/*
 * 动效令牌的 TS 视图。CSS 与 TS 读的是同一个文件 assets/motion.css，没有第二份字面值。
 * WAAPI 的 duration / easing 不认 var()，所以在构建时把 motion.css 当文本读进来解析。
 * 文件只有 1KB，不会把整份 tokens.css 带进 JS。
 */

function pick<T>(pattern: RegExp, convert: (raw: string) => T): Record<string, T> {
  return Object.fromEntries([...motionCss.matchAll(pattern)].map(m => [m[1], convert(m[2].trim())]))
}

export const MOTION_MS = pick(/--mobi-dur-([\w-]+):\s*(\d+)ms;/g, Number) as Record<
  `instant` | `fast` | `base` | `exit` | `emphasis` | `loop` | `spin`,
  number
>

export const MOTION_EASE = pick(/--mobi-ease-([\w-]+):\s*(cubic-bezier\([^)]*\));/g, String) as Record<
  `standard` | `emphasis` | `exit` | `seal`,
  string
>
