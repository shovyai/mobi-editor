import { readFileSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  compareVersions,
  initUpdateBaseline,
  LAST_SEEN_VERSION_KEY,
  markVersionSeen,
  parseChangelog,
  pickReleasesToShow,
  splitInlineCode,
} from '../apps/web/src/utils/app-update'

const SAMPLE = `# 更新日志

前言，不属于任何版本。

## [未发布]

### 新增

- 还没发布的条目

## [3.0.3] - 2026-10-07

### 修复

- 第一条，带 \`==高亮==\` 写法
- 第二条
  续行内容

### 改进

- 第三条

## [3.0.2] - 2026-10-07

### 修复

- 旧版本条目

## [3.0.0] - 2026-10-01

### 新增

- 大版本条目
`

describe(`parseChangelog`, () => {
  it(`skips the unreleased block and the preface`, () => {
    const releases = parseChangelog(SAMPLE)
    expect(releases.map(r => r.version)).toEqual([`3.0.3`, `3.0.2`, `3.0.0`])
  })

  it(`keeps date, sections and items in order`, () => {
    const [latest] = parseChangelog(SAMPLE)
    expect(latest.date).toBe(`2026-10-07`)
    expect(latest.sections.map(s => s.title)).toEqual([`修复`, `改进`])
    expect(latest.sections[0].items).toEqual([
      `第一条，带 \`==高亮==\` 写法`,
      `第二条 续行内容`,
    ])
    expect(latest.sections[1].items).toEqual([`第三条`])
  })

  it(`drops releases with no items`, () => {
    const releases = parseChangelog(`## [1.0.0] - 2026-01-01\n\n### 新增\n\n## [0.9.0] - 2025-12-01\n\n### 新增\n\n- 有内容\n`)
    expect(releases.map(r => r.version)).toEqual([`0.9.0`])
  })

  it(`parses the real CHANGELOG and covers the current package version`, () => {
    const root = path.resolve(__dirname, `..`)
    const raw = readFileSync(path.join(root, `CHANGELOG.md`), `utf8`)
    const pkg = JSON.parse(readFileSync(path.join(root, `package.json`), `utf8`)) as { version: string }
    const releases = parseChangelog(raw)
    expect(releases.length).toBeGreaterThan(0)
    // 版本号推进了但没写更新内容的话，用户升级后看不到任何提示
    expect(releases.some(r => r.version === pkg.version)).toBe(true)
    for (const release of releases) {
      expect(release.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(release.sections.length).toBeGreaterThan(0)
    }
  })
})

describe(`compareVersions`, () => {
  it(`compares numerically, not as strings`, () => {
    expect(compareVersions(`3.0.10`, `3.0.9`)).toBeGreaterThan(0)
    expect(compareVersions(`2.5.4`, `3.0.0`)).toBeLessThan(0)
    expect(compareVersions(`3.0.3`, `3.0.3`)).toBe(0)
  })
})

describe(`splitInlineCode`, () => {
  it(`splits backtick spans from plain text`, () => {
    expect(splitInlineCode(`写 \`==a==\` 和 \`++b++\` 都行`)).toEqual([
      { text: `写 `, code: false },
      { text: `==a==`, code: true },
      { text: ` 和 `, code: false },
      { text: `++b++`, code: true },
      { text: ` 都行`, code: false },
    ])
  })

  it(`returns plain text untouched and leaves an unmatched backtick alone`, () => {
    expect(splitInlineCode(`没有代码`)).toEqual([{ text: `没有代码`, code: false }])
    expect(splitInlineCode(`孤立 \` 反引号`)).toEqual([{ text: `孤立 \` 反引号`, code: false }])
  })
})

describe(`pickReleasesToShow`, () => {
  const releases = parseChangelog(SAMPLE)

  it(`returns every release newer than the last seen one, newest first`, () => {
    expect(pickReleasesToShow(releases, `3.0.0`, `3.0.3`).map(r => r.version)).toEqual([`3.0.3`, `3.0.2`])
  })

  it(`returns nothing when the user already saw the current version`, () => {
    expect(pickReleasesToShow(releases, `3.0.3`, `3.0.3`)).toEqual([])
  })

  it(`ignores releases newer than the running build`, () => {
    expect(pickReleasesToShow(releases, `3.0.0`, `3.0.2`).map(r => r.version)).toEqual([`3.0.2`])
  })

  it(`returns nothing when the running build is older than the record`, () => {
    expect(pickReleasesToShow(releases, `3.0.3`, `3.0.2`)).toEqual([])
  })

  it(`caps the list`, () => {
    expect(pickReleasesToShow(releases, `1.0.0`, `3.0.3`, 2).map(r => r.version)).toEqual([`3.0.3`, `3.0.2`])
  })

  it(`shows only the current release for a returning user with no record`, () => {
    expect(pickReleasesToShow(releases, null, `3.0.3`).map(r => r.version)).toEqual([`3.0.3`])
  })

  it(`returns nothing when the current version has no changelog entry`, () => {
    expect(pickReleasesToShow(releases, null, `9.9.9`)).toEqual([])
  })
})

describe(`initUpdateBaseline / markVersionSeen`, () => {
  beforeEach(() => localStorage.clear())

  it(`records the current version silently for a first-time visitor`, () => {
    expect(initUpdateBaseline(`3.0.3`)).toBe(`3.0.3`)
    expect(localStorage.getItem(LAST_SEEN_VERSION_KEY)).toBe(`3.0.3`)
  })

  it(`reports the stored version for a returning user and leaves it alone`, () => {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, `3.0.1`)
    expect(initUpdateBaseline(`3.0.3`)).toBe(`3.0.1`)
    expect(localStorage.getItem(LAST_SEEN_VERSION_KEY)).toBe(`3.0.1`)
  })

  it(`treats a user with other saved settings but no record as returning`, () => {
    // 首次加载就会写下这类键，所以没改过示例稿的老用户也能认出来
    localStorage.setItem(`MOBI__primary_color_source`, `theme`)
    expect(initUpdateBaseline(`3.0.3`)).toBeNull()
    expect(localStorage.getItem(LAST_SEEN_VERSION_KEY)).toBeNull()
  })

  it(`ignores keys that do not belong to the app`, () => {
    localStorage.setItem(`vueuse-color-scheme`, `auto`)
    expect(initUpdateBaseline(`3.0.3`)).toBe(`3.0.3`)
  })

  it(`treats a malformed record as missing`, () => {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, `not-a-version`)
    localStorage.setItem(`MOBI__feedback_entry`, `x`)
    expect(initUpdateBaseline(`3.0.3`)).toBeNull()
  })

  it(`markVersionSeen persists the version`, () => {
    markVersionSeen(`3.0.3`)
    expect(localStorage.getItem(LAST_SEEN_VERSION_KEY)).toBe(`3.0.3`)
  })

  it(`survives localStorage being unavailable`, () => {
    const original = Object.getOwnPropertyDescriptor(window, `localStorage`)!
    Object.defineProperty(window, `localStorage`, { configurable: true, get() { throw new Error(`denied`) } })
    try {
      expect(() => initUpdateBaseline(`3.0.3`)).not.toThrow()
      expect(() => markVersionSeen(`3.0.3`)).not.toThrow()
    }
    finally {
      Object.defineProperty(window, `localStorage`, original)
    }
  })
})
