import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { markPreviewImages } from '@/services/images/preview-marks'
import { captureClipboardHtml } from '@/services/wechat-draft/capture'
import { getHtmlContent, processClipboardContent, stripEditorOnlyAttributes } from '@/utils'
import { createWeChatClipboardBlobs } from '@/utils/wechat-compat'

// 模拟「复制进行中，转存状态变了，预览又被打上角标」：在复制流程里的异步环节插一脚
const hooks = vi.hoisted(() => ({ duringUpload: undefined as undefined | (() => void) }))

vi.mock(`@/utils/file`, () => ({
  getMpUploadConfig: vi.fn(async () => null),
  hasMpUploadConfig: vi.fn(async () => {
    hooks.duringUpload?.()
    return false
  }),
  uploadFileToMp: vi.fn(),
}))

vi.mock(`@/utils/storage`, () => ({
  store: {
    getJSON: vi.fn(async () => ({})),
    setJSON: vi.fn(async () => undefined),
  },
}))

function installOutput(html: string) {
  document.head.innerHTML = `<style id="md-theme">#output { --md-primary-color:#1e6bb8; }</style>`
  document.body.innerHTML = `<section id="output">${html}</section>`
  return document.querySelector<HTMLElement>(`#output`)!
}

const MARKED = `<p>正文</p><img src="https://a.com/1.png" data-mobi-transfer="failed"><img src="https://a.com/2.png" data-mobi-transfer="pending">`

beforeEach(() => {
  hooks.duringUpload = undefined
})

afterEach(() => {
  document.head.innerHTML = ``
  document.body.innerHTML = ``
})

describe(`预览角标`, () => {
  it(`按状态给 img 打 data-mobi-transfer，已存好的去掉`, () => {
    const root = document.createElement(`section`)
    root.innerHTML = `<img src="https://a.com/1.png"><img src="https://a.com/2.png"><img src="https://a.com/3.png" data-mobi-transfer="pending">`
    markPreviewImages(root, url => ({ 'https://a.com/1.png': `running`, 'https://a.com/2.png': `failed`, 'https://a.com/3.png': `done` } as Record<string, string>)[url])
    const marks = [...root.querySelectorAll(`img`)].map(img => img.getAttribute(`data-mobi-transfer`))
    expect(marks).toEqual([`pending`, `failed`, null])
  })

  it(`队列里没有的地址不打标，已有的标会被去掉`, () => {
    const root = document.createElement(`section`)
    root.innerHTML = `<img src="https://a.com/1.png" data-mobi-transfer="failed"><img src="https://a.com/2.png"><img>`
    markPreviewImages(root, () => undefined)
    expect(root.querySelectorAll(`[data-mobi-transfer]`)).toHaveLength(0)
  })

  it(`复制前剥掉 data-mobi-transfer`, () => {
    const root = document.createElement(`section`)
    root.innerHTML = `<img src="x" data-mobi-transfer="failed">`
    stripEditorOnlyAttributes(root)
    expect(root.innerHTML).toBe(`<img src="x">`)
  })

  it(`剥离时仍会去掉预览定位属性`, () => {
    const root = document.createElement(`section`)
    root.innerHTML = `<p data-src-kind="paragraph" data-src-ordinal="2">字</p>`
    stripEditorOnlyAttributes(root)
    expect(root.innerHTML).toBe(`<p>字</p>`)
  })
})

describe(`复制出口：公众号剪贴板`, () => {
  it(`processClipboardContent 之后 #output 里没有角标属性`, async () => {
    const root = installOutput(MARKED)
    await processClipboardContent(`#1e6bb8`)
    expect(root.innerHTML).not.toContain(`data-mobi-transfer`)
    expect(root.querySelectorAll(`img`)).toHaveLength(2)
  })

  it(`写进剪贴板的 text/html 里没有角标属性`, async () => {
    const root = installOutput(MARKED)
    await processClipboardContent(`#1e6bb8`)
    const html = await createWeChatClipboardBlobs(root)[`text/html`].text()
    expect(html).not.toContain(`data-mobi-transfer`)
    expect(html).toContain(`https://a.com/1.png`)
  })

  it(`整理完到写剪贴板之间又被打上角标，text/html 里仍然没有`, async () => {
    const root = installOutput(MARKED)
    await processClipboardContent(`#1e6bb8`)
    root.querySelectorAll(`img`).forEach(img => img.setAttribute(`data-mobi-transfer`, `failed`))
    const html = await createWeChatClipboardBlobs(root)[`text/html`].text()
    expect(html).not.toContain(`data-mobi-transfer`)
  })

  it(`复制处理中途又被打上角标，最终产物里仍然没有`, async () => {
    const root = installOutput(MARKED)
    hooks.duringUpload = () => {
      root.querySelectorAll(`img`).forEach(img => img.setAttribute(`data-mobi-transfer`, `failed`))
    }
    await processClipboardContent(`#1e6bb8`)
    expect(root.innerHTML).not.toContain(`data-mobi-transfer`)
  })
})

describe(`复制出口：推送公众号草稿`, () => {
  it(`captureClipboardHtml 取到的 HTML 里没有角标属性，预览随后原样还原`, async () => {
    installOutput(MARKED)
    const html = await captureClipboardHtml({
      processClipboardContent,
      primaryColor: `#1e6bb8`,
      readPayload: output => output.innerHTML,
      restoreHtml: MARKED,
    })
    expect(html).not.toContain(`data-mobi-transfer`)
    expect(document.getElementById(`output`)!.innerHTML).toBe(MARKED)
  })
})

describe(`复制出口：导出与带样式 HTML`, () => {
  it(`getHtmlContent 取出的 HTML 里没有角标属性（导出 HTML、导出 PDF、复制带样式 HTML 共用）`, () => {
    installOutput(MARKED)
    expect(getHtmlContent()).not.toContain(`data-mobi-transfer`)
    expect(getHtmlContent()).toContain(`https://a.com/2.png`)
  })

  it(`getHtmlContent 不改动预览本身，预览上的角标保留`, () => {
    const root = installOutput(MARKED)
    getHtmlContent()
    expect(root.querySelectorAll(`[data-mobi-transfer]`)).toHaveLength(2)
  })
})
