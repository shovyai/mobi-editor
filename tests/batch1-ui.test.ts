import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  applyPreviewBlockPickHint,
  isBuiltInPreviewExample,
  PREVIEW_BLOCK_PICK_HINT,
} from '@/utils/preview-text'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`第 1 批界面修复`, () => {
  it(`自定义主色后出现「跟随主题」，仍可取任意颜色`, () => {
    const panel = readSource(`apps/web/src/components/layout/LayoutStylePanel.vue`)
    expect(panel).toContain(`v-if="!isPrimaryColorFollowingTheme"`)
    expect(panel).toContain(`followThemePrimaryColor()`)
    expect(panel).toContain(`<PickColors`)
  })

  it(`选取提示只框第一个块，其余块只保留悬停目标`, () => {
    document.body.innerHTML = `
      <section id="output">
        <h2 data-src-kind="heading" data-src-ordinal="0">第一节</h2>
        <p data-src-kind="paragraph" data-src-ordinal="0">正文</p>
        <blockquote data-src-kind="blockquote" data-src-ordinal="0">引用</blockquote>
      </section>
    `
    const output = document.querySelector<HTMLElement>(`#output`)!
    applyPreviewBlockPickHint(output, true)

    expect(output.querySelectorAll(`.preview-block-pick-hint`)).toHaveLength(1)
    expect(output.querySelectorAll(`.preview-block-pick-target`)).toHaveLength(3)
    expect(output.querySelectorAll(`[data-mobi-editor-only="block-pick-hint"]`)).toHaveLength(1)
    expect(output.querySelector(`.preview-block-pick-hint-label`)?.textContent).toBe(PREVIEW_BLOCK_PICK_HINT)
  })

  it(`选取提示只在内置示例正文上启用`, () => {
    expect(isBuiltInPreviewExample(`示例`, `示例`)).toBe(true)
    expect(isBuiltInPreviewExample(`用户改过`, `示例`)).toBe(false)

    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toContain(`PREVIEW_BLOCK_PICK_HINT_TIMEOUT_MS`)
    expect(editor).toContain(`@scroll.passive="dismissPreviewBlockPickHint"`)
    expect(editor).toContain(`isBuiltInPreviewExample`)
    expect(editor).toMatch(/function startCopy\(\) \{[\s\S]*dismissPreviewBlockPickHint\(\)[\s\S]*backLight\.value = true/)
  })

  it(`顶栏单行紧凑并为账号功能留零宽插槽`, () => {
    const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
    const menu = readSource(`apps/web/src/components/shell/MoreMenu.vue`)
    expect(header).not.toContain(`flex flex-wrap items-center justify-between`)
    expect(menu).toContain(`aria-label="更多"`)
    expect(header).toContain(`data-header-account`)
    expect(header).toContain(`<slot name="account" />`)
    expect(readSource(`apps/web/src/views/PublishView.vue`)).toContain(`复制到公众号`)
    expect(header).toContain(`src="/logo.svg"`)
  })

  it(`图标按钮有无障碍名称，主题/组件切换公开按下状态`, () => {
    // Footer.vue、LibraryRail.vue 已删（无人引用的死组件，HEAD 之前也只有自动生成的
    // components.d.ts 和测试本身引用过，没有任何模板真正渲染过它们）。
    // 深浅模式按钮现在在顶栏右侧（HeaderUtilities.vue）；库侧栏那 7 个入口按钮的「按下状态」
    // 职责拆给了排版页左栏的「主题/组件」切换（LayoutLeftSwitch）和组件库的「板块/图排版」切换（ComponentKindSwitch）
    const header = readSource(`apps/web/src/components/shell/HeaderUtilities.vue`)
    const leftSwitch = readSource(`apps/web/src/components/library/LayoutLeftSwitch.vue`)
    const kindSwitch = readSource(`apps/web/src/components/library/ComponentKindSwitch.vue`)
    expect(header).toContain(`:aria-label="isDark ? '切换到浅色' : '切换到深色'"`)
    expect(leftSwitch.match(/:aria-pressed=/g)).toHaveLength(2)
    expect(kindSwitch.match(/:aria-pressed=/g)).toHaveLength(1)
  })
})
