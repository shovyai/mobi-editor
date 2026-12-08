import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { initRenderer, postProcessHtml, renderMarkdown } from '@mobi/core'
import { wrapCSSWithScope } from '@mobi/core/theme/cssScopeWrapper'
import { generateCSSVariables } from '@mobi/core/theme/cssVariables'
import { getThemeInjector } from '@mobi/core/theme/themeInjector'
import { fontFamilyOptions } from '@mobi/shared/configs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { processClipboardContent } from '@/utils'
import { buildWeChatClipboardPayload } from '@/utils/wechat-compat'

vi.mock(`@/utils/file`, () => ({
  getMpUploadConfig: vi.fn(async () => null),
  hasMpUploadConfig: vi.fn(async () => false),
  uploadFileToMp: vi.fn(),
}))

vi.mock(`@/utils/storage`, () => ({
  store: {
    getJSON: vi.fn(async () => ({})),
    setJSON: vi.fn(async () => undefined),
  },
}))

afterEach(() => {
  getThemeInjector().remove()
  document.head.innerHTML = ``
  document.body.innerHTML = ``
})

describe(`swiss 主题复制字体调查`, () => {
  it.each(fontFamilyOptions)(`$label 字体随正文进入独立 HTML 片段`, async ({ value }) => {
    document.body.innerHTML = `<section id="output"></section>`
    // Vitest 不加载 CSS ?raw 内容，按生产注入顺序读取真实主题文件。
    const themeCss = (name: string) => readFileSync(resolve(`packages/shared/src/configs/theme-css/${name}.css`), `utf8`)
    getThemeInjector().inject([
      generateCSSVariables({ primaryColor: `#e2231a`, fontFamily: value, fontSize: `16px` }),
      themeCss(`base`),
      wrapCSSWithScope(themeCss(`skeleton`)),
      wrapCSSWithScope(themeCss(`swiss`)),
    ].join(`\n`))
    const renderer = initRenderer()
    const { html, readingTimeResult } = renderMarkdown(`# 标题\n\n中文正文 English **加粗**\n\n- 列表`, renderer)
    const output = document.getElementById(`output`)!
    output.innerHTML = postProcessHtml(html, readingTimeResult, renderer)
    await processClipboardContent(`#e2231a`)

    const { html: copiedHtml, plainText } = buildWeChatClipboardPayload(output)
    // 移除编辑器样式和 #output 容器，检验独立剪贴板片段携带的字体。
    getThemeInjector().remove()
    document.body.innerHTML = `<article id="pasted">${copiedHtml}</article>`
    const paragraph = document.querySelector(`#pasted p.p`)!
    const articleContainer = paragraph.closest<HTMLElement>(`section`)!
    const expected = document.createElement(`section`)
    expected.style.fontFamily = value
    expect(articleContainer.style.fontFamily).toBe(expected.style.fontFamily)
    expect(articleContainer.style.fontFamily).not.toContain(`var(`)
    expect(plainText).toContain(`中文正文 English 加粗`)
    expect(plainText).toContain(`列表`)
  })
})
