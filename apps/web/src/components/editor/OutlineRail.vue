<script setup lang="ts">
import type { OutlinePair } from '@/utils/ai/outline-align'
import { EditorView } from '@codemirror/view'
import { useAiRewrite } from '@/composables/useAiRewrite'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { planInlineMarks, sidePieces } from '@/utils/ai/char-diff'
import { rowForHeading } from '@/utils/ai/outline-align'
import { activeOutlineIndex, parseOutline } from '@/utils/outline'

// 字数和阅读时长由写页算好传进来，目录面板底部只负责显示
defineProps<{ charCount: number, minutes: number }>()

// 写页左侧固定的目录：跟着正文里的标题走，点一下，编辑区滚到那一行
const editorStore = useEditorStore()
const postStore = usePostStore()
const { currentPost } = storeToRefs(postStore)

const items = computed(() => parseOutline(currentPost.value?.content ?? ``))
const cursorPos = ref(0)
let detach: (() => void) | null = null

function syncFromView() {
  const view = editorStore.editor
  if (!view)
    return
  const top = view.scrollDOM.scrollTop
  // 滚动时看顶端那一行，打字时看光标：谁更靠近编辑就用谁
  cursorPos.value = view.lineBlockAtHeight(top + 24).from
}

function attach(view: EditorView | undefined | null) {
  detach?.()
  detach = null
  if (!view)
    return
  const onScroll = () => syncFromView()
  view.scrollDOM.addEventListener(`scroll`, onScroll, { passive: true })
  detach = () => view.scrollDOM.removeEventListener(`scroll`, onScroll)
  syncFromView()
}

watch(() => editorStore.editor, view => attach(view as EditorView | undefined), { immediate: true })
onUnmounted(() => detach?.())

const active = computed(() => activeOutlineIndex(items.value, cursorPos.value))

// AI 并排对照时目录变成「原标题 / 改后标题」两列，和对照栏一行一对；行内时恢复单列
const ai = useAiRewrite()
const review = computed(() => ai.sessionMode.value === `whole` && ai.active.value && ai.compareOpen.value)

function pairRowId(pair: OutlinePair) {
  return rowForHeading(ai.compareRows.value, pair)
}

/** 改了几个字的标题逐字标注，重写的标题（改动超过一半）整条标；只有「改」的行才有片段 */
function titlePieces(pair: OutlinePair, side: `original` | `revised`) {
  if (pair.kind !== `changed` || !pair.original || !pair.revised)
    return null
  const plan = planInlineMarks(pair.original.title, pair.revised.title)
  return plan.mode === `chars` ? sidePieces(plan.pieces, side) : null
}

function jumpPair(pair: OutlinePair) {
  const id = pairRowId(pair)
  if (!id)
    return
  ai.selectRow(id)
  ai.scrollRowId.value = id
}

function jump(from: number) {
  const view = editorStore.editor
  if (!view)
    return
  const pos = Math.min(from, view.state.doc.length)
  view.dispatch({
    selection: { anchor: pos },
    effects: EditorView.scrollIntoView(pos, { y: `start`, yMargin: 24 }),
  })
  view.focus()
  cursorPos.value = pos
}
</script>

<template>
  <nav class="outline-rail" aria-label="目录">
    <p class="outline-rail__label">
      目录
    </p>
    <template v-if="review">
      <div class="outline-rail__pairs-head" aria-hidden="true">
        <span>原标题</span>
        <span>改后标题</span>
      </div>
      <ul v-if="ai.outlinePairs.value.length" class="outline-rail__list">
        <li v-for="pair in ai.outlinePairs.value" :key="pair.key">
          <button
            type="button"
            class="outline-rail__pair"
            :class="{ 'is-active': pairRowId(pair) !== null && pairRowId(pair) === ai.selectedRowId.value }"
            :data-kind="pair.kind"
            @click="jumpPair(pair)"
          >
            <span class="outline-rail__cell">
              <template v-if="titlePieces(pair, 'original')"><template v-for="(piece, index) in titlePieces(pair, 'original')" :key="index"><del v-if="piece.mark">{{ piece.text }}</del><template v-else>{{ piece.text }}</template></template></template>
              <del v-else-if="pair.kind === 'changed' || pair.kind === 'removed'">{{ pair.original?.title }}</del>
              <template v-else-if="pair.original">{{ pair.original.title }}</template>
              <em v-else>—</em>
            </span>
            <span class="outline-rail__cell">
              <template v-if="titlePieces(pair, 'revised')"><template v-for="(piece, index) in titlePieces(pair, 'revised')" :key="index"><ins v-if="piece.mark">{{ piece.text }}</ins><template v-else>{{ piece.text }}</template></template></template>
              <ins v-else-if="pair.kind === 'changed' || pair.kind === 'added'">{{ pair.revised?.title }}</ins>
              <template v-else-if="pair.revised">{{ pair.revised.title }}</template>
              <em v-else>已删</em>
            </span>
          </button>
        </li>
      </ul>
      <p v-else class="outline-rail__empty">
        这篇稿子没有标题
      </p>
    </template>
    <ul v-else-if="items.length" class="outline-rail__list">
      <li v-for="(item, index) in items" :key="`${item.from}-${index}`">
        <button
          type="button"
          class="outline-rail__item"
          :class="{ 'is-active': index === active }"
          :style="{ paddingLeft: `${(Math.min(item.level, 4) - 1) * 12 + 12}px` }"
          :aria-current="index === active ? 'location' : undefined"
          @click="jump(item.from)"
        >
          {{ item.title }}
        </button>
      </li>
    </ul>
    <p v-else class="outline-rail__empty">
      写下标题后，这里会出现目录
    </p>
    <div class="outline-rail__stats">
      <div>
        <b>{{ charCount }}</b>
        <span>字</span>
      </div>
      <div>
        <b>{{ minutes }}</b>
        <span>分钟读完</span>
      </div>
    </div>
  </nav>
</template>

<style scoped>
/* 目录是写页左边的一张浮起面板：和排版页的左栏同一套圆角、阴影、底色。宽度是 --outline-w，AI 并排对照时会加宽 */
.outline-rail {
  position: absolute;
  z-index: 5;
  top: 0;
  bottom: 0;
  left: 0;
  display: flex;
  width: var(--outline-w, 232px);
  flex-direction: column;
  overflow: hidden;
  border-radius: var(--mobi-radius-panel);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-ambient);
  transition: width var(--mobi-dur-emphasis) var(--mobi-ease-emphasis);
}

.outline-rail__label {
  padding: 18px 18px 8px;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
}

.outline-rail__list {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 10px 8px;
  scrollbar-width: thin;
}

.outline-rail__item {
  display: block;
  width: 100%;
  padding: 7px 8px 7px 12px;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  line-height: 20px;
  text-align: left;
  cursor: pointer;
}

.outline-rail__item:hover {
  background: var(--mobi-fill-press);
  color: var(--mobi-text);
}

.outline-rail__item.is-active {
  background: var(--mobi-field);
  color: var(--mobi-text);
  font-weight: 600;
}

.outline-rail__item:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: -2px;
}

.outline-rail__pairs-head {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  padding: 0 22px 6px;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
}

.outline-rail__pair {
  display: grid;
  width: 100%;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  align-items: start;
  padding: 8px 12px;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: transparent;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
  line-height: 1.5;
  text-align: left;
  cursor: pointer;
}

.outline-rail__pair:hover {
  background: var(--mobi-fill-press);
}

.outline-rail__pair.is-active {
  background: var(--mobi-field);
}

.outline-rail__pair:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: -2px;
}

.outline-rail__cell {
  min-width: 0;
  overflow-wrap: anywhere;
}

.outline-rail__cell del {
  color: var(--mobi-danger);
  text-decoration: line-through;
  text-decoration-color: var(--mobi-danger);
}

.outline-rail__cell ins {
  border-radius: var(--mobi-radius-xs);
  background: var(--mobi-mark);
  text-decoration: none;
}

.outline-rail__cell em {
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
  font-style: normal;
}

.outline-rail__empty {
  flex: 1;
  padding: 0 18px;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-sm);
}

.outline-rail__stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 12px;
}

.outline-rail__stats div {
  padding: 10px 12px;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-surface-sunken);
}

.outline-rail__stats b {
  display: block;
  font-size: var(--mobi-fs-xl);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.outline-rail__stats span {
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
}

@media (prefers-reduced-motion: reduce) {
  .outline-rail {
    transition-duration: 1ms;
  }
}
</style>
