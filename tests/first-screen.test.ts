import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`第一屏与默认稿`, () => {
  it(`打开不再弹出工作区引导，也没有简洁 / 专业`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
    const ui = readSource(`apps/web/src/stores/ui.ts`)

    expect(editor).not.toContain(`WorkspaceModeGuide`)
    expect(header).not.toContain(`简洁`)
    expect(header).not.toContain(`专业`)
    expect(ui).toContain(`discardLegacyWorkspaceMode`)
    expect(ui).toContain(`const isMobileWorkspace = computed(() => isMobile.value)`)
  })

  it(`默认首篇不再叫内容1，新稿标题可回落到未命名`, () => {
    const source = readSource(`apps/web/src/stores/post.ts`)

    expect(source).not.toContain(`内容1`)
    expect(source).toContain(`未命名`)
  })

  it(`默认稿是短公众号，并使用本地示例封面`, () => {
    const source = readSource(`apps/web/src/assets/example/markdown.md`)

    expect(source).not.toContain(`探索 Markdown 的奇妙世界`)
    expect(source).toContain(`./sample-cover.png`)
    expect(source).not.toContain(`左边是源文，右边是预览`)
    expect(source).not.toContain(`logo.svg`)
    const cover = resolve(process.cwd(), `apps/web/public/sample-cover.png`)
    expect(readFileSync(cover).subarray(1, 4).toString()).toBe(`PNG`)
    expect(statSync(cover).size).toBeLessThanOrEqual(60 * 1024)
  })

  it(`原语法课全文仍保留在帮助资源里`, () => {
    const source = readSource(`apps/web/src/assets/example/markdown-guide.md`)

    expect(source).toContain(`探索 Markdown 的奇妙世界`)
  })

  it(`帮助菜单能打开 Markdown 语法课`, () => {
    const source = readSource(`apps/web/src/components/editor/editor-header/HelpDropdown.vue`)

    expect(source).toContain(`Markdown 语法课`)
  })

  it(`网页不再露出桌面下载入口或桌面更新弹窗`, () => {
    const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
    const help = readSource(`apps/web/src/components/editor/editor-header/HelpDropdown.vue`)
    const about = readSource(`apps/web/src/components/editor/editor-header/AboutDialog.vue`)
    const app = readSource(`apps/web/src/App.vue`)
    const componentTypes = readSource(`apps/web/components.d.ts`)

    expect(header).not.toContain(`下载桌面版`)
    expect(header).not.toContain(`download-entry`)
    expect(header).not.toContain(`isDesktopApp`)
    expect(help).not.toContain(`下载桌面版`)
    expect(about).not.toContain(`下载桌面版`)
    expect(about).toContain(`开源仓库`)
    expect(about).toContain(`https://github.com/shovyai/mobi-editor`)
    expect(app).not.toContain(`DesktopUpdateDialog`)
    expect(componentTypes).not.toContain(`DesktopUpdateDialog`)
  })

  it(`存稿写入失败会用 toast 告诉用户`, () => {
    const source = readSource(`apps/web/src/utils/storage.ts`)

    expect(source).toContain(`toast.error`)
    expect(source).toContain(`notifyStorageWriteFailure`)
  })
})
