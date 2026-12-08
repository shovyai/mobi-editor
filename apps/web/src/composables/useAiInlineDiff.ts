import { computed, onScopeDispose, ref, toRaw, watch } from 'vue'
import { useAiRewrite } from '@/composables/useAiRewrite'
import { useEditorStore } from '@/stores/editor'
import { useUIStore } from '@/stores/ui'
import { readInline, setInlineActions, setInlineViewEffect } from '@/utils/ai/inline-field'
import { buildInlinePlans } from '@/utils/ai/inline-plans'

/**
 * 行内对照的界面层：整篇会话、对照栏收起（行内）时把对照行换算成编辑器里的逐字 / 整段标注推给 CodeMirror；
 * 手机没有对照栏，整篇会话一直是行内，由底部审阅卡（AiReviewCard）逐处审阅。
 * 其余情况（并排、没有会话）清掉。标注里的按钮（还原、保留、编辑、看原文、点正文选中）在这里接到 useAiRewrite。
 */
export function useAiInlineDiff() {
  const ai = useAiRewrite()
  const editorStore = useEditorStore()
  const uiStore = useUIStore()
  const expanded = ref<ReadonlySet<string>>(new Set())

  // 桌面：整篇会话、对照栏收起（行内）；手机没有对照栏，整篇会话一直是行内
  const inline = computed(() => ai.sessionMode.value === `whole` && ai.active.value && (uiStore.isMobile || !ai.compareOpen.value))

  function push() {
    const view = toRaw(editorStore.editor)
    if (!view)
      return
    const plans = inline.value ? buildInlinePlans(ai.compareRows.value, view.state.doc.toString()) : []
    // 没有标注、也没有旧标注要清：不发事务
    if (!plans.length && !readInline(view.state).plans.length)
      return
    view.dispatch({ effects: setInlineViewEffect.of({ plans, selectedId: ai.selectedRowId.value, expanded: expanded.value }) })
  }

  watch([inline, ai.compareRows, ai.selectedRowId, expanded, () => editorStore.editor], push, { flush: `post` })
  // 会话结束后展开状态复位，下一次会话不带着旧的
  watch(() => ai.active.value, (active) => {
    if (!active && expanded.value.size)
      expanded.value = new Set()
  })

  setInlineActions({
    restore: id => ai.restoreRow(id),
    keep: id => ai.keepRow(id),
    edit: id => ai.focusRow(id),
    select: id => ai.selectRow(id),
    toggleOriginal: (id) => {
      const next = new Set(expanded.value)
      if (!next.delete(id))
        next.add(id)
      expanded.value = next
    },
  })
  onScopeDispose(() => setInlineActions(null))
}
