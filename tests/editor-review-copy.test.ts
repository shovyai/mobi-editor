import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { countDraftCharacters } from '@/utils/draft-statistics'
import { editorErrorMessage } from '@/utils/editor-error-message'
import { fontSizeOptions } from '../packages/shared/src/configs/style'

const source = (path: string) => readFileSync(resolve(path), `utf8`)

describe(`第7批编辑提示`, () => {
  it(`启动页有中文恢复操作和分享元数据`, () => {
    const doc = new DOMParser().parseFromString(source(`apps/web/index.html`), `text/html`)
    expect(doc.querySelector(`noscript`)?.textContent).toContain(`请开启浏览器`)
    expect(doc.querySelector(`#app-splash-reload`)?.textContent).toBe(`刷新`)
    expect(doc.querySelector(`#app-splash-timeout a`)?.textContent).toBe(`反馈`)
    expect(doc.querySelector(`#app-splash-timeout`)?.textContent).not.toContain(`F12`)
    for (const key of [`title`, `description`])
      expect(doc.querySelector(`meta[property="og:${key}"]`)?.getAttribute(`content`)).toBeTruthy()
    expect(doc.querySelector(`meta[property="og:image"]`)).toBeNull()
    const png = readFileSync(resolve(`apps/web/public/social-preview.png`))
    expect(png.subarray(1, 4).toString()).toBe(`PNG`)
    expect(png.readUInt32BE(16)).toBe(1200)
    expect(png.readUInt32BE(20)).toBe(630)
  })
  it(`字号先推荐后列出小字号，旧值仍可读取`, () => {
    const values = fontSizeOptions.map(item => item.value)
    expect(values.slice(-4)).toEqual([`8px`, `9px`, `10px`, `11px`])
    expect(fontSizeOptions.slice(-4).every(item => item.label.includes(`不推荐（手机上太小）`))).toBe(true)
    expect(values).toHaveLength(13)
  })
  it(`正文 Unicode 统计统一且排除空白和图片源码`, () => {
    expect(countDraftCharacters(`# 你好\n\n😀 a\n\n![图](https://example.test/a.png)`)).toBe(5)
    const example = source(`apps/web/src/assets/example/markdown.md`)
    expect(countDraftCharacters(example)).toBeGreaterThan(0)
    for (const path of [`apps/web/src/stores/render.ts`, `apps/web/src/views/CodemirrorEditor.vue`])
      expect(source(path)).toContain(`countDraftCharacters(`)
    expect(source(`apps/web/src/views/CodemirrorEditor.vue`)).not.toContain(`<Footer`)
    expect(source(`apps/web/src/components/shell/AppHeader.vue`)).not.toContain(`光标：第`)
  })
  it(`旧图床配置占位符统一，重复风险提示已去掉`, () => {
    const text = source(`apps/web/src/components/editor/UploadImgDialog.vue`)
    expect(text).not.toContain(`asdasd`)
    expect(text).not.toContain(`placeholder="如:`)
    expect(text.match(/\{\{ secretRiskHint \}\}/g)).toHaveLength(1)
  })
  it(`错误说明原因和下一步，不建议刷新`, () => {
    const cases = [`NotAllowedError`, `NotFoundError`, `QuotaExceededError`, `Error`].map((name) => {
      const error = new Error(`technical detail`); error.name = name
      return editorErrorMessage(`读取文件`, error)
    })
    expect(cases).toMatchInlineSnapshot(`
      [
        "读取文件未完成：浏览器没有授权。请重新选择文件或文件夹，并允许访问。",
        "读取文件未完成：文件可能已移动或删除。请重新选择现有文件。",
        "读取文件未完成：存储空间不足。请先导出稿子，再清理空间后重试。",
        "读取文件未完成。请检查文件是否可访问、网络是否连接，再重试；仍失败可通过“反馈”联系我们。",
      ]
    `)
    expect(source(`apps/web/src/composables/useEditorCopyActions.ts`)).not.toContain(`请刷新页面后重试`)
  })
  it(`四处破坏性正文操作通过应用确认框`, () => {
    for (const path of [`apps/web/src/components/editor/EditorContextMenu.vue`, `apps/web/src/components/editor/TemplateDialog.vue`, `apps/web/src/composables/useMarkdownImportActions.ts`]) {
      expect(source(path)).not.toContain(`window.confirm`)
      expect(source(path)).toContain(`changeContent(`)
    }
    expect(source(`apps/web/src/components/editor/ContentChangeConfirmDialog.vue`)).toContain(`<AlertDialog`)
  })
})
