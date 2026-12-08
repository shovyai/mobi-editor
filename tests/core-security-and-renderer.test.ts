import { initRenderer, modifyHtmlContent, postProcessHtml, renderMarkdown } from '@mobi/core'
import { Marked, marked } from 'marked'
import { afterEach, expect, it, vi } from 'vitest'
import { getThemeSampleHtml } from '@/utils/theme-sample'
import { markedPlantUML } from '../packages/core/src/extensions/plantuml'

const mocks = vi.hoisted(() => ({
  mermaidRender: vi.fn(),
  infographicRender: vi.fn(),
  infographicExport: vi.fn(),
  infographicOptions: vi.fn(),
}))

vi.mock(`../packages/core/node_modules/mermaid/dist/mermaid.core.mjs`, () => ({
  default: { render: mocks.mermaidRender, initialize: vi.fn() },
}))

vi.mock(`../packages/core/node_modules/@antv/infographic/esm/index.js`, () => ({
  Infographic: class {
    private loaded?: (event: { node: SVGElement }) => void

    constructor(options: unknown) {
      mocks.infographicOptions(options)
    }

    on(_event: string, loaded: (event: { node: SVGElement }) => void) {
      this.loaded = loaded
    }

    render(code: string) {
      mocks.infographicRender(code)
      this.loaded?.({ node: document.createElementNS(`http://www.w3.org/2000/svg`, `svg`) })
    }
  },
  exportToSVG: mocks.infographicExport,
  setDefaultFont: vi.fn(),
  setFontExtendFactor: vi.fn(),
}))

afterEach(() => {
  document.body.replaceChildren()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function fence(language: string, source: string) {
  const ticks = String.fromCharCode(96).repeat(3)
  return `${ticks}${language}\n${source}\n${ticks}`
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" onload="blocked()"><script>blocked()</script><a href="javascript:void(0)"><text>Label</text></a><foreignObject width="90" height="30"><div xmlns="http://www.w3.org/1999/xhtml" onclick="blocked()">Diagram label</div></foreignObject></svg>`

function expectSafeSvg(root: ParentNode) {
  expect(root.querySelector(`svg text`)?.textContent).toBe(`Label`)
  expect(root.querySelector(`script, [onload], [onclick], [href^="javascript:"]`)).toBeNull()
}

it.each([`mermaid`, `infographic`])(`sanitizes Markdown HTML inside user-authored %s comments`, (name) => {
  const raw = `<!--${name}-start--><img src="x" onerror="blocked()"><!--${name}-end-->`
  expect(renderMarkdown(raw, initRenderer()).html).not.toContain(`onerror`)
})

it(`preserves an ordinary span with a legacy protection attribute`, () => {
  expect(renderMarkdown(`<span data-md-protected="0"></span>`, initRenderer()).html)
    .toContain(`<span data-md-protected="0"></span>`)
})

it(`keeps main renderer source ordinals stable after building a theme sample`, () => {
  const renderer = initRenderer()
  getThemeSampleHtml()
  for (let i = 0; i < 2; i++) {
    renderer.reset({})
    expect(renderMarkdown(`Paragraph`, renderer).html).toContain(`data-src-ordinal="1"`)
  }
})

it(`keeps options and link references private to each renderer`, () => {
  const renderer = initRenderer({ citeStatus: true })
  const sampleRenderer = initRenderer({ citeStatus: false })
  const markdown = `[Reference](https://example.com)`
  expect(modifyHtmlContent(markdown, renderer)).toContain(`class="footnotes"`)
  expect(modifyHtmlContent(markdown, sampleRenderer)).not.toContain(`class="footnotes"`)
})

it(`leaves the global Marked renderer untouched`, () => {
  initRenderer()
  expect(marked.parse(`Paragraph`)).toBe(`<p>Paragraph</p>\n`)
})

it(`uses the current infographic theme without adding Marked extensions`, async () => {
  const globalUse = vi.spyOn(marked, `use`)
  const instanceUse = vi.spyOn(Marked.prototype, `use`)
  const renderer = initRenderer()
  globalUse.mockClear()
  instanceUse.mockClear()
  mocks.infographicExport.mockImplementation(async node => node)
  const source = fence(`infographic`, `Theme switching fixture`)
  for (const [themeMode, expectedTheme] of [[`dark`, `dark`], [`light`, `default`]] as const) {
    renderer.setOptions({ themeMode })
    document.body.innerHTML = renderMarkdown(source, renderer).html
    await vi.waitFor(() => expect(mocks.infographicOptions).toHaveBeenLastCalledWith(expect.objectContaining({
      theme: expectedTheme,
    })))
    await vi.waitFor(() => expect(document.querySelector(`svg`)).not.toBeNull())
  }
  expect(globalUse).not.toHaveBeenCalled()
  expect(instanceUse).not.toHaveBeenCalled()
})

it(`escapes link reference titles and destinations before HTML post-processing`, () => {
  const renderer = initRenderer({ citeStatus: true })
  renderMarkdown(`[Reference](<https://example.com/?q=<b>tag</b>&x=1> "<img src=x>")`, renderer)
  const footnotes = renderer.buildFootnotes()
  expect(footnotes).toContain(`&lt;img src=x&gt;`)
  expect(footnotes).toContain(`&lt;b&gt;tag&lt;/b&gt;&amp;x=1`)
})

it(`sanitizes footnotes returned by a RendererAPI implementation`, () => {
  const renderer = initRenderer()
  renderer.buildFootnotes = () => `<h4 class="h4">引用链接</h4><p class="footnotes"><code>[1]</code><i onclick="blocked()">URL</i><br></p>`
  const { html, readingTime } = renderMarkdown(`Paragraph`, renderer)
  expect(postProcessHtml(html, readingTime, renderer)).toContain(`<h4 class="h4">引用链接</h4><p class="footnotes"><code>[1]</code><i>URL</i><br></p>`)
})

it(`preserves literal ampersands, quotes and angle brackets in link attributes`, () => {
  const { html } = renderMarkdown(`[Reference](<https://example.com/?q=&quot;> 'A "quote" &lt;b&gt;')`, initRenderer())
  document.body.innerHTML = html
  const link = document.querySelector(`a`)
  expect(link?.getAttribute(`href`)).toBe(`https://example.com/?q=&quot;`)
  expect(link?.getAttribute(`title`)).toBe(`A "quote" &lt;b&gt;`)
})

it(`round-trips raw code and pending language attributes`, () => {
  const language = `unknown&copy;"<>'`
  const raw = `&lt; < > " '`
  document.body.innerHTML = renderMarkdown(fence(language, raw), initRenderer()).html
  const code = document.querySelector(`code`)
  expect(code?.getAttribute(`class`)).toBe(`language-${language}`)
  expect(code?.getAttribute(`data-language-pending`)).toBe(language)
  expect(code?.getAttribute(`data-raw-code`)).toBe(raw)
})

it.each([`mermaid`, `infographic`])(`sanitizes live and cached %s SVG while keeping the foreignObject label`, async (language) => {
  mocks.mermaidRender.mockResolvedValue({ svg })
  mocks.infographicExport.mockImplementation(async () => new DOMParser().parseFromString(svg, `image/svg+xml`).documentElement)
  const source = fence(language, `Security SVG test`)
  const renderer = initRenderer()
  document.body.innerHTML = renderMarkdown(source, renderer).html
  await vi.waitFor(() => expect(document.querySelector(`svg div`)?.textContent).toBe(`Diagram label`))
  expectSafeSvg(document)
  document.body.innerHTML = renderMarkdown(source, renderer).html
  expect(document.querySelector(`svg div`)?.textContent).toBe(`Diagram label`)
  expectSafeSvg(document)
})

it.each([`mermaid`, `infographic`])(`renders %s error messages as text`, async (language) => {
  vi.spyOn(console, `error`).mockImplementation(() => {})
  const error = new Error(`<img src="invalid">`)
  if (language === `mermaid`)
    mocks.mermaidRender.mockRejectedValueOnce(error)
  else
    mocks.infographicRender.mockImplementationOnce(() => { throw error })
  document.body.innerHTML = renderMarkdown(fence(language, `Security error test`), initRenderer()).html
  await vi.waitFor(() => expect(document.body.textContent).toContain(error.message))
  expect(document.querySelector(`img`)).toBeNull()
})

it(`sanitizes externally fetched PlantUML SVG in the live preview and cache`, async () => {
  vi.stubGlobal(`fetch`, vi.fn(async () => ({ ok: true, text: async () => svg })))
  const renderer = initRenderer()
  const source = fence(`plantuml`, `Alice -> Bob: Safe SVG`)
  document.body.innerHTML = renderMarkdown(source, renderer).html
  await vi.waitFor(() => expect(document.querySelector(`svg text`)?.textContent).toBe(`Label`))
  expectSafeSvg(document)
  document.body.innerHTML = renderMarkdown(source, renderer).html
  expectSafeSvg(document)
})

it(`escapes the PlantUML image URL in fallback HTML`, () => {
  const serverUrl = `https://example.com/a"&b`
  document.body.innerHTML = new Marked().use(markedPlantUML({ serverUrl, format: `png` })).parse(fence(`plantuml`, `Alice -> Bob: Fallback URL`)) as string
  expect(document.querySelector(`img`)?.getAttribute(`src`)).toMatch(/^https:\/\/example\.com\/a"&b\/png\//)
})
