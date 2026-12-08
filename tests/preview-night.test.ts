import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { judgePreviewNight, luminance, parseCssColor } from '@/utils/preview-night'

const read = (file: string) => readFileSync(resolve(process.cwd(), file), `utf8`)

/** 用样式表里写死的颜色冒充浏览器算出来的样式 */
function fakeView(colors: Map<Element, { color?: string, backgroundColor?: string }>) {
  return {
    getComputedStyle: (element: Element) => ({
      color: colors.get(element)?.color ?? `rgb(0, 0, 0)`,
      backgroundColor: colors.get(element)?.backgroundColor ?? `rgba(0, 0, 0, 0)`,
    }),
  } as unknown as Window
}

function article() {
  const output = document.createElement(`section`)
  const p = document.createElement(`p`)
  output.append(p)
  return { output, p }
}

describe(`parseCssColor`, () => {
  it(`认 rgb / rgba / color(srgb) / transparent，认不出来返回 null`, () => {
    expect(parseCssColor(`rgb(255, 254, 252)`)).toEqual({ r: 255, g: 254, b: 252, a: 1 })
    expect(parseCssColor(`rgba(0, 0, 0, 0.5)`)?.a).toBe(0.5)
    expect(parseCssColor(`color(srgb 1 0.5 0 / 0.25)`)).toEqual({ r: 255, g: 127.5, b: 0, a: 0.25 })
    expect(parseCssColor(`transparent`)?.a).toBe(0)
    expect(parseCssColor(`oklch(0.5 0.1 20)`)).toBeNull()
  })

  it(`亮度：白 1，黑 0`, () => {
    expect(luminance({ r: 255, g: 255, b: 255, a: 1 })).toBeCloseTo(1)
    expect(luminance({ r: 0, g: 0, b: 0, a: 1 })).toBe(0)
  })
})

describe(`judgePreviewNight：深色模式下预览的纸怎么处理`, () => {
  it(`深字的浅色主题：整篇反色`, () => {
    const { output, p } = article()
    const view = fakeView(new Map([[p, { color: `rgb(55, 55, 55)` }]]))
    expect(judgePreviewNight(output, view)).toBe(`invert`)
  })

  it(`浅字的深色主题：不反色，保留主题自己的深底`, () => {
    const { output, p } = article()
    const view = fakeView(new Map([[p, { color: `rgb(220, 240, 225)` }]]))
    expect(judgePreviewNight(output, view)).toBe(`native`)
  })

  it(`正文还没渲染出来：返回 null，保持上一次的样子`, () => {
    expect(judgePreviewNight(document.createElement(`section`), fakeView(new Map()))).toBeNull()
    expect(judgePreviewNight(null)).toBeNull()
  })
})

describe(`深色纸接到预览和外壳上`, () => {
  const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
  const frame = read(`apps/web/src/components/layout/DeviceFrame.vue`)

  it(`预览面板带上 data-night 和 --mobi-page`, () => {
    expect(editor).toContain(`usePreviewNight(`)
    expect(editor).toMatch(/class="workspace-panel preview-panel"[^>]*v-bind="previewNightAttrs"/)
  })

  it(`浅色主题反色：文章整体 invert，图片和视频再反一次还原`, () => {
    expect(editor).toMatch(/\[data-night='invert'\] :deep\(#output\),[^{]*\{\s*filter: invert\(1\) hue-rotate\(180deg\) contrast\(0\.75\)/)
    expect(editor).toMatch(/\[data-night='invert'\] :deep\(#output img\),[^{]*\{\s*filter: invert\(1\) hue-rotate\(180deg\);/)
  })

  it(`四种样式的纸统一是一种深灰，不跟主题变色；所有文章外面都描一圈明显的边`, () => {
    const composable = read(`apps/web/src/composables/usePreviewNight.ts`)
    expect(composable).toContain(`'--mobi-page': NIGHT_PAGE`)
    expect(editor).toMatch(/\[data-night\] :deep\(#output\),[^{]*\{\s*outline: 2px solid rgb\(255 255 255 \/ 55%\)/)
  })

  it(`普通纸、手机屏、电脑窗口都吃 --mobi-page，浅色模式下退回 --mobi-paper`, () => {
    expect(editor).toMatch(/\.device-plain\) \{[^}]*background: var\(--mobi-page, var\(--mobi-paper\)\)/)
    expect(frame.match(/background: var\(--mobi-page, var\(--mobi-paper\)\)/g)).toHaveLength(2)
  })

  it(`原来「深色下纸仍是浅色」的规则只在没有 data-night 时生效`, () => {
    expect(editor).toContain(`.dark .preview-panel:not([data-night]) :deep(#output-wrapper > .preview)`)
  })
})
