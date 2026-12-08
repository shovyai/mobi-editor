/**
 * AI 对照「行内」模式的编辑器标注：把 inline-plans 算出的计划画在原文位置上。
 * 改了几个字的行：新增的字加暖黄底，删掉的字以划线小块插在原位（不是文档里的字）；
 * 重写的段整段加底色，行尾有「看原文」；新增的段整段标成新增；删除的段在原位显示被删的文字，带「还原」；
 * 选中的那一处加描边，下面出现「还原 / 保留 / 编辑」。
 * 只负责画：计划由界面层（composables/useAiInlineDiff.ts）算好用 setInlineViewEffect 推进来，文档内容不会被改动。
 */
import type { Extension, Text } from '@codemirror/state'
import type { DecorationSet } from '@codemirror/view'
import type { InlinePlan } from './inline-plans'
import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'

export interface InlineView {
  plans: InlinePlan[]
  /** 当前选中的行（对照行 id） */
  selectedId: string | null
  /** 展开了「看原文」的行 */
  expanded: ReadonlySet<string>
}

export interface InlineActions {
  restore: (id: string) => void
  keep: (id: string) => void
  edit: (id: string) => void
  toggleOriginal: (id: string) => void
  /** 点了正文里的某一处：选中它 */
  select: (id: string) => void
}

export const setInlineViewEffect = StateEffect.define<InlineView>()

let actions: InlineActions | null = null
/** 标注里的按钮点了之后调谁，由界面层提供（它知道怎么还原、保留） */
export function setInlineActions(next: InlineActions | null) {
  actions = next
}

const EMPTY_VIEW: InlineView = { plans: [], selectedId: null, expanded: new Set() }

function button(label: string, className: string, onClick: () => void) {
  const el = document.createElement(`button`)
  el.type = `button`
  el.className = className
  el.textContent = label
  el.addEventListener(`click`, (event) => {
    event.preventDefault()
    onClick()
  })
  return el
}

class DeletedWidget extends WidgetType {
  constructor(private readonly text: string) {
    super()
  }

  eq(other: DeletedWidget) {
    return other.text === this.text
  }

  toDOM() {
    const el = document.createElement(`span`)
    el.className = `cm-ai-del`
    el.textContent = this.text
    el.setAttribute(`aria-label`, `AI 删掉的字：${this.text}`)
    return el
  }

  ignoreEvent() {
    return true
  }
}

class OriginalToggleWidget extends WidgetType {
  constructor(private readonly id: string, private readonly open: boolean) {
    super()
  }

  eq(other: OriginalToggleWidget) {
    return other.id === this.id && other.open === this.open
  }

  toDOM() {
    const el = button(this.open ? `收起原文` : `看原文`, `cm-ai-original-toggle`, () => actions?.toggleOriginal(this.id))
    el.setAttribute(`aria-expanded`, String(this.open))
    return el
  }

  ignoreEvent() {
    return true
  }
}

class OriginalBlockWidget extends WidgetType {
  constructor(private readonly text: string) {
    super()
  }

  eq(other: OriginalBlockWidget) {
    return other.text === this.text
  }

  toDOM() {
    const el = document.createElement(`div`)
    el.className = `cm-ai-original`
    const label = document.createElement(`span`)
    label.className = `cm-ai-block-label`
    label.textContent = `原文`
    const body = document.createElement(`p`)
    body.textContent = this.text
    el.append(label, body)
    return el
  }

  ignoreEvent() {
    return true
  }
}

class RemovedBlockWidget extends WidgetType {
  constructor(private readonly id: string, private readonly text: string, private readonly focused: boolean) {
    super()
  }

  eq(other: RemovedBlockWidget) {
    return other.id === this.id && other.text === this.text && other.focused === this.focused
  }

  toDOM() {
    const el = document.createElement(`div`)
    el.className = this.focused ? `cm-ai-removed cm-ai-removed--focus` : `cm-ai-removed`
    const label = document.createElement(`span`)
    label.className = `cm-ai-block-label`
    label.textContent = `AI 删掉了这一段`
    const body = document.createElement(`p`)
    body.textContent = this.text
    el.append(label, body, button(`还原`, `cm-ai-actions__btn`, () => actions?.restore(this.id)))
    return el
  }

  ignoreEvent() {
    return true
  }
}

class ActionsWidget extends WidgetType {
  constructor(private readonly plan: InlinePlan) {
    super()
  }

  eq(other: ActionsWidget) {
    const a = this.plan
    const b = other.plan
    return a.id === b.id && a.mode === b.mode && a.changes === b.changes
  }

  toDOM() {
    const { id, mode, changes } = this.plan
    const el = document.createElement(`div`)
    el.className = `cm-ai-actions`
    el.setAttribute(`role`, `group`)
    el.setAttribute(`aria-label`, `这一处的操作`)
    const info = document.createElement(`span`)
    info.className = `cm-ai-actions__info`
    info.textContent = mode === `chars` ? `改了 ${changes} 处词句` : mode === `added` ? `新增的段` : `整段改写`
    el.append(
      button(`还原`, `cm-ai-actions__btn`, () => actions?.restore(id)),
      button(`保留`, `cm-ai-actions__btn cm-ai-actions__btn--keep`, () => actions?.keep(id)),
      button(`编辑`, `cm-ai-actions__btn`, () => actions?.edit(id)),
      info,
    )
    return el
  }

  ignoreEvent() {
    return true
  }
}

function build(view: InlineView, doc: Text): DecorationSet {
  const ranges: Array<ReturnType<Decoration[`range`]>> = []
  for (const plan of view.plans) {
    const focused = plan.id === view.selectedId
    if (plan.mode === `removed`) {
      const at = Math.min(plan.from, doc.length)
      ranges.push(Decoration.widget({ widget: new RemovedBlockWidget(plan.id, plan.original, focused), block: true, side: at === 0 ? -1 : 1 }).range(at))
      continue
    }
    const to = Math.min(plan.to, doc.length)
    const from = Math.min(plan.from, to)
    if (plan.mode === `chars`) {
      for (const range of plan.ins) {
        if (range.to > range.from && range.to <= doc.length)
          ranges.push(Decoration.mark({ class: `cm-ai-ins` }).range(range.from, range.to))
      }
      for (const del of plan.dels) {
        if (del.pos <= doc.length)
          ranges.push(Decoration.widget({ widget: new DeletedWidget(del.text), side: -1 }).range(del.pos))
      }
    }
    else if (to > from) {
      ranges.push(Decoration.mark({ class: plan.mode === `added` ? `cm-ai-added` : `cm-ai-whole` }).range(from, to))
    }
    if (plan.mode === `whole`) {
      const open = view.expanded.has(plan.id)
      ranges.push(Decoration.widget({ widget: new OriginalToggleWidget(plan.id, open), side: 1 }).range(to))
      if (open)
        ranges.push(Decoration.widget({ widget: new OriginalBlockWidget(plan.original), block: true, side: 2 }).range(to))
    }
    if (focused) {
      const first = doc.lineAt(from).number
      const last = doc.lineAt(to).number
      for (let number = first; number <= last; number++)
        ranges.push(Decoration.line({ class: `cm-ai-focus` }).range(doc.line(number).from))
      ranges.push(Decoration.widget({ widget: new ActionsWidget(plan), block: true, side: 3 }).range(to))
    }
  }
  return Decoration.set(ranges, true)
}

interface InlineValue {
  view: InlineView
  decorations: DecorationSet
}

const inlineField = StateField.define<InlineValue>({
  create: () => ({ view: EMPTY_VIEW, decorations: Decoration.none }),
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setInlineViewEffect))
        return { view: effect.value, decorations: build(effect.value, transaction.newDoc) }
    }
    // 打字、还原等文档改动：标注的位置跟着走，等界面层按新的对照行重新推一份
    return transaction.docChanged ? { view: value.view, decorations: value.decorations.map(transaction.changes) } : value
  },
  provide: field => [
    EditorView.decorations.from(field, value => value.decorations),
    EditorView.contentAttributes.compute([field], state => ({ class: state.field(field).view.plans.length ? `cm-ai-inline-on` : `` })),
  ],
})

/** 光标（点击位置）落在哪一处的区间里（含两端）；落在外面返回 null */
export function pickPlanAt(plans: readonly InlinePlan[], pos: number): InlinePlan | null {
  return plans.find(plan => plan.mode !== `removed` && plan.from <= pos && pos <= plan.to) ?? null
}

// 点正文里的某一处就选中它（操作条随之出现）；没有标注时不量坐标，普通编辑的每次点击都走这里
const inlineClick = EditorView.domEventHandlers({
  click(event, view) {
    const plans = view.state.field(inlineField, false)?.view.plans
    if (!plans?.length)
      return false
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
    const hit = pos === null ? null : pickPlanAt(plans, pos)
    if (hit)
      actions?.select(hit.id)
    return false
  },
})

export function readInline(state: { field: <T>(field: StateField<T>) => T }): InlineView {
  return state.field(inlineField).view
}

const inlineTheme = EditorView.baseTheme({
  // 有行内标注时整句黄底（revision-field 画的）退场，改由逐字 / 整段标注代替
  '.cm-ai-inline-on .cm-ai-revision': { backgroundColor: `transparent` },
  '.cm-ai-ins, .cm-ai-whole': { backgroundColor: `var(--mobi-mark)`, borderRadius: `2px` },
  '.cm-ai-added': { backgroundColor: `var(--mobi-tint-mint)`, borderRadius: `2px` },
  '.cm-ai-del': {
    backgroundColor: `var(--mobi-danger-soft)`,
    borderRadius: `2px`,
    color: `var(--mobi-danger)`,
    textDecoration: `line-through`,
    textDecorationColor: `var(--mobi-danger)`,
  },
  '.cm-ai-focus': { backgroundColor: `var(--mobi-fill-selected)`, boxShadow: `inset 3px 0 0 var(--mobi-mark-bar)` },
  '.cm-ai-original-toggle': {
    marginLeft: `8px`,
    padding: `0 10px`,
    border: `0`,
    borderRadius: `999px`,
    backgroundColor: `var(--mobi-field)`,
    color: `var(--mobi-text-secondary)`,
    cursor: `pointer`,
    fontSize: `12px`,
    lineHeight: `22px`,
    verticalAlign: `middle`,
  },
  '.cm-ai-original, .cm-ai-removed': {
    margin: `4px 0 8px`,
    padding: `10px 14px`,
    borderRadius: `var(--mobi-radius-card)`,
    backgroundColor: `var(--mobi-surface-sunken)`,
    color: `var(--mobi-text-secondary)`,
    fontSize: `14px`,
    lineHeight: `1.7`,
  },
  '.cm-ai-original p, .cm-ai-removed p': { margin: `2px 0 0`, whiteSpace: `pre-wrap` },
  '.cm-ai-removed p': { textDecoration: `line-through`, textDecorationColor: `var(--mobi-danger)` },
  '.cm-ai-removed--focus': { boxShadow: `inset 0 0 0 1.5px var(--mobi-mark-bar)` },
  '.cm-ai-block-label': { color: `var(--mobi-text-tertiary)`, fontSize: `12px` },
  '.cm-ai-actions': { display: `flex`, alignItems: `center`, gap: `6px`, margin: `0 0 10px`, padding: `8px 0 0` },
  '.cm-ai-actions__btn': {
    padding: `0 12px`,
    border: `0`,
    borderRadius: `999px`,
    backgroundColor: `var(--mobi-surface-raised)`,
    boxShadow: `var(--mobi-elev-soft)`,
    color: `var(--mobi-text)`,
    cursor: `pointer`,
    fontSize: `12px`,
    fontWeight: `600`,
    lineHeight: `26px`,
  },
  '.cm-ai-actions__btn--keep': { backgroundColor: `var(--mobi-ink-solid)`, boxShadow: `none`, color: `var(--mobi-text-on-ink)` },
  // 手机：审阅卡里有同样的「还原 / 保留」和「看原文」，正文里不再重复
  '@media (max-width: 768px)': {
    '.cm-ai-actions': { display: `none` },
    '.cm-ai-original-toggle': { display: `none` },
  },
  '.cm-ai-actions__info': { marginLeft: `auto`, color: `var(--mobi-text-tertiary)`, fontSize: `12px` },
})

export function aiInlineDiff(): Extension {
  return [inlineField, inlineClick, inlineTheme]
}
