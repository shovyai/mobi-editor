import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { initRenderer, renderMarkdown } from '@mobi/core'
import { describe, expect, it } from 'vitest'
import { embeddedContentVisibility } from '@/utils/editor-content-visibility'
import { readImageCaption, renameImageCaption } from '@/utils/image-caption-edit'
import { buildWeChatClipboardPayload } from '@/utils/wechat-compat'

describe(`正文图片名称`, () => {
  it(`hTML 图片重命名与清空同样进入导出正文，保留原有尺寸与地址`, () => {
    const original = `<img src="https://example.com/a.png" alt="原名" width="120">`
    const renamed = renameImageCaption(original, `HTML 名称 & 内容`)
    expect(renamed).toContain(`width="120"`)
    expect(readImageCaption(renamed)).toBe(`HTML 名称 & 内容`)
    const renderer = initRenderer({ legend: `alt` })
    const html = renderMarkdown(renamed, renderer).html
    expect(new DOMParser().parseFromString(html, `text/html`).querySelector(`figcaption`)?.textContent).toBe(`HTML 名称 & 内容`)
    expect(renderMarkdown(renameImageCaption(renamed, ``), renderer).html).not.toContain(`<figcaption`)
  })
  it(`重命名保留地址、清空后不回退旧名，特殊字符作为文字显示`, () => {
    const original = `![原名](<https://example.com/photo.png?x=1> '旧说明')`
    const renamed = renameImageCaption(original, `新名 "引号" <标签> & 内容`)
    expect(renamed).toContain(`<https://example.com/photo.png?x=1>`)
    expect(readImageCaption(renamed)).toBe(`新名 "引号" <标签> & 内容`)
    const html = renderMarkdown(renamed, initRenderer({ legend: `alt` })).html
    const doc = new DOMParser().parseFromString(html, `text/html`)
    expect(doc.querySelector(`figcaption`)?.textContent).toBe(`新名 "引号" <标签> & 内容`)
    expect(buildWeChatClipboardPayload(doc.body).plainText).toContain(`新名 "引号" <标签> & 内容`)
    expect(doc.querySelector(`figcaption 标签`)).toBeNull()
    expect(readImageCaption(renameImageCaption(renamed, ``), `filename`)).toBe(``)
    const cleared = new DOMParser().parseFromString(renderMarkdown(renameImageCaption(renamed, ``), initRenderer({ legend: `filename` })).html, `text/html`)
    expect(buildWeChatClipboardPayload(cleared.body).html).not.toContain(`<figcaption`)
    expect(cleared.querySelector(`img`)?.getAttribute(`alt`)).toBe(`原名`)
  })
  it(`显式重命名与清空在文件名图注模式下也生效`, () => {
    const renderer = initRenderer({ legend: `filename` })
    const renamed = renderMarkdown(`![旧名称](https://example.com/original.png "新的名称")`, renderer).html
    expect(new DOMParser().parseFromString(renamed, `text/html`).querySelector(`figcaption`)?.textContent).toBe(`新的名称`)
    const cleared = renderMarkdown(`![旧名称](https://example.com/original.png "")`, renderer).html
    expect(new DOMParser().parseFromString(cleared, `text/html`).querySelector(`figcaption`)).toBeNull()
  })

  it(`图片缩略图旁始终提供名称编辑入口`, () => {
    const parent = document.createElement(`div`)
    document.body.append(parent)
    const doc = `![旧名称](https://example.com/original.png)\n后文`
    const view = new EditorView({ parent, state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions: [embeddedContentVisibility] }) })
    try {
      const button = parent.querySelector<HTMLButtonElement>(`.cm-image-caption-edit`)
      expect(button?.textContent).toContain(`旧名称`)
      expect(button?.getAttribute(`aria-label`)).toBe(`编辑图片名称：旧名称`)
    }
    finally {
      view.destroy()
      parent.remove()
    }
  })
})
