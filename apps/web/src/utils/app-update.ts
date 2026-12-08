/**
 * 「更新了什么」提示。
 *
 * 仓库是私有的，用户看不到 GitHub Release，所以更新内容直接取自构建时打包进来的 CHANGELOG.md，
 * 用户升级后第一次打开页面时弹出。每个版本弹一次：关闭时才记下「已看过」，没关就再来一次。
 *
 * 谁该看到：
 * - 第一次来的人：不弹，静默记下当前版本。
 * - 用过但没有版本记录的人（这个功能上线前就在用）：只弹当前版本。
 * - 记录里的版本落后于当前版本：弹出这中间所有版本，最多 MAX_RELEASES 个，新的在前。
 *
 * 纯函数 + 一层 localStorage 读写，便于测试。
 */

export interface ChangelogSection {
  title: string
  items: string[]
}

export interface ChangelogRelease {
  version: string
  date: string
  sections: ChangelogSection[]
}

export interface InlineSegment {
  text: string
  code: boolean
}

export const LAST_SEEN_VERSION_KEY = `MOBI__last_seen_version`
/** 判断「有没有用过」：除版本记录外，存在任何本应用的存储键 */
const APP_KEY_PREFIX = `MOBI__`
/** 一次最多弹出几个版本，跨很多版本回来的用户不会被一整面墙吓到 */
export const MAX_RELEASES = 3

const VERSION_PATTERN = /^\d+\.\d+\.\d+$/
const RELEASE_HEADING = /^##\s+\[(\d+\.\d+\.\d+)\]\s*-\s*(\d{4}-\d{2}-\d{2})\s*$/

/** 解析 CHANGELOG.md：跳过「未发布」和前言，没有条目的版本丢掉 */
export function parseChangelog(raw: string): ChangelogRelease[] {
  const releases: ChangelogRelease[] = []
  let release: ChangelogRelease | null = null
  let section: ChangelogSection | null = null
  let lastItemIndex = -1

  for (const line of raw.split(/\r?\n/)) {
    const releaseMatch = RELEASE_HEADING.exec(line)
    if (releaseMatch) {
      release = { version: releaseMatch[1], date: releaseMatch[2], sections: [] }
      releases.push(release)
      section = null
      continue
    }
    if (line.startsWith(`## `)) {
      // [未发布] 或别的二级标题：之后的内容不属于任何已发布版本
      release = null
      section = null
      continue
    }
    if (!release)
      continue

    if (line.startsWith(`### `)) {
      section = { title: line.slice(4).trim(), items: [] }
      release.sections.push(section)
      lastItemIndex = -1
      continue
    }
    if (!section)
      continue

    if (line.startsWith(`- `)) {
      section.items.push(line.slice(2).trim())
      lastItemIndex = section.items.length - 1
      continue
    }
    // 缩进的行是上一条的续行
    if (/^\s/.test(line) && line.trim() && lastItemIndex >= 0)
      section.items[lastItemIndex] += ` ${line.trim()}`
  }

  return releases
    .map(r => ({ ...r, sections: r.sections.filter(s => s.items.length > 0) }))
    .filter(r => r.sections.length > 0)
}

export function compareVersions(a: string, b: string): number {
  const left = a.split(`.`).map(Number)
  const right = b.split(`.`).map(Number)
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0)
      return diff
  }
  return 0
}

/** 把一句话按反引号拆成普通文字和行内代码，供模板渲染（不用 v-html） */
export function splitInlineCode(text: string): InlineSegment[] {
  const segments: InlineSegment[] = []
  const pattern = /`([^`]+)`/g
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index > cursor)
      segments.push({ text: text.slice(cursor, match.index), code: false })
    segments.push({ text: match[1], code: true })
    cursor = match.index + match[0].length
  }
  if (cursor < text.length)
    segments.push({ text: text.slice(cursor), code: false })
  return segments
}

/** 这个用户该看哪些版本的更新内容，新的在前；不用弹就返回空数组 */
export function pickReleasesToShow(
  releases: ChangelogRelease[],
  lastSeen: string | null,
  current: string,
  max = MAX_RELEASES,
): ChangelogRelease[] {
  if (!VERSION_PATTERN.test(current))
    return []
  if (lastSeen === null)
    return releases.filter(r => r.version === current)
  return releases
    .filter(r => compareVersions(r.version, lastSeen) > 0 && compareVersions(r.version, current) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version))
    .slice(0, max)
}

function readLastSeenVersion(): string | null {
  try {
    const value = localStorage.getItem(LAST_SEEN_VERSION_KEY)
    return value && VERSION_PATTERN.test(value) ? value : null
  }
  catch {
    return null
  }
}

// 不能只看稿子列表：它只在内容被改动后才写入，没动过示例稿的老用户没有这个键。
// 而每次首次加载都会写下配色、反馈入口等设置键，所以认任何本应用的键。
function hasExistingData(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key !== LAST_SEEN_VERSION_KEY && key.startsWith(APP_KEY_PREFIX))
        return true
    }
    return false
  }
  catch {
    return false
  }
}

export function markVersionSeen(version: string): void {
  try {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, version)
  }
  catch {
    // 存不下就当没记，最多多弹一次
  }
}

// undefined = 还没初始化；null = 用过但没有记录
let baseline: string | null | undefined

/**
 * 启动时同步调用一次，要赶在各个 store 写入设置之前（所以放在 main.ts 里，先于挂载）。
 * 返回用户上次看过的版本；null 表示「用过但没有记录」。第一次来的人直接记下当前版本并返回它。
 */
export function initUpdateBaseline(current: string): string | null {
  const stored = readLastSeenVersion()
  if (stored !== null) {
    baseline = stored
    return baseline
  }
  if (hasExistingData()) {
    baseline = null
    return baseline
  }
  markVersionSeen(current)
  baseline = current
  return baseline
}

/** 启动时记下的「上次看过的版本」，没调用过 initUpdateBaseline 时当作第一次来 */
export function getUpdateBaseline(current: string): string | null {
  return baseline === undefined ? current : baseline
}
