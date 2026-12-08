import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const buttonSource = readFileSync(resolve(root, `apps/web/src/components/ui/button/index.ts`), `utf8`)

/** 取 `size: { ... }` 里每一档的类名，不引入 Button.vue（vitest 没有 vue 插件） */
function sizeClasses() {
  const start = buttonSource.indexOf(`size: {`)
  const end = buttonSource.indexOf(`\n      },`, start)
  const body = buttonSource.slice(start, end)
  const sizes: Record<string, string> = {}
  for (const match of body.matchAll(/^\s*'?([\w-]+)'?:\s*`([^`]*)`/gm))
    sizes[match[1]] = match[2]
  return sizes
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const BUTTON_TAG = /<Button\b(?:[^>"']|"[^"]*"|'[^']*')*>/g
const ALLOWED = [`sm`, `md`, `lg`, `icon`, `icon-sm`]

const buttons = walk(resolve(root, `apps/web/src`))
  .filter(path => path.endsWith(`.vue`))
  .flatMap((path) => {
    const source = readFileSync(path, `utf8`)
    return [...source.matchAll(BUTTON_TAG)].map((match) => {
      const line = source.slice(0, match.index).split(`\n`).length
      return { where: `${relative(root, path)}:${line}`, tag: match[0] }
    })
  })

describe(`按钮尺寸三档`, () => {
  it(`size 只有 sm / md / lg / icon / icon-sm，高度 32 / 40 / 48`, () => {
    const sizes = sizeClasses()
    expect(Object.keys(sizes).sort()).toEqual([...ALLOWED].sort())
    expect(sizes.sm).toMatch(/(?:^|\s)h-8(?:\s|$)/)
    expect(sizes.md).toMatch(/(?:^|\s)h-10(?:\s|$)/)
    expect(sizes.lg).toMatch(/(?:^|\s)h-12(?:\s|$)/)
    expect(sizes.icon).toMatch(/(?:^|\s)h-10 w-10(?:\s|$)/)
    expect(sizes[`icon-sm`]).toMatch(/(?:^|\s)h-8 w-8(?:\s|$)/)
  })

  it(`没写 size 的按钮就是 md`, () => {
    expect(buttonSource).toMatch(/defaultVariants:\s*\{[^}]*size:\s*`md`/)
  })

  it(`找得到全部 <Button>，用法里的 size 都在三档之内`, () => {
    expect(buttons.length).toBeGreaterThan(150)
    const bad = buttons
      .map(b => ({ ...b, size: /(?:^|\s)size="([^"]+)"/.exec(b.tag)?.[1] }))
      .filter(b => b.size && !ALLOWED.includes(b.size))
      .map(b => `${b.where} size="${b.size}"`)
    expect(bad).toEqual([])
  })

  it(`不用动态 :size，保证上一条的扫描看得全`, () => {
    const dynamic = buttons.filter(b => /(?:^|\s):size=/.test(b.tag)).map(b => b.where)
    expect(dynamic).toEqual([])
  })

  it(`按钮上不再用 h-N 另起高度（h-auto 的链接式按钮除外）`, () => {
    const bad = buttons
      .filter(b => /(?<![\w-])h-(?:\d|\[)/.test(b.tag))
      .map(b => b.where)
    expect(bad).toEqual([])
  })
})
