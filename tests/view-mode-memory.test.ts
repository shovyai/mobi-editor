import { describe, expect, it } from 'vitest'
import { collapseSplitForNarrow, resolveViewModeForWidth, SPLIT_MIN_WIDTH } from '@/utils/view-mode-memory'

describe(`窗口宽度与预览收起`, () => {
  it(`双屏断点是 1024`, () => {
    expect(SPLIT_MIN_WIDTH).toBe(1024)
  })

  it(`从宽屏缩到窄屏：双屏自动收成纯编辑，并记下是被窗口收的`, () => {
    expect(resolveViewModeForWidth({ mode: `split`, autoCollapsed: false }, 700, 1440))
      .toEqual({ mode: `edit`, autoCollapsed: true })
  })

  it(`一打开就是窄屏：同样自动收起并记下`, () => {
    expect(resolveViewModeForWidth({ mode: `split`, autoCollapsed: false }, 800, null))
      .toEqual({ mode: `edit`, autoCollapsed: true })
  })

  it(`窄屏里用户自己又展开了双屏：窗口继续变窄不再替用户收`, () => {
    expect(resolveViewModeForWidth({ mode: `split`, autoCollapsed: false }, 700, 900))
      .toEqual({ mode: `split`, autoCollapsed: false })
  })

  it(`被窗口收起之后拉宽：恢复双屏`, () => {
    expect(resolveViewModeForWidth({ mode: `edit`, autoCollapsed: true }, 1440, 700))
      .toEqual({ mode: `split`, autoCollapsed: false })
  })

  it(`刚好到 1024 就恢复`, () => {
    expect(resolveViewModeForWidth({ mode: `edit`, autoCollapsed: true }, SPLIT_MIN_WIDTH, 700))
      .toEqual({ mode: `split`, autoCollapsed: false })
  })

  it(`还没到 1024 不恢复`, () => {
    expect(resolveViewModeForWidth({ mode: `edit`, autoCollapsed: true }, 1023, 700))
      .toEqual({ mode: `edit`, autoCollapsed: true })
  })

  it(`用户自己收起的纯编辑：拉宽不替用户展开`, () => {
    expect(resolveViewModeForWidth({ mode: `edit`, autoCollapsed: false }, 1440, 700))
      .toEqual({ mode: `edit`, autoCollapsed: false })
  })

  it(`被窗口收起后用户已经改成别的模式：拉宽只清掉记号，不改模式`, () => {
    expect(resolveViewModeForWidth({ mode: `preview`, autoCollapsed: true }, 1440, 700))
      .toEqual({ mode: `preview`, autoCollapsed: false })
  })

  it(`宽度读到 0（窗口还没量出来）：什么都不动`, () => {
    expect(resolveViewModeForWidth({ mode: `edit`, autoCollapsed: true }, 0, 1440))
      .toEqual({ mode: `edit`, autoCollapsed: true })
  })

  it(`手机断点用的收起：双屏收成纯编辑并记号，其他模式原样`, () => {
    expect(collapseSplitForNarrow({ mode: `split`, autoCollapsed: false }))
      .toEqual({ mode: `edit`, autoCollapsed: true })
    expect(collapseSplitForNarrow({ mode: `preview`, autoCollapsed: false }))
      .toEqual({ mode: `preview`, autoCollapsed: false })
    expect(collapseSplitForNarrow({ mode: `edit`, autoCollapsed: false }))
      .toEqual({ mode: `edit`, autoCollapsed: false })
  })
})
