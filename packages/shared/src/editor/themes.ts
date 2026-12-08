import type { DecorationSet, ViewUpdate } from '@codemirror/view'
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view'

const inkChrome = EditorView.theme({
  '&': {
    backgroundColor: `transparent`,
    color: `var(--mobi-text)`,
  },
  '.cm-content': {
    caretColor: `var(--mobi-primary)`,
    fontSize: `17px`,
    lineHeight: `30px`,
  },
  '.cm-line': {
    lineHeight: `30px`,
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: `var(--mobi-primary)`,
  },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: `var(--mobi-primary-selection)`,
  },
  '.cm-activeLine': {
    backgroundColor: `transparent`,
  },
  '&.cm-editor .cm-gutters': {
    backgroundColor: `transparent`,
    color: `var(--mobi-text-tertiary)`,
    borderRight: `none`,
  },
  '.cm-ink-h1': {
    fontWeight: `700`,
    fontSize: `24px`,
  },
  '.cm-ink-h2': {
    fontWeight: `700`,
    fontSize: `19px`,
  },
  '.cm-ink-h3': {
    fontWeight: `700`,
  },
  '.cm-ink-quote': {
    color: `var(--mobi-text-secondary)`,
  },
  '.cm-ink-mark': {
    color: `var(--mobi-text-disabled)`,
  },
  '.cm-ink-soft': {
    color: `var(--mobi-text-secondary)`,
  },
})

function decorate(view: EditorView): DecorationSet {
  const ranges: Array<ReturnType<Decoration['range']>> = []
  const doc = view.state.doc
  for (const { from, to } of view.visibleRanges) {
    let pos = from
    while (pos <= to) {
      const line = doc.lineAt(pos)
      const text = line.text
      const heading = /^(#{1,6})(?=\s)/.exec(text)
      if (heading) {
        const level = heading[1].length
        const lineClass = level === 1 ? `cm-ink-h1` : level === 2 ? `cm-ink-h2` : `cm-ink-h3`
        ranges.push(Decoration.line({ class: lineClass }).range(line.from))
        ranges.push(Decoration.mark({ class: `cm-ink-mark` }).range(line.from, line.from + heading[1].length))
      }
      else if (/^\s*>/.test(text)) {
        ranges.push(Decoration.line({ class: `cm-ink-quote` }).range(line.from))
        const quote = /^(\s*>+\s*)/.exec(text)
        if (quote)
          ranges.push(Decoration.mark({ class: `cm-ink-mark` }).range(line.from, line.from + quote[1].length))
      }
      else {
        const list = /^(\s*(?:[-*+]|\d+\.)\s)/.exec(text)
        if (list)
          ranges.push(Decoration.mark({ class: `cm-ink-mark` }).range(line.from, line.from + list[1].length))
      }

      const occupied: Array<[number, number]> = []
      const linkRe = /!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)/g
      for (let match = linkRe.exec(text); match; match = linkRe.exec(text)) {
        const start = line.from + match.index
        const end = start + match[0].length
        occupied.push([start, end])
        ranges.push(Decoration.mark({ class: `cm-ink-soft` }).range(start, end))
      }
      const sigilRe = /\*\*|__|~~|`/g
      for (let match = sigilRe.exec(text); match; match = sigilRe.exec(text)) {
        const start = line.from + match.index
        const end = start + match[0].length
        if (occupied.some(([a, b]) => start < b && end > a))
          continue
        ranges.push(Decoration.mark({ class: `cm-ink-mark` }).range(start, end))
      }
      pos = line.to + 1
    }
  }
  return Decoration.set(ranges, true)
}

const inkMarks = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) {
    this.decorations = decorate(view)
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged)
      this.decorations = decorate(update.view)
  }
}, {
  decorations: value => value.decorations,
})

const inkTheme = [inkChrome, inkMarks]

export function lightTheme() {
  return inkTheme
}

export function darkTheme() {
  return inkTheme
}

export function theme(isDark: boolean) {
  return isDark ? darkTheme() : lightTheme()
}
