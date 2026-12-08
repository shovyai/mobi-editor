import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createThemeUndo } from '@/utils/theme-undo'
import { resolveWechatPreviewFrame, WECHAT_DESKTOP_ARTICLE_WIDTH } from '@/utils/wechat-preview'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)
const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)

/** 取样式里某条选择器的整块声明（选择器可以缩进在 @media 里，多行选择器每行同样缩进） */
function rule(source: string, selector: string) {
  const lines = selector.split(`\n`).map(line => `\\s*${line.trim().replace(/[.*+?^${}()|[\]\\]/g, `\\$&`)}`).join(`\\n`)
  return new RegExp(`\\n${lines} \\{([^}]*)\\}`).exec(source)?.[1] ?? ``
}

describe(`排版页预览：电脑按公众号电脑端的正文宽度排，普通是窄列`, () => {
  it(`宽度常量是 677（暂定，凭记忆，没有实测）`, () => {
    expect(WECHAT_DESKTOP_ARTICLE_WIDTH).toBe(677)
  })

  it(`排版页的电脑：677px、最大 100%、18px 边距`, () => {
    expect(resolveWechatPreviewFrame({ device: `desktop`, compactViewport: false, layoutStage: true })).toEqual({
      width: `677px`,
      maxWidth: `100%`,
      paddingLeft: `18px`,
      paddingRight: `18px`,
      boxSizing: `border-box`,
      border: `0`,
    })
  })

  it(`排版页的普通和电脑宽度不同：普通是 390 的窄列，和写页一致`, () => {
    const plain = resolveWechatPreviewFrame({ device: `plain`, compactViewport: false, layoutStage: true })
    const desktop = resolveWechatPreviewFrame({ device: `desktop`, compactViewport: false, layoutStage: true })
    expect(plain?.width).toBe(`390px`)
    expect(plain?.width).not.toBe(desktop?.width)
  })

  it(`排版页的手机是 430px；手机工作区（窄屏）仍是 100%`, () => {
    expect(resolveWechatPreviewFrame({ device: `mobile`, compactViewport: false, layoutStage: true })?.width).toBe(`430px`)
    expect(resolveWechatPreviewFrame({ device: `plain`, compactViewport: true, layoutStage: true })?.width).toBe(`100%`)
  })

  it(`写页的预览不受影响：普通 390px，电脑不限宽`, () => {
    expect(resolveWechatPreviewFrame({ device: `plain`, compactViewport: false })?.width).toBe(`390px`)
    expect(resolveWechatPreviewFrame({ device: `desktop`, compactViewport: false })).toBeUndefined()
  })

  it(`编辑器按步骤传 layoutStage`, () => {
    expect(editor).toMatch(/resolveWechatPreviewFrame\(\{[^}]*layoutStage: step\.value === `layout`/)
  })
})

describe(`换主题的撤销提示（不再是压在预览上的固定浮层）`, () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it(`show 记下换之前的主题和新主题的名字，4 秒后自动消失`, () => {
    const undo = createThemeUndo(() => {})
    undo.show(`default`, `奢刊衬线`)
    expect(undo.state.value).toEqual({ from: `default`, label: `奢刊衬线` })
    vi.advanceTimersByTime(3999)
    expect(undo.state.value).not.toBeNull()
    vi.advanceTimersByTime(2)
    expect(undo.state.value).toBeNull()
  })

  it(`连续换主题：计时重新开始，只留最近一次`, () => {
    const undo = createThemeUndo(() => {})
    undo.show(`default`, `A`)
    vi.advanceTimersByTime(3000)
    undo.show(`ink`, `B`)
    vi.advanceTimersByTime(3000)
    expect(undo.state.value).toEqual({ from: `ink`, label: `B` })
  })

  it(`undo 把主题换回去，并清掉提示和计时`, () => {
    const reverted: string[] = []
    const undo = createThemeUndo(from => reverted.push(from))
    undo.show(`default`, `A`)
    undo.undo()
    expect(reverted).toEqual([`default`])
    expect(undo.state.value).toBeNull()
    undo.undo()
    expect(reverted).toEqual([`default`])
  })

  it(`clear 清掉提示（离开排版页时用）`, () => {
    const undo = createThemeUndo(() => {})
    undo.show(`default`, `A`)
    undo.clear()
    expect(undo.state.value).toBeNull()
    vi.advanceTimersByTime(5000)
    expect(undo.state.value).toBeNull()
  })
})

describe(`预览头：撤销提示在左，设备切换在右，宽度跟着稿纸`, () => {
  it(`预览头里有撤销提示，只在排版页桌面渲染`, () => {
    expect(editor).toMatch(/v-if="step === 'layout' && !isMobile && themeUndo"[^>]*class="theme-undo-inline"|class="theme-undo-inline"[^>]*v-if="step === 'layout' && !isMobile && themeUndo"/)
  })

  it(`themeLibraryPage 只在手机渲染固定浮层，桌面不再 position: fixed 压在预览上`, () => {
    const page = read(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    expect(page).toMatch(/v-if="step === 'layout' && isMobile && themeUndo"/)
  })

  it(`预览头宽度：四种展示样式都铺满，不跟着手机外壳收窄，切换按钮位置固定`, () => {
    const head = rule(editor, `.is-layout .preview-panel .workspace-panel__header--compact`)
    // 左右分布来自写页和排版页共用的那条 .workspace-panel__header--compact 规则
    expect(rule(editor, `.is-write .workspace-panel__header--compact,\n.is-layout .workspace-panel__header--compact`)).toContain(`justify-content: space-between`)
    expect(head).toContain(`width: 100%`)
    expect(head).not.toContain(`transition: width`)
    expect(editor).not.toMatch(/\[data-device='mobile'\] \.workspace-panel__header--compact/)
  })

  it(`设备切换靠右、撤销提示靠左：切换条不再居中`, () => {
    expect(editor).not.toMatch(/\.is-layout \.workspace-panel__header--compact\.preview-head--center \{[^}]*justify-content: center/)
  })
})

describe(`排版页的稿纸：整块白纸铺满中间，上下缘和左右两栏对齐`, () => {
  it(`普通：稿纸是 --mobi-page（浅色模式下就是 --mobi-paper），面板圆角，环境阴影，没有 1px 外框`, () => {
    const css = rule(editor, `.is-layout :deep(.device-plain)`)
    expect(css).toContain(`border: 0`)
    expect(css).toContain(`border-radius: var(--mobi-radius-panel);`)
    expect(css).toContain(`background: var(--mobi-page, var(--mobi-paper))`)
    expect(css).toContain(`var(--mobi-elev-ambient)`)
    expect(css).toContain(`var(--mobi-paper-rim)`)
  })
})
