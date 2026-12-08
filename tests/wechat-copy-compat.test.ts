import { initRenderer, postProcessHtml, renderMarkdown } from '@mobi/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildPublishChecks } from '@/components/publish/publish-checks'
import { processClipboardContent } from '@/utils'
import { blockCategories, convertBlocksForWeChat, getBlockPreset } from '@/utils/blocks/registry'
import {
  buildWeChatClipboardPayload,
  createWeChatClipboardBlobs,
  materializeWeChatDecorations,
} from '@/utils/wechat-compat'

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

function installClipboardFixture(html: string, css: string) {
  document.head.innerHTML = `<style id="md-theme">${css}</style>`
  document.body.innerHTML = `<section id="output">${html}</section>`
  return document.querySelector<HTMLElement>(`#output`)!
}

function mixedMeasuredHosts(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(`p, div, section, h1, h2, h3, h4, h5, h6, li, td, a`)).filter((host) => {
    if (host.closest(`svg, code`))
      return false
    const nodes = Array.from(host.childNodes)
    return nodes.some(node => node.nodeType === Node.ELEMENT_NODE)
      && nodes.some(node => node.nodeType === Node.TEXT_NODE && /[^\t\n\r ]/.test(node.textContent || ``))
  })
}

afterEach(() => {
  document.head.innerHTML = ``
  document.body.innerHTML = ``
})

describe(`公众号复制兼容`, () => {
  it.each([false, true])(`正文外链及文末引用（引用：%s）`, async (citeStatus) => {
    const href = `https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents`
    const renderer = initRenderer({ citeStatus })
    const { html, readingTime } = renderMarkdown(`[a社](${href})`, renderer)
    const previewHtml = postProcessHtml(html, readingTime, renderer)
    const output = installClipboardFixture(previewHtml, ``)
    const checks = buildPublishChecks({ title: `稿名`, html: previewHtml, themeLabel: `` })

    await processClipboardContent(`#1e6bb8`)
    const payload = buildWeChatClipboardPayload(output)
    const pasted = new DOMParser().parseFromString(payload.html, `text/html`)
    expect(pasted.querySelector(`a`)?.getAttribute(`href`)).toBe(href)
    expect(pasted.querySelector(`a`)?.textContent).toContain(`a社`)
    expect(pasted.body.textContent?.includes(href)).toBe(citeStatus)
    expect(checks.some(item => item.id === `external-links` && !item.ok)).toBe(!citeStatus)
  })

  it.each([
    [`保留默认副标题`, `用一句短句交代这一节的重点`],
    [`不回填已删除副标题`, ``],
    [`保留用户副标题`, `用户自己的章节说明`],
  ])(`几何坐标%s`, (_name, subtitle) => {
    const preset = getBlockPreset(`heading-geometry-dots`)!
    const category = blockCategories.find(item => item.id === `heading`)!
    const root = installClipboardFixture(category.build(preset, {
      ...category.createDefaultState(preset),
      subtitle,
    }), ``)

    convertBlocksForWeChat(root)
    const payload = buildWeChatClipboardPayload(root)

    expect(payload.html.includes(`用一句短句交代这一节的重点`)).toBe(subtitle === `用一句短句交代这一节的重点`)
    expect(payload.plainText.includes(`用一句短句交代这一节的重点`)).toBe(subtitle === `用一句短句交代这一节的重点`)
    if (subtitle) {
      expect(payload.html).toContain(subtitle)
      expect(payload.plainText).toContain(subtitle)
    }
  })

  it.each([
    [`内置标题预设`, `#output h1::before { content:""; display:block; width:42px; height:4px; margin-bottom:8px; background:#c2352b; }`],
    [`用户自定义主题`, `#output h1::before { content:""; position:absolute; top:0; left:0; width:15px; height:15px; background:var(--md-primary-color); transform:rotate(45deg); }`],
  ])(`%s 的伪元素会进入真实复制 HTML`, async (_name, css) => {
    const output = installClipboardFixture(
      `<h1>文章开头标题</h1><p>普通段落</p>`,
      `#output { --md-primary-color:#1e6bb8; } ${css}`,
    )

    await processClipboardContent(`#1e6bb8`)

    const heading = output.querySelector(`h1`)!
    const decoration = heading.querySelector<HTMLElement>(`[data-mobi-clipboard-decoration="true"]`)
    expect(decoration).toBeTruthy()
    expect(decoration?.textContent).not.toBe(``)
    expect(decoration?.style.width || decoration?.style.minWidth).toBeTruthy()
    expect(decoration?.style.height).toBeTruthy()
    expect(decoration?.style.position).toBe(``)
    expect(heading.textContent).toContain(`文章开头标题`)
  })

  it(`装饰物化重复执行产物稳定`, () => {
    const root = installClipboardFixture(
      `<span style="display:inline-block;width:8px;height:8px;background-color:#1e6bb8;"></span>`,
      ``,
    )

    materializeWeChatDecorations(root)
    const once = root.innerHTML
    materializeWeChatDecorations(root)

    expect(root.innerHTML).toBe(once)
    expect(root.querySelectorAll(`[data-mobi-clipboard-decoration]`)).toHaveLength(1)
  })

  it(`html 与纯文本载荷同时保留文章语义且排除装饰占位`, async () => {
    const root = installClipboardFixture(`
      <h1><span style="display:block;width:42px;height:4px;background-color:#c2352b;"></span>文章标题</h1>
      <p>普通段落 <a href="https://example.com">链接文字</a></p>
      <ul><li>列表一</li><li>列表二</li></ul>
      <p><img src="https://example.com/cover.png" alt="封面图"></p>
    `, ``)
    materializeWeChatDecorations(root)

    const payload = buildWeChatClipboardPayload(root)
    const blobs = createWeChatClipboardBlobs(root)

    expect(payload.html).toContain(`data-mobi-clipboard-decoration="true"`)
    expect(payload.plainText).toContain(`文章标题`)
    expect(payload.plainText).toContain(`普通段落 链接文字`)
    expect(payload.plainText).toContain(`列表一`)
    expect(payload.plainText).toContain(`列表二`)
    expect(payload.plainText).toContain(`封面图`)
    expect(payload.plainText).not.toContain(`\u00A0`)
    expect(Object.keys(blobs)).toEqual([`text/html`, `text/plain`])
    expect(blobs[`text/html`].type).toBe(`text/html`)
    expect(blobs[`text/plain`].type).toBe(`text/plain`)
    expect(await blobs[`text/html`].text()).toBe(payload.html)
    expect(await blobs[`text/plain`].text()).toBe(payload.plainText)
  })

  it(`纯文本列表不重复渲染预览标记`, () => {
    const root = installClipboardFixture(
      `<ul><li><span class="listitem-marker">• </span>列表一</li></ul>`,
      ``,
    )

    const { plainText } = buildWeChatClipboardPayload(root)

    expect(plainText).toContain(`- 列表一`)
    expect(plainText).not.toContain(`- •`)
  })

  it(`复制管线包裹墨笔列表项且保持 2.5.1 的纯文本`, async () => {
    const root = installClipboardFixture(`<ul class="ul"><li class="listitem"><span class="listitem-marker" style="color:#0f62fe;">• </span>English line<br>中文第二行</li><li class="listitem"><span class="listitem-marker">• </span>单行中文列表项</li></ul>`, ``)

    await processClipboardContent(`#000000`)

    root.querySelectorAll(`li.listitem`).forEach((item) => {
      expect(Array.from(item.children).every(child => child.tagName === `SECTION`)).toBe(true)
      expect(item.firstElementChild?.firstElementChild?.classList.contains(`listitem-marker`)).toBe(true)
    })
    expect(mixedMeasuredHosts(root)).toHaveLength(0)
    expect(buildWeChatClipboardPayload(root).plainText).toBe(`- English line\n中文第二行\n- 单行中文列表项`)
  })

  it(`复制管线把混排块裸文字包进 span[leaf]，且保留纯文本顺序`, async () => {
    const root = installClipboardFixture(`
      <p>前<strong>粗</strong>中<em>斜</em>后<a href="#">链</a>尾<code>c</code>完</p>
      <ul><li><span class="listitem-marker" style="color:#0f62fe;">• </span>项<a href="#">链</a>和 <code>c</code>尾</li></ul>
      <blockquote style="overflow:auto;"><p>引用<strong>粗</strong>和<a href="#">链</a>的段落。</p></blockquote>
      <section style="overflow-x:auto;"><table><tbody><tr><td>单元格 <strong>加粗</strong></td><td>单元格 <code>code</code></td></tr></tbody></table></section>
    `, ``)

    await processClipboardContent(`#000000`)

    expect(mixedMeasuredHosts(root)).toHaveLength(0)
    expect(root.querySelectorAll(`span[leaf]`).length).toBeGreaterThan(0)
    expect(root.innerHTML).not.toMatch(/padding-top:\s*[\d.]+em[^>]*padding-bottom:\s*[\d.]+em/)
    const { plainText } = buildWeChatClipboardPayload(root)
    expect(plainText).toContain(`前粗中斜后链 (#)尾c完`)
    expect(plainText).toContain(`项链 (#)和 c尾`)
    expect(plainText).toContain(`引用粗和链 (#)的段落。`)
    expect(plainText).toContain(`单元格 加粗`)
    expect(plainText).toContain(`单元格 code`)
  })
})
