import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error 纯 .mjs 脚本，没有类型声明
import { FONT_EXEMPT, MOTION_EXEMPT, scanUiTokens } from '../scripts/lint-ui-tokens.mjs'

const root = process.cwd()

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

interface Violation { file: string, line: number, rule: string, text: string }

describe(`界面令牌扫描：字号`, () => {
  it(`界面源码里没有写死的 px / rem 字号，也没有 text-[Npx]`, () => {
    const violations = (scanUiTokens(root) as Violation[])
      .filter(v => v.rule.startsWith(`font-`) || v.rule === `text-arbitrary`)
      .map(v => `${v.file}:${v.line} [${v.rule}] ${v.text}`)
    expect(violations).toEqual([])
  })

  it(`豁免只有法律页，且写了理由`, () => {
    expect(Object.keys(FONT_EXEMPT)).toEqual([`apps/web/src/components/LegalPage.vue`])
    expect(Object.values(FONT_EXEMPT).every(reason => (reason as string).length > 0)).toBe(true)
  })

  it(`utils / services 下的 .ts 不引用界面字号令牌：其中有些拼的是复制进公众号的内联样式，不能依赖 CSS 变量`, () => {
    const bad = [`utils`, `services`]
      .flatMap(dir => walk(resolve(root, `apps/web/src`, dir)))
      .filter(path => path.endsWith(`.ts`))
      .filter(path => /--mobi-fs-/.test(readFileSync(path, `utf8`)))
    expect(bad).toEqual([])
  })
})

/** 在临时目录里摆一份假的 apps/web/src，给扫描器喂样本 */
function scanFixture(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), `mobi-scan-`))
  try {
    for (const [path, content] of Object.entries(files)) {
      const full = join(dir, `apps/web/src`, path)
      mkdirSync(dirname(full), { recursive: true })
      writeFileSync(full, content)
    }
    return (scanUiTokens(dir) as Violation[]).map(v => v.rule)
  }
  finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe(`界面令牌扫描：动效`, () => {
  it(`界面源码里没有写死的时长、默认曲线、cubic-bezier 和 Tailwind 的 duration-150 / ease-out`, () => {
    const violations = (scanUiTokens(root) as Violation[])
      .filter(v => v.rule.startsWith(`motion-`))
      .map(v => `${v.file}:${v.line} [${v.rule}] ${v.text}`)
    expect(violations).toEqual([])
  })

  it(`写死毫秒、秒会被报出`, () => {
    expect(scanFixture({ 'a.vue': `<style>.a { transition: opacity 120ms var(--mobi-ease-standard); }</style>` })).toContain(`motion-time`)
    expect(scanFixture({ 'a.css': `.a { animation: spin 0.2s var(--mobi-ease-standard); }` })).toContain(`motion-time`)
    expect(scanFixture({ 'a.css': `.a { animation-duration: 2400ms; }` })).toContain(`motion-time`)
  })

  it(`ease 关键字和 cubic-bezier 会被报出`, () => {
    expect(scanFixture({ 'a.css': `.a { transition: opacity var(--mobi-dur-fast) ease; }` })).toContain(`motion-ease`)
    expect(scanFixture({ 'a.css': `.a { transition: opacity var(--mobi-dur-fast) ease-in-out; }` })).toContain(`motion-ease`)
    expect(scanFixture({ 'a.css': `.a { transition: opacity var(--mobi-dur-fast) cubic-bezier(.2, 0, 0, 1); }` })).toContain(`motion-ease`)
    expect(scanFixture({ 'composables/useX.ts': `el.animate(frames, { duration: 1, easing: 'ease-out' })` })).toContain(`motion-ease`)
  })

  it(`有时长却没写曲线（浏览器会悄悄用 ease）会被报出，逗号分隔的每一项都要写`, () => {
    expect(scanFixture({ 'a.css': `.a { transition: opacity var(--mobi-dur-fast); }` })).toContain(`motion-implicit-ease`)
    expect(scanFixture({ 'a.css': `.a { transition: opacity var(--mobi-dur-fast) var(--mobi-ease-standard), color var(--mobi-dur-fast); }` })).toContain(`motion-implicit-ease`)
    expect(scanFixture({ 'a.css': `.a {\n  transition:\n    opacity var(--mobi-dur-fast) var(--mobi-ease-standard),\n    color var(--mobi-dur-fast);\n}` })).toContain(`motion-implicit-ease`)
  })

  it(`tailwind 写死的 duration-150、ease-out、duration-[660ms] 会被报出，duration-fast 不会`, () => {
    expect(scanFixture({ 'a.vue': `<div class="transition duration-150 ease-out" />` })).toEqual([`motion-tailwind`, `motion-tailwind`])
    expect(scanFixture({ 'a.vue': `<div class="data-[state=open]:duration-300 duration-[660ms]" />` })).toEqual([`motion-tailwind`, `motion-tailwind`])
    expect(scanFixture({ 'a.vue': `<div class="transition duration-fast ease-standard" />` })).toEqual([])
  })

  it(`用令牌的写法、匀速的 linear、减少动态效果里的 1ms 重置不会被报出`, () => {
    expect(scanFixture({
      'a.css': `.a { transition: opacity var(--mobi-dur-fast) var(--mobi-ease-standard), transform var(--mobi-dur-base) var(--mobi-ease-emphasis); }
.b { animation: spin var(--mobi-dur-spin) linear infinite; }
.c { transition: none; }
@media (prefers-reduced-motion: reduce) { .a { transition-duration: 1ms; } }`,
    })).toEqual([])
  })

  it(`豁免只有令牌定义文件和解析它的文件`, () => {
    expect(Object.keys(MOTION_EXEMPT).sort()).toEqual([`apps/web/src/assets/motion.css`, `apps/web/src/utils/motion-tokens.ts`])
  })

  it(`拼公众号内联样式的 .ts（utils/blocks 等）不在动效扫描范围内`, () => {
    expect(scanFixture({ 'utils/blocks/categories/x.ts': "const s = 'transition: all 0.3s ease; animation: a 2s cubic-bezier(0,0,1,1)'" })).toEqual([])
  })
})

describe(`界面令牌扫描：颜色`, () => {
  it(`界面源码里没有 Tailwind 调色板原色（red-500、amber-700、gray-100 等），状态色和中性色走令牌`, () => {
    const violations = (scanUiTokens(root) as Violation[])
      .filter(v => v.rule === `palette-color`)
      .map(v => `${v.file}:${v.line} [${v.rule}] ${v.text}`)
    expect(violations).toEqual([])
  })

  it(`text-red-500、bg-amber-100/50、dark:border-gray-700、hover:text-green-600 会被报出`, () => {
    expect(scanFixture({ 'a.vue': `<p class="text-red-500" />` })).toEqual([`palette-color`])
    expect(scanFixture({ 'a.vue': `<p class="bg-amber-100/50" />` })).toEqual([`palette-color`])
    expect(scanFixture({ 'a.vue': `<p class="dark:border-gray-700 hover:text-green-600" />` })).toEqual([`palette-color`, `palette-color`])
    expect(scanFixture({ 'components/ui/x/index.ts': "const v = `bg-blue-50 text-blue-900`" })).toEqual([`palette-color`, `palette-color`])
  })

  it(`令牌类名、没有色阶数字的类名不会被报出`, () => {
    expect(scanFixture({ 'a.vue': `<p class="text-mobi-danger bg-mobi-ok-soft text-destructive-foreground border-red text-red" />` })).toEqual([])
  })

  it(`拼公众号内联样式的 utils 下 .ts 不在颜色扫描范围内`, () => {
    expect(scanFixture({ 'utils/blocks/x.ts': "const s = 'text-red-500'" })).toEqual([])
  })
})
