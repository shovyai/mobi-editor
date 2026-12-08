import type { EditorState } from '@codemirror/state'
import type { DecorationSet } from '@codemirror/view'
import { Facet, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import { readImageCaption } from './image-caption-edit'

export const imageCaptionLegend = Facet.define<string, string>({ combine: values => values[0] ?? `alt` })

export interface EditorHiddenRange {
  from: number
  to: number
  replacement?: string
  preserveParagraphGap?: boolean
}

function collectMatches(content: string, pattern: RegExp): EditorHiddenRange[] {
  return Array.from(content.matchAll(pattern), (match) => {
    const from = match.index ?? 0
    return { from, to: from + match[0].length }
  })
}

function findFencedCodeRanges(content: string): EditorHiddenRange[] {
  const ranges: EditorHiddenRange[] = []
  const lines = content.matchAll(/[^\n]*(?:\n|$)/gu)
  let openFence: { from: number, marker: string } | null = null

  for (const match of lines) {
    if (!match[0]) {
      continue
    }
    const line = match[0].replace(/\n$/u, ``)
    const offset = match.index ?? 0

    if (!openFence) {
      const opening = line.match(/^ {0,3}(`{3,}|~{3,})/u)?.[1]
      if (opening) {
        openFence = { from: offset, marker: opening }
      }
      continue
    }

    const markerCharacter = openFence.marker[0]
    const closingPattern = new RegExp(`^ {0,3}${markerCharacter}{${openFence.marker.length},}[ \\t]*$`, `u`)
    if (closingPattern.test(line)) {
      ranges.push({ from: openFence.from, to: offset + match[0].length })
      openFence = null
    }
  }

  if (openFence) {
    ranges.push({ from: openFence.from, to: content.length })
  }
  return ranges
}

function findMarkdownCodeRanges(content: string): EditorHiddenRange[] {
  return mergeRanges([
    ...findFencedCodeRanges(content),
    ...collectMatches(content, /(`+)[^\n]*?\1/gu),
  ])
}

function isInsideRange(candidate: EditorHiddenRange, ranges: EditorHiddenRange[]) {
  return ranges.some(range => candidate.from >= range.from && candidate.to <= range.to)
}

function isEscaped(content: string, index: number) {
  let backslashCount = 0
  for (let cursor = index - 1; cursor >= 0 && content[cursor] === `\\`; cursor -= 1) {
    backslashCount += 1
  }
  return backslashCount % 2 === 1
}

function readBlockField(root: HTMLElement, field: string) {
  const element = root.querySelector<HTMLElement>(`[data-block-field="${field}"]`)
  return (element?.dataset.blockValue ?? element?.textContent ?? ``).trim()
}

function createBlockTextProjection(raw: string) {
  const parser = new DOMParser()
  const document = parser.parseFromString(raw, `text/html`)
  const root = document.body.querySelector<HTMLElement>(`section.md-block`)
  if (root?.dataset.blockCategory !== `heading`) {
    return ``
  }

  const title = readBlockField(root, `title`)
  const subtitle = readBlockField(root, `subtitle`)
  return [title ? `# ${title}` : ``, subtitle].filter(Boolean).join(`\n`)
}

function rootSectionHasClass(raw: string, className: string) {
  const openingTag = raw.slice(0, raw.indexOf(`>`) + 1)
  const classValue = openingTag.match(/\bclass\s*=\s*"([^"]*)"/u)?.[1] ?? ``
  return classValue.split(/\s+/u).includes(className)
}

function expandStandaloneLine(content: string, range: EditorHiddenRange): EditorHiddenRange {
  const lineStart = content.lastIndexOf(`\n`, Math.max(0, range.from - 1)) + 1
  const lineBreak = content.indexOf(`\n`, range.to)
  const lineEnd = lineBreak === -1 ? content.length : lineBreak

  if (content.slice(lineStart, range.from).trim() || content.slice(range.to, lineEnd).trim()) {
    return { ...range }
  }

  // 组件源码可能经历多次插入、移动和删除，边界处会积累空行。装饰范围把这些
  // 空行一起收起，底层 Markdown 仍保持原样，编辑视图不会出现大片空白。
  let from = lineStart
  while (from > 0) {
    const previousLineBreak = from >= 2 ? content.lastIndexOf(`\n`, from - 2) : -1
    const previousLineStart = previousLineBreak + 1
    if (content.slice(previousLineStart, from - 1).trim()) {
      break
    }
    from = previousLineStart
  }

  let to = lineBreak === -1 ? content.length : lineBreak + 1
  while (to < content.length) {
    const nextLineBreak = content.indexOf(`\n`, to)
    const nextLineEnd = nextLineBreak === -1 ? content.length : nextLineBreak
    if (content.slice(to, nextLineEnd).trim()) {
      break
    }
    to = nextLineBreak === -1 ? content.length : nextLineBreak + 1
  }

  return {
    ...range,
    from,
    to,
    preserveParagraphGap: lineStart >= 2
      && content[lineStart - 1] === `\n`
      && content[lineStart - 2] === `\n`,
  }
}

function mergeRanges(ranges: EditorHiddenRange[]): EditorHiddenRange[] {
  const sorted = [...ranges].sort((left, right) => left.from - right.from || right.to - left.to)
  const merged: EditorHiddenRange[] = []

  for (const range of sorted) {
    const previous = merged[merged.length - 1]
    if (!previous || range.from >= previous.to) {
      merged.push({ ...range })
      continue
    }
    previous.to = Math.max(previous.to, range.to)
    previous.replacement ||= range.replacement
    previous.preserveParagraphGap ||= range.preserveParagraphGap
  }

  return merged
}

export function findEmbeddedContentRanges(content: string, preserveImageRows = false): EditorHiddenRange[] {
  const sectionPattern = /<section(?:\s[^>]*)?>[\s\S]*?<\/section>/gu
  const markdownImagePattern = /!\[[^\]\n]*\]\([^\n)]*\)/gu
  const htmlImagePattern = /<img\b[^>]*>/giu
  const codeRanges = findMarkdownCodeRanges(content)

  const blockRanges = collectMatches(content, sectionPattern)
    .filter((range) => {
      const raw = content.slice(range.from, range.to)
      return rootSectionHasClass(raw, `md-block`) || rootSectionHasClass(raw, `md-media-block`)
    })
    .map(range => ({
      ...range,
      replacement: createBlockTextProjection(content.slice(range.from, range.to)) || undefined,
    }))
  const rawRanges = [
    ...blockRanges,
    ...collectMatches(content, markdownImagePattern).filter(range => !isEscaped(content, range.from)),
    ...collectMatches(content, htmlImagePattern),
  ].filter(range => !isInsideRange(range, codeRanges))

  return mergeRanges(rawRanges.map(range => preserveImageRows && /^(?:!\[|<img\b)/iu.test(content.slice(range.from, range.to))
    ? { ...range }
    : expandStandaloneLine(content, range)))
}

export function stripEmbeddedContent(content: string): string {
  const ranges = findEmbeddedContentRanges(content)
  let visible = content
  for (let index = ranges.length - 1; index >= 0; index -= 1) {
    const range = ranges[index]
    const before = visible.slice(0, range.from)
    const after = visible.slice(range.to)
    const separator = range.replacement
      ? (after ? `\n\n` : ``)
      : (range.preserveParagraphGap && before && after ? `\n` : ``)
    visible = `${before}${range.replacement ?? ``}${separator}${after}`
  }
  return visible
}

class EmbeddedContentProjectionWidget extends WidgetType {
  constructor(
    private readonly text: string,
    private readonly sourceFrom: number,
    private readonly sourceTo: number,
    private readonly flashing: boolean,
  ) {
    super()
  }

  eq(other: EmbeddedContentProjectionWidget) {
    return other.text === this.text
      && other.sourceFrom === this.sourceFrom
      && other.sourceTo === this.sourceTo
      && other.flashing === this.flashing
  }

  ignoreEvent() {
    return false
  }

  toDOM() {
    const wrapper = document.createElement(`div`)
    wrapper.className = this.flashing
      ? `cm-embedded-content-projection cm-projection-source-sync-flash`
      : `cm-embedded-content-projection`
    wrapper.setAttribute(`aria-label`, `组件正文：${this.text.replace(/\n/g, `，`)}`)
    wrapper.dataset.sourceFrom = String(this.sourceFrom)
    wrapper.dataset.sourceTo = String(this.sourceTo)

    const [title, ...details] = this.text.split(`\n`)
    const heading = document.createElement(`div`)
    heading.className = `cm-embedded-content-projection__heading`
    heading.textContent = title
    wrapper.appendChild(heading)

    if (details.length) {
      const description = document.createElement(`div`)
      description.className = `cm-embedded-content-projection__description`
      description.textContent = details.join(`\n`)
      wrapper.appendChild(description)
    }
    return wrapper
  }
}

class ImageSourceWidget extends WidgetType {
  constructor(
    private readonly label: string,
    private readonly sourceFrom: number,
    private readonly src = ``,
    private readonly raw = ``,
    private readonly caption = ``,
  ) {
    super()
  }

  eq(other: ImageSourceWidget) {
    return this.label === other.label && this.sourceFrom === other.sourceFrom && this.src === other.src && this.raw === other.raw && this.caption === other.caption
  }

  ignoreEvent() {
    return true
  }

  toDOM(view: EditorView) {
    const button = document.createElement(`button`)
    button.type = `button`
    button.className = `cm-image-source`
    button.title = `编辑图片说明或地址`
    button.setAttribute(`aria-label`, `编辑${this.label}`)
    if (this.src) {
      // 能打开就直接显示成图；打不开时退回只有说明文字的小条，不留破图标
      const image = document.createElement(`img`)
      image.className = `cm-image-source__img`
      image.alt = ``
      image.loading = `lazy`
      image.referrerPolicy = `no-referrer`
      image.addEventListener(`error`, () => {
        image.remove()
        button.classList.remove(`cm-image-source--with-image`)
      })
      image.src = this.src
      button.classList.add(`cm-image-source--with-image`)
      button.append(image)
    }
    button.append(document.createTextNode(this.label))
    button.addEventListener(`click`, () => {
      view.dispatch({ selection: { anchor: this.sourceFrom }, scrollIntoView: true })
      view.focus()
    })
    const wrapper = document.createElement(`div`)
    wrapper.className = `cm-image-card`
    wrapper.append(button)
    const edit = document.createElement(`button`)
    edit.type = `button`
    edit.className = `cm-image-caption-edit`
    edit.textContent = `图片名称：${this.caption || `未设置`} · 编辑`
    edit.setAttribute(`aria-label`, `编辑图片名称：${this.caption || `未设置`}`)
    edit.addEventListener(`click`, () => {
      wrapper.dispatchEvent(new CustomEvent(`mobi-image-caption-edit`, {
        bubbles: true,
        detail: { from: this.sourceFrom, to: this.sourceFrom + this.raw.length, raw: this.raw },
      }))
    })
    wrapper.append(edit)
    return wrapper
  }
}

/** 只给能直接加载的地址配图：网络图、blob、data 图。本地相对路径不猜。 */
export function imageSourceUrl(raw: string): string {
  const markdown = raw.trim().match(/^!\[[^\]\n]*\]\(<?([^\s)>]+)/u)
  const html = markdown ? null : new DOMParser().parseFromString(raw, `text/html`).querySelector(`img`)
  const url = markdown?.[1] || html?.getAttribute(`src`) || ``
  return /^(?:https?:\/\/|blob:|data:image\/)/iu.test(url) ? url : ``
}

export function imageSourceLabel(raw: string, legend = `alt`): string {
  const markdown = raw.trim().match(/^!\[([^\]\n]*)\]\(<?([^\s)>]+)/u)
  const html = markdown ? null : new DOMParser().parseFromString(raw, `text/html`).querySelector(`img`)
  const alt = readImageCaption(raw, legend) || `图片`
  const url = markdown?.[2] || html?.getAttribute(`src`) || ``
  let domain = `本地图片`
  try {
    domain = new URL(url, typeof location === `undefined` ? undefined : location.href).hostname || domain
  }
  catch {}
  return `图片：${alt} · ${domain}`
}

function buildDecorations(
  state: EditorState,
  flashRange: { from: number, to: number } | null = null,
): DecorationSet {
  const content = state.doc.toString()
  const builder = new RangeSetBuilder<Decoration>()
  for (const range of findEmbeddedContentRanges(content, true)) {
    const raw = content.slice(range.from, range.to)
    const isImage = /^(?:!\[|<img\b)/iu.test(raw.trim())
    if (isImage && state.selection.ranges.some((selection) => {
      const from = state.doc.lineAt(selection.from).from
      const to = state.doc.lineAt(selection.to).to
      return range.from <= to && range.to > from
    })) {
      continue
    }
    const widget = isImage
      ? new ImageSourceWidget(imageSourceLabel(raw, state.facet(imageCaptionLegend)), range.from + raw.search(/\S/u), imageSourceUrl(raw), raw.trim(), readImageCaption(raw, state.facet(imageCaptionLegend)))
      : range.replacement
        ? new EmbeddedContentProjectionWidget(
            range.replacement,
            range.from,
            range.to,
            Boolean(flashRange && range.from <= flashRange.to && range.to >= flashRange.from),
          )
        : undefined
    builder.add(
      range.from,
      range.to,
      Decoration.replace({
        block: content.slice(range.from, range.to).includes(`\n`),
        widget,
      }),
    )
  }
  return builder.finish()
}

export const embeddedProjectionFlashEffect = StateEffect.define<{ from: number, to: number } | null>()

interface EmbeddedContentVisibilityState {
  decorations: DecorationSet
  flashRange: { from: number, to: number } | null
}

export const embeddedContentVisibility = StateField.define<EmbeddedContentVisibilityState>({
  create(state) {
    return {
      decorations: buildDecorations(state),
      flashRange: null,
    }
  },
  update(value, transaction) {
    let flashRange = transaction.docChanged ? null : value.flashRange
    let flashChanged = transaction.docChanged
    for (const effect of transaction.effects) {
      if (effect.is(embeddedProjectionFlashEffect)) {
        flashRange = effect.value
        flashChanged = true
      }
    }
    return flashChanged || transaction.selection || transaction.reconfigured
      ? {
          decorations: buildDecorations(transaction.state, flashRange),
          flashRange,
        }
      : value
  },
  provide: field => EditorView.decorations.from(field, value => value.decorations),
})

export const embeddedContentProjectionTheme = EditorView.baseTheme({
  // 图片是一张封面卡片：封面图铺满顶部，下面一行说明，再一行「图片名称 · 编辑」。打不开图时只剩下面两行
  '.cm-image-card': {
    margin: '6px 0 16px',
    overflow: 'hidden',
    borderRadius: 'var(--mobi-radius-card)',
    backgroundColor: 'var(--mobi-surface-sunken)',
  },
  '.cm-image-caption-edit': {
    display: 'block',
    width: '100%',
    padding: '2px 14px 10px',
    textAlign: 'left',
    whiteSpace: 'normal',
    fontSize: '12px',
    lineHeight: '1.6',
    color: 'var(--mobi-text-tertiary)',
    cursor: 'pointer',
  },
  '.cm-image-caption-edit:hover': {
    color: 'var(--mobi-text)',
  },
  '.cm-image-source': {
    display: 'block',
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '100%',
    padding: '10px 14px 2px',
    color: 'var(--mobi-text-secondary)',
    fontFamily: 'var(--mobi-font-sans)',
    fontSize: '12px',
    lineHeight: '1.6',
    textAlign: 'left',
    cursor: 'pointer',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  '.cm-image-source--with-image': {
    padding: '0 14px 2px',
  },
  '.cm-image-source__img': {
    display: 'block',
    width: 'calc(100% + 28px)',
    maxWidth: 'none',
    maxHeight: '240px',
    margin: '0 -14px 10px',
    objectFit: 'cover',
    backgroundColor: 'var(--mobi-surface-sunken)',
  },
  '.cm-image-source--with-image:not(:has(img))': {
    padding: '10px 14px 2px',
  },
  '.cm-embedded-content-projection': {
    padding: '0.2rem 1.25rem 0.85rem 0.85rem',
    whiteSpace: 'pre-wrap',
  },
  '.cm-embedded-content-projection__heading': {
    color: 'hsl(var(--primary))',
    fontSize: '1.05rem',
    fontWeight: '700',
    lineHeight: '1.7',
  },
  '.cm-embedded-content-projection__description': {
    color: 'hsl(var(--muted-foreground))',
    fontSize: '0.9rem',
    lineHeight: '1.7',
  },
})
