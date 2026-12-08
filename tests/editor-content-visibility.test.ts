import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'
import {
  embeddedContentVisibility,
  findEmbeddedContentRanges,
  imageSourceLabel,
  stripEmbeddedContent,
} from '@/utils/editor-content-visibility'

describe(`编辑区嵌入内容隐藏`, () => {
  it(`隐藏组件源码和独立图片，只留下文章文字`, () => {
    const content = [
      `# 我的文章`,
      ``,
      `第一段正文。`,
      ``,
      `<section class="md-block md-block--card" data-block-category="card">`,
      `  <div><img src="https://example.com/card.png" alt="卡片图"><p>组件文案</p></div>`,
      `</section>`,
      ``,
      `![](https://example.com/article.png)`,
      ``,
      `第二段正文。`,
    ].join(`\n`)

    expect(stripEmbeddedContent(content)).toBe([
      `# 我的文章`,
      ``,
      `第一段正文。`,
      ``,
      `第二段正文。`,
    ].join(`\n`))
  })

  it(`组件 class 前存在字号元数据时仍隐藏完整源码`, () => {
    const content = [
      `正文开头。`,
      ``,
      `<section data-block-font-scale="1.2" class="md-block md-block--quote" data-block-category="quote">`,
      `<p data-block-field="quote" data-block-value="真正重要的话">真正重要的话</p>`,
      `</section>`,
      ``,
      `正文结尾。`,
    ].join(`\n`)

    expect(stripEmbeddedContent(content)).toBe(`正文开头。\n\n正文结尾。`)
  })

  it(`隐藏图片排版组件的完整多行源码`, () => {
    const content = [
      `开头`,
      `<section class="md-media-block md-media-block--hero" data-layout-preset="hero-image">`,
      `  <figure><img src="https://example.com/hero.png" alt="头图"></figure>`,
      `</section>`,
      `结尾`,
    ].join(`\n`)

    expect(stripEmbeddedContent(content)).toBe(`开头\n结尾`)
  })

  it(`把章节标题组件投影成正文中的大标题和副标题`, () => {
    const content = [
      `<section class="md-block md-block--heading" data-block-category="heading" data-block-preset="heading-ceremony-rules">`,
      `<div>`,
      `<p data-block-field="title" data-block-value="研究 &amp; 方法">研究 &amp; 方法</p>`,
      `<p data-block-field="subtitle" data-block-value="从问题出发">从问题出发</p>`,
      `</div>`,
      `</section>`,
      ``,
      `正文第一段。`,
    ].join(`\n`)

    expect(stripEmbeddedContent(content)).toBe([
      `# 研究 & 方法`,
      `从问题出发`,
      ``,
      `正文第一段。`,
    ].join(`\n`))
  })

  it(`章节标题投影会收起边界处累积的多余空行`, () => {
    const markup = `<section class="md-block md-block--heading" data-block-category="heading"><p data-block-field="title" data-block-value="章节">章节</p></section>`
    const content = `\n\n\n${markup}\n\n\n\n正文`
    const [range] = findEmbeddedContentRanges(content)

    expect(range.from).toBe(0)
    expect(content.slice(range.to)).toBe(`正文`)
  })

  it(`行内图片只隐藏图片语法并保留两侧文字`, () => {
    const content = `前文 ![说明](https://example.com/a.png "标题") 后文`

    expect(stripEmbeddedContent(content)).toBe(`前文  后文`)
  })

  it(`隐藏独立 HTML 图片并保留普通链接和 Markdown`, () => {
    const content = [
      `## 小节`,
      `<img src="https://example.com/raw.png" alt="原始图片">`,
      `[普通链接](https://example.com)`,
    ].join(`\n`)

    expect(stripEmbeddedContent(content)).toBe(`## 小节\n[普通链接](https://example.com)`)
  })

  it(`保留行内代码、代码围栏和转义后的图片示例`, () => {
    const content = [
      `行内示例：\`![说明](https://example.com/inline.png)\``,
      ``,
      `\`\`\`markdown`,
      `![说明](https://example.com/fenced.png)`,
      `<img src="https://example.com/fenced-html.png">`,
      `\`\`\``,
      ``,
      `转义示例：\\![说明](https://example.com/escaped.png)`,
    ].join(`\n`)

    expect(stripEmbeddedContent(content)).toBe(content)
  })

  it(`返回有序且互不重叠的隐藏区间`, () => {
    const content = [
      `<section class="md-block md-block--card" data-block-category="card">`,
      `<img src="https://example.com/nested.png">`,
      `</section>`,
      `![](https://example.com/standalone.png)`,
    ].join(`\n`)
    const ranges = findEmbeddedContentRanges(content)

    expect(ranges).toHaveLength(2)
    expect(ranges[0].from).toBe(0)
    expect(ranges[0].to).toBeLessThanOrEqual(ranges[1].from)
  })

  it(`编辑器装饰只改变显示，不改写底层文章`, () => {
    const content = `正文\n\n![](https://example.com/image.png)\n\n结尾`
    const state = EditorState.create({
      doc: content,
      extensions: [embeddedContentVisibility],
    })

    expect(state.doc.toString()).toBe(content)
    expect(state.field(embeddedContentVisibility).decorations.size).toBe(1)
  })

  it(`正文编辑器启用隐藏扩展并用可见内容统计`, () => {
    const editorSource = readFileSync(
      resolve(process.cwd(), `apps/web/src/views/CodemirrorEditor.vue`),
      `utf8`,
    )

    expect(editorSource).toContain(`embeddedContentVisibility,`)
    expect(editorSource).toContain(`embeddedContentProjectionTheme,`)
    expect(editorSource).toContain(`stripEmbeddedContent(currentPost.value?.content ?? \`\`)`)
  })
})

describe(`图片行投影和编辑`, () => {
  it(`光标或选区所在行与图片相交时显示，离开后显示紧凑的图片行`, () => {
    const image = `![a](https://example.com/x.png)`
    const doc = `前文\n${image}\n后文`
    let state = EditorState.create({ doc, selection: { anchor: 8 }, extensions: [embeddedContentVisibility] })
    expect(state.field(embeddedContentVisibility).decorations.size).toBe(0)
    state = state.update({ selection: { anchor: doc.length } }).state
    expect(state.field(embeddedContentVisibility).decorations.size).toBe(1)
    state = state.update({ selection: { anchor: 1, head: doc.length - 1 } }).state
    expect(state.field(embeddedContentVisibility).decorations.size).toBe(0)
    expect(state.doc.toString()).toBe(doc)
  })
})

describe(`紧凑图片行`, () => {
  it(`显示说明与域名，并可点击返回源语法编辑`, () => {
    const image = `![配图](https://example.com/x.png)`
    const content = `前文\n${image}\n后文`
    const parent = document.createElement(`div`)
    document.body.appendChild(parent)
    const view = new EditorView({
      parent,
      state: EditorState.create({ doc: content, selection: { anchor: content.length }, extensions: [embeddedContentVisibility] }),
    })
    try {
      const button = parent.querySelector<HTMLButtonElement>(`.cm-image-source`)!
      expect(button.textContent).toBe(`图片：配图 · example.com`)
      button.click()
      expect(view.state.selection.main.from).toBe(content.indexOf(image))
      expect(view.state.field(embeddedContentVisibility).decorations.size).toBe(0)
      expect(view.state.doc.toString()).toBe(content)
    }
    finally {
      view.destroy()
      parent.remove()
    }
  })

  it(`相邻图片分别显示，点击第二张只展开对应源码`, () => {
    const first = `![第一张](https://first.example.com/a.png)`
    const second = `![第二张](https://second.example.com/b.png)`
    const content = `前文\n\n${first}\n\n${second}\n\n后文`
    const parent = document.createElement(`div`)
    document.body.appendChild(parent)
    const view = new EditorView({
      parent,
      state: EditorState.create({ doc: content, selection: { anchor: content.length }, extensions: [embeddedContentVisibility] }),
    })
    try {
      const buttons = parent.querySelectorAll<HTMLButtonElement>(`.cm-image-source`)
      expect(Array.from(buttons, button => button.textContent)).toEqual([
        `图片：第一张 · first.example.com`,
        `图片：第二张 · second.example.com`,
      ])
      buttons[1].click()
      expect(view.state.selection.main.from).toBe(content.indexOf(second))
      expect(view.state.field(embeddedContentVisibility).decorations.size).toBe(1)
      expect(view.state.doc.toString()).toBe(content)
    }
    finally {
      view.destroy()
      parent.remove()
    }
  })

  it(`hTML 图片和本地数据图片同样有可读标签`, () => {
    expect(imageSourceLabel(`<img alt="原图" src="https://images.example.com/x.png">`)).toBe(`图片：原图 · images.example.com`)
    expect(imageSourceLabel(`![](data:image/png;base64,AAAA)`)).toBe(`图片：图片 · 本地图片`)
  })
})
