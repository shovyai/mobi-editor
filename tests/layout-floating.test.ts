import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LAYOUT_GAP_PX, LAYOUT_PAD_PX, layoutRailPercents, layoutRailSpecs } from '@/utils/workspace-layout'

const editor = readFileSync(resolve(process.cwd(), `apps/web/src/views/CodemirrorEditor.vue`), `utf8`)

/** 取 CodemirrorEditor.vue 样式里某条选择器的整块声明（选择器可以缩进在 @media 里，多行选择器每行同样缩进） */
function rule(selector: string) {
  const lines = selector.split(`\n`).map(line => `\\s*${line.trim().replace(/[.*+?^${}()|[\]\\]/g, `\\$&`)}`).join(`\\n`)
  const match = new RegExp(`\\n${lines} \\{([^}]*)\\}`).exec(editor)
  return match?.[1] ?? ``
}

describe(`排版页左右栏按公式取宽，扣掉 16px 外边距和栏间 16px 间隙`, () => {
  it(`外边距和间隙都是 16`, () => {
    expect([LAYOUT_PAD_PX, LAYOUT_GAP_PX]).toEqual([16, 16])
  })

  it(`实际像素宽度和 layoutRailSpecs 的目标值差不超过 1px`, () => {
    for (const width of [1024, 1280, 1366, 1440, 1536, 1680, 1920, 2400, 2560, 3840]) {
      const { left, right } = layoutRailSpecs(width)
      const sizes = layoutRailPercents(width)
      const outerFree = width - LAYOUT_PAD_PX * 2 - LAYOUT_GAP_PX
      const leftPx = (sizes.left.default / 100) * outerFree
      const innerFree = outerFree - leftPx - LAYOUT_GAP_PX
      const rightPx = (sizes.right.default / 100) * innerFree
      expect(Math.abs(leftPx - left.target), `${width} 左栏`).toBeLessThan(1)
      expect(Math.abs(rightPx - right.target), `${width} 右栏`).toBeLessThan(1)
    }
  })

  it(`三个值保持 min <= default <= max`, () => {
    for (const width of [1024, 1366, 1536, 1920, 2560]) {
      const { left, right } = layoutRailPercents(width)
      for (const sizes of [left, right]) {
        expect(sizes.min).toBeLessThanOrEqual(sizes.default)
        expect(sizes.default).toBeLessThanOrEqual(sizes.max)
      }
    }
  })

  it(`还没量到宽度时退回默认值`, () => {
    expect(layoutRailPercents(0).left).toEqual({ default: 24, min: 20, max: 50 })
  })
})

describe(`排版页的浮起面板样式`, () => {
  it(`画布用 --mobi-desk，四周留 16px（顶栏下方 8px）`, () => {
    const css = rule(`.is-layout`)
    expect(css).toContain(`background: var(--mobi-desk)`)
    expect(css).toContain(`padding: 8px 16px 16px`)
  })

  it(`左右栏是 24px 圆角、环境阴影的卡片，没有分隔线`, () => {
    const css = rule(`.is-layout :deep(.library-column--flat),\n.is-layout :deep(.layout-style)`)
    expect(css).toContain(`border-radius: var(--mobi-radius-panel)`)
    expect(css).toContain(`box-shadow: var(--mobi-elev-ambient)`)
    expect(css).toContain(`background: var(--mobi-surface)`)
    expect(css).toMatch(/border(?:-right)?: 0/)
  })

  it(`栏间手柄是 16px 宽的透明间隙，仍然可以拖`, () => {
    const css = rule(`.is-layout :deep([id^='reka-splitter-resize-handle-'])`)
    expect(css).toContain(`width: 16px`)
    expect(css).toContain(`background: transparent`)
    expect(css).toContain(`cursor: col-resize`)
  })

  it(`分栏容器的 overflow 改成可见，阴影才不会被切掉`, () => {
    const css = rule(`.is-layout :deep([data-panel-group]),\n.is-layout :deep(#library-rail),\n.is-layout :deep(#workspace-main),\n.is-layout :deep(#preview-panel),\n.is-layout :deep(#style-rail)`)
    expect(css).toContain(`overflow: visible !important`)
    // overflow 不是 hidden 以后，flex 子项的最小宽度退回内容宽度，分类标签会把栏撑宽，必须把下限写回 0
    expect(css).toContain(`min-width: 0`)
  })
})
