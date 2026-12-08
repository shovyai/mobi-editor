import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COPY_DONE_MS, COPY_REASON_MS, createCopyButton } from '@/utils/copy-button-state'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)

describe(`复制按钮状态机：空闲 → 整理中 → 已复制 → 空闲`, () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it(`初始是空闲、没有失败原因`, () => {
    const copy = createCopyButton()
    expect(copy.phase.value).toBe(`idle`)
    expect(copy.reason.value).toBe(``)
  })

  it(`start 立刻进入整理中，并返回 true；整理中再点不再触发（防连点）`, () => {
    const copy = createCopyButton()
    expect(copy.start()).toBe(true)
    expect(copy.phase.value).toBe(`busy`)
    expect(copy.start()).toBe(false)
  })

  it(`成功：整理中 → 已复制，COPY_DONE_MS 后自动回空闲`, () => {
    const copy = createCopyButton()
    copy.start()
    copy.succeed()
    expect(copy.phase.value).toBe(`done`)
    vi.advanceTimersByTime(COPY_DONE_MS - 1)
    expect(copy.phase.value).toBe(`done`)
    vi.advanceTimersByTime(2)
    expect(copy.phase.value).toBe(`idle`)
  })

  it(`已复制期间按钮仍然禁用，点击不触发`, () => {
    const copy = createCopyButton()
    copy.start()
    copy.succeed()
    expect(copy.start()).toBe(false)
    expect(copy.phase.value).toBe(`done`)
  })

  it(`失败：按钮恢复成空闲，原因留在 reason 里，COPY_REASON_MS 后消失`, () => {
    const copy = createCopyButton()
    copy.start()
    copy.fail(`复制失败。浏览器没有允许写入剪贴板。`)
    expect(copy.phase.value).toBe(`idle`)
    expect(copy.reason.value).toBe(`复制失败。浏览器没有允许写入剪贴板。`)
    vi.advanceTimersByTime(COPY_REASON_MS - 1)
    expect(copy.reason.value).not.toBe(``)
    vi.advanceTimersByTime(2)
    expect(copy.reason.value).toBe(``)
  })

  it(`再点一次：失败原因立刻清掉`, () => {
    const copy = createCopyButton()
    copy.start()
    copy.fail(`出错了`)
    expect(copy.start()).toBe(true)
    expect(copy.reason.value).toBe(``)
    expect(copy.phase.value).toBe(`busy`)
  })

  it(`不在整理中时收到的成功 / 失败回调（过期的）被忽略`, () => {
    const copy = createCopyButton()
    copy.succeed()
    expect(copy.phase.value).toBe(`idle`)
    copy.fail(`x`)
    expect(copy.reason.value).toBe(``)
  })

  it(`end：整理中却没人报成功或失败（异常路径）时回到空闲，不会卡在转圈`, () => {
    const copy = createCopyButton()
    copy.start()
    copy.end()
    expect(copy.phase.value).toBe(`idle`)
    copy.start()
    copy.succeed()
    copy.end()
    expect(copy.phase.value).toBe(`done`)
  })

  it(`时长：已复制 2200ms（对照板 2A），失败原因 10 秒`, () => {
    expect(COPY_DONE_MS).toBe(2200)
    expect(COPY_REASON_MS).toBe(10000)
  })
})

describe(`复制流程的失败都走 fail()，并回调 onError`, () => {
  const source = read(`apps/web/src/composables/useEditorCopyActions.ts`)

  it(`选项里有 onError`, () => {
    expect(source).toMatch(/onError\?: \(message: string\) => void/)
  })

  it(`缺少预览和捕获异常时都通过 fail() 提示`, () => {
    expect(source.match(/toast\.error\(/g)).toHaveLength(1)
    expect(source.match(/\bfail\(/g)).toHaveLength(3)
    expect(source).toMatch(/function fail\([^)]*\) \{[^}]*toast\.error\([^}]*options\.onError\?\.\(message\)/)
  })
})

describe(`发布页的复制按钮`, () => {
  const view = read(`apps/web/src/views/PublishView.vue`)

  it(`用状态机：开始、成功、失败、结束四个回调都接上`, () => {
    expect(view).toContain(`createCopyButton()`)
    expect(view).toMatch(/onStart: \(\) => \{?\s*copyButton\.start\(\)|onStart: copyButton\.start/)
    expect(view).toMatch(/onError: (?:message|\(message\)) => copyButton\.fail\(message\)/)
    expect(view).toMatch(/onEnd: copyButton\.end|onEnd: \(\) => copyButton\.end\(\)/)
  })

  it(`按钮整理中和已复制时禁用，带 aria-busy，失败原因放在 role=alert 的一行里`, () => {
    expect(view).toMatch(/:disabled="copyButton\.phase\.value !== 'idle'"/)
    expect(view).toMatch(/:aria-busy="copyButton\.phase\.value === 'busy'"/)
    expect(view).toMatch(/role="alert"[^>]*>\s*\{\{ copyButton\.reason\.value \}\}/)
  })

  it(`三种标签叠在同一格里，按钮宽度不随状态变：min-width 固定、禁用时不变淡`, () => {
    expect(view).toMatch(/\.copy-btn \{[^}]*min-width: 188px/)
    expect(view).toMatch(/\.copy-btn:disabled \{[^}]*opacity: 1/)
    expect(view).toMatch(/\.copy-btn__label \{[^}]*grid-area: 1 \/ 1/)
  })

  it(`已复制态用 --mobi-ok-fill，转圈和描线用动效令牌`, () => {
    expect(view).toMatch(/\.copy-btn\[data-phase='done'\] \{[^}]*background: var\(--mobi-ok-fill\)/)
    expect(view).toMatch(/var\(--mobi-dur-(?:fast|base|emphasis)\) var\(--mobi-ease-/)
  })
})
