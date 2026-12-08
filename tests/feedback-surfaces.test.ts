import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`提示气泡不盖住步骤导航`, () => {
  it(`气泡下移到 56px 的顶栏之下，手机端也留出顶栏高度`, () => {
    const app = readSource(`apps/web/src/App.vue`)
    const toaster = /<Toaster[\s\S]*?\/>/.exec(app)?.[0] ?? ``

    expect(toaster).toContain(`position="top-center"`)
    expect(toaster).toMatch(/:?offset=/)
    expect(toaster).toMatch(/:?mobile-?[oO]ffset=/)
  })
})

describe(`顶栏「图片可能丢失」可以点`, () => {
  const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
  const chip = /<button[^>]*lost-image-chip[\s\S]*?<\/button>/.exec(header)?.[0] ?? ``

  it(`是按钮，点了去处理图片，而不是只剩 tooltip`, () => {
    expect(chip).not.toBe(``)
    expect(chip).toContain(`@click`)
    expect(chip).toContain(`:aria-label="lostImageHint"`)
    expect(chip).toContain(`:title="lostImageHint"`)
  })

  it(`窄一点的窗口也能看到图标，只有文字随宽度隐藏`, () => {
    expect(/<button[^>]*>/.exec(chip)?.[0]).not.toContain(`hidden`)
    expect(chip).toMatch(/<span[^>]*class="[^"]*hidden[^"]*xl:inline/)
  })

  it(`有图片空间时去「素材」，没有时打开图床设置`, () => {
    expect(header).toContain(`function handleLostImageClick`)
    expect(header).toMatch(/assetLibraryEnabled[\s\S]{0,200}openAssetsPage[\s\S]{0,200}toggleShowUploadImgDialog\(true\)/)
  })
})

describe(`预览收起要能恢复`, () => {
  it(`编辑器按宽度解析预览模式，不再自己写死「窄就收」`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)

    expect(editor).toContain(`resolveViewModeForWidth`)
    expect(editor).not.toMatch(/\(previous == null \|\| previous >= 1024\) && viewMode\.value === `split`/)
  })

  it(`手机断点也记下「是窗口收的」`, () => {
    const ui = readSource(`apps/web/src/stores/ui.ts`)

    expect(ui).toContain(`collapseSplitForNarrow`)
    expect(ui).toContain(`viewModeAutoCollapsed`)
  })

  it(`用户主动操作（收起按钮、Cmd+\\、展开按钮）会清掉「窗口收的」记号`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    const ui = readSource(`apps/web/src/stores/ui.ts`)

    expect(ui).toContain(`setViewModeByUser`)
    expect(editor).toMatch(/class="preview-collapse"[^>]*setViewModeByUser\(`?'?edit/)
    expect(editor).toMatch(/class="write-chip"[^>]*setViewModeByUser\(`?'?split/)
    expect(editor).toMatch(/setViewModeByUser\(viewMode\.value === `edit` \? `split` : `edit`\)/)
  })
})

describe(`复制失败不露英文原文`, () => {
  it(`复制链路上的错误提示都经过 describeCopyError`, () => {
    const source = readSource(`apps/web/src/composables/useEditorCopyActions.ts`)

    expect(source).toContain(`describeCopyError`)
    expect(source).not.toMatch(/toast\.error\(`复制失败。\$\{normalizeErrorMessage\(error\)\}`/)
    expect(source).not.toMatch(/toast\.error\(`处理 HTML 失败。\$\{normalizeErrorMessage\(error\)\}`/)
  })

  it(`原始报错仍然带进反馈入口，方便排查`, () => {
    const source = readSource(`apps/web/src/composables/useEditorCopyActions.ts`)

    expect(source).toMatch(/seed: `复制时出错（\$\{kind\}）：\$\{normalizeErrorMessage\(error\)\}`/)
  })
})

describe(`「已复制」印章只在真正复制成功后出现`, () => {
  it(`复制流程提供 onSuccess，只在写入剪贴板成功后调用`, () => {
    const source = readSource(`apps/web/src/composables/useEditorCopyActions.ts`)

    expect(source).toMatch(/onSuccess\?: \(\) => void/)
    const write = source.indexOf(`await reservation.done`)
    const success = source.indexOf('copyStage(`success`)', write)
    const onSuccess = source.indexOf(`options.onSuccess?.()`)
    expect(write).toBeGreaterThan(0)
    expect(success).toBeGreaterThan(write)
    expect(onSuccess).toBeGreaterThan(success)
    expect(source.slice(source.indexOf(`reservation?.cancel(error)\n      copyStage`))).not.toContain(`onSuccess`)
  })

  it(`发布页用 onSuccess 盖印章，不再挂在流程结束 onEnd 上（失败也会走 onEnd）`, () => {
    const view = readSource(`apps/web/src/views/PublishView.vue`)
    const options = /useEditorCopyActions\(\{[\s\S]*?\n\}\)/.exec(view)?.[0] ?? ``

    expect(options).toMatch(/onSuccess:\s*\(\)\s*=>\s*\{[\s\S]*copySeal\.value = true/)
    // onEnd 成功失败都会走，只能用来收尾按钮状态，不能碰印章
    const onEnd = /onEnd: [^\n]*/.exec(options)?.[0] ?? ``
    expect(onEnd).not.toContain(`copySeal`)
  })
})
