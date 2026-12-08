import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(resolve(__dirname, `..`, path), `utf8`)

describe(`写页只看原文预览，排版页才有主题和样式交互`, () => {
  const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)

  it(`写页预览用不带主题的 plain-preview，主题化的 #output 只在非写页显示`, () => {
    expect(editor).toContain(`class="plain-preview"`)
    expect(editor).toContain(`v-if="step === 'write'" class="plain-preview"`)
    expect(editor).toContain(`<section v-show="step !== 'write'" id="output"`)
    // 去掉编辑器专用提示、锚点和内联样式
    expect(editor).toContain(`toPlainPreviewHtml(output.value)`)
    expect(read(`apps/web/src/utils/plain-preview.ts`)).toContain(`[data-mobi-editor-only]`)
  })

  it(`原文预览里列表序号只画一份：渲染器已写入文字序号，原生 list-style 必须关掉`, () => {
    expect(editor).toMatch(/\.plain-preview :deep\(ul\),\s*\.plain-preview :deep\(ol\) \{[^}]*list-style: none/u)
    expect(editor).not.toMatch(/\.plain-preview :deep\((?:ul|ol)\) \{[^}]*list-style:\s*(?:decimal|disc)/u)
    // 文字序号悬挂在左侧留白里，换行后正文仍和第一行对齐
    expect(editor).toMatch(/\.plain-preview :deep\(\.listitem-marker\) \{[^}]*margin-left: -1\.5em/u)
  })

  it(`浮动板块条和删除块按钮只在排版页出现`, () => {
    expect(editor).toContain(`step === 'layout' && floatAnchor && showFloatingBlockBar`)
    expect(editor).toContain(`step === 'layout' && hoveredBlockAnchor`)
  })

  it(`手机和电脑预览都包在设备边框里，手机是 iPhone 15 Pro Max 的尺寸`, () => {
    const frame = read(`apps/web/src/components/layout/DeviceFrame.vue`)
    expect(editor).toContain(`<DeviceFrame :device="stageDevice"`)
    expect(frame).toContain(`data-device="iphone"`)
    expect(frame).toContain(`data-device="mac"`)
  })

  it(`写页插图默认插普通 Markdown 图片，套版式留给排版`, () => {
    const dialog = read(`apps/web/src/components/editor/ImageQuickInsertDialog.vue`)
    expect(dialog).toContain("const insertMode = ref(`plain`)")
  })
})

describe(`图片空间说明条只挂一份，在编辑器根上`, () => {
  it(`不再挂在顶栏账号入口里，也不再靠挂载计数去重；旧的同意弹窗已经删掉`, () => {
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor.match(/<ImageSpaceNotice /g)).toHaveLength(1)
    expect(editor).toContain(`<ImageSpaceNotice v-if="isAssetLibraryEnabled()" />`)
    expect(editor).not.toContain(`ImageSpaceHost`)
    expect(read(`apps/web/src/components/assets/AccountEntry.vue`)).not.toContain(`ImageSpaceNotice`)
    expect(existsSync(resolve(__dirname, `..`, `apps/web/src/components/assets/ImageSpaceHost.vue`))).toBe(false)
    const service = read(`apps/web/src/services/api/image-space.ts`)
    expect(service).not.toContain(`hostHolders`)
    expect(service).not.toContain(`consentAsking`)
  })

  it(`说明条挂在各步骤共用的位置：顶栏之后、主体之前，不在会被收起的写作区里`, () => {
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    const header = editor.indexOf(`<AppHeader`)
    const notice = editor.indexOf(`<ImageSpaceNotice`)
    const main = editor.indexOf(`<main v-show=`)
    expect(header).toBeGreaterThan(-1)
    expect(notice).toBeGreaterThan(header)
    expect(notice).toBeLessThan(main)
  })
})
