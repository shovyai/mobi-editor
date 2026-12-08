import type { EditorState } from '@codemirror/state'
import type { DecorationSet } from '@codemirror/view'
import { RangeSetBuilder, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import { findImageRefs } from '@/services/images/image-refs'

export type ImageLineStatus = `pending` | `running` | `done` | `failed`
export type ImageStatusMap = Record<string, ImageLineStatus>

export const setImageTransferStatus = StateEffect.define<ImageStatusMap>()

export interface FailedImageActions {
  retry: (url: string) => void
  replace: (url: string) => void
  remove: (url: string) => void
  reason: (url: string) => string
}

let actions: FailedImageActions | null = null
/**
 * 由编辑器注入按钮的处理函数；测试里不注入，就不画按钮。
 * 返回的函数只在当前仍是这一组处理函数时才清掉，新编辑器先挂上、旧编辑器后卸载时不会误清。
 */
export function setFailedImageActions(next: FailedImageActions | null) {
  actions = next
  return () => {
    if (actions === next)
      actions = null
  }
}

const BUTTONS = [
  { key: `retry`, label: `重试`, name: `重试保存这张图片` },
  { key: `replace`, label: `换一张`, name: `换一张图片` },
  { key: `remove`, label: `删除`, name: `删除这张图片` },
] as const

class FailedImageWidget extends WidgetType {
  constructor(readonly url: string) {
    super()
  }

  eq(other: FailedImageWidget) {
    return other.url === this.url
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement(`span`)
    wrap.className = `cm-image-transfer-actions`
    wrap.setAttribute(`role`, `group`)
    wrap.setAttribute(`aria-label`, `这张图片没存好`)
    const reason = document.createElement(`span`)
    reason.className = `cm-image-transfer-actions__reason`
    reason.textContent = actions?.reason(this.url) ?? `没存好`
    wrap.append(reason)
    for (const { key, label, name } of BUTTONS) {
      const button = document.createElement(`button`)
      button.type = `button`
      button.textContent = label
      button.setAttribute(`aria-label`, name)
      // 点按钮不要把编辑器的光标抢走
      button.addEventListener(`mousedown`, event => event.preventDefault())
      button.addEventListener(`click`, (event) => {
        if (!actions)
          return
        actions[key](this.url)
        // 键盘触发的点击（detail 为 0）：按钮会随状态变化消失，焦点交回编辑器，免得掉到页面开头
        if (event.detail === 0 && key !== `replace`)
          view.focus()
      })
      wrap.append(button)
    }
    return wrap
  }

  ignoreEvent() {
    return true
  }
}

function isActive(status: ImageLineStatus | undefined): status is `pending` | `running` | `failed` {
  return status === `pending` || status === `running` || status === `failed`
}

function sameStatuses(a: ImageStatusMap, b: ImageStatusMap) {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key])
}

interface LineMark {
  from: number
  to: number
  failed: string[]
}

function build(doc: EditorState['doc'], statuses: ImageStatusMap): DecorationSet {
  if (!Object.values(statuses).some(isActive))
    return Decoration.none
  // 按行归并：同一行有没存好的图就按没存好显示，其余按转存中显示
  const marks = new Map<number, LineMark>()
  for (const ref of findImageRefs(doc.toString())) {
    const status = statuses[ref.url]
    if (!isActive(status))
      continue
    const line = doc.lineAt(ref.from)
    const mark = marks.get(line.number) ?? { from: line.from, to: line.to, failed: [] }
    marks.set(line.number, mark)
    if (status === `failed` && !mark.failed.includes(ref.url))
      mark.failed.push(ref.url)
  }
  const builder = new RangeSetBuilder<Decoration>()
  for (const mark of marks.values()) {
    const kind = mark.failed.length ? `failed` : `pending`
    builder.add(mark.from, mark.from, Decoration.line({ class: `cm-image-transfer cm-image-transfer--${kind}` }))
    if (actions) {
      for (const url of mark.failed)
        builder.add(mark.to, mark.to, Decoration.widget({ widget: new FailedImageWidget(url), side: 1 }))
    }
  }
  return builder.finish()
}

interface FieldValue {
  statuses: ImageStatusMap
  decorations: DecorationSet
}

const field = StateField.define<FieldValue>({
  create: () => ({ statuses: {}, decorations: Decoration.none }),
  update(value, tr) {
    let statuses = value.statuses
    for (const effect of tr.effects) {
      if (effect.is(setImageTransferStatus) && !sameStatuses(effect.value, statuses))
        statuses = effect.value
    }
    if (statuses === value.statuses && !tr.docChanged)
      return value
    // 位置按「此刻」的文档重新找，不靠旧位置映射，编辑后不会贴错行
    return { statuses, decorations: build(tr.state.doc, statuses) }
  },
  provide: f => EditorView.decorations.from(f, value => value.decorations),
})

/** 编辑器扩展：同时是状态字段，测试里用 state.field(imageTransferDecorations) 读装饰集 */
export const imageTransferDecorations = field
