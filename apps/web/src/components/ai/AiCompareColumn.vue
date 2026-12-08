<script setup lang="ts">
import type { CompareRow } from '@/composables/useAiRewrite'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useAiRewrite } from '@/composables/useAiRewrite'
import { useUIStore } from '@/stores/ui'
import { planInlineMarks, sidePieces } from '@/utils/ai/char-diff'
import { playItemsEnter } from '@/utils/motion'
import { vListEnter } from './list-enter'
import './ai-compare.css'

type CompareItem
  = | { type: `row`, key: string, row: CompareRow, foldKey: string | null }
    | { type: `fold`, key: string, count: number, open: boolean }

const KIND_LABEL: Record<CompareRow['kind'], string> = {
  same: `未改动的段`,
  changed: `改写的段`,
  added: `新增的段`,
  removed: `删除的段`,
}

const ai = useAiRewrite()
const uiStore = useUIStore()

const listRef = ref<HTMLElement | null>(null)
/** 「只看改动」开关和选中的行都在 useAiRewrite 里：编辑区顶部的头部（上一处 / 下一处、只看改动）和这里共用 */
const onlyChanged = ai.onlyChanged
const selectedId = ai.selectedRowId
/** 点开过的「未改动」批次：按这一批第一行的 id 记 */
const openFolds = ref<Set<string>>(new Set())
/** 编辑器里点高亮后短暂突出的行 */
const flashId = ref<string | null>(null)
let flashTimer = 0

// 连续的未改动行合成一条摘要；accepted 的行仍按原 kind 算，不当作未改动
const items = computed<CompareItem[]>(() => {
  const result: CompareItem[] = []
  let run: CompareRow[] = []
  function flush() {
    if (!run.length)
      return
    const key = `fold:${run[0].id}`
    const open = openFolds.value.has(key)
    result.push({ type: `fold`, key, count: run.length, open })
    if (open)
      result.push(...run.map(row => ({ type: `row` as const, key: row.id, row, foldKey: key })))
    run = []
  }
  for (const row of ai.compareRows.value) {
    if (onlyChanged.value && row.kind === `same`) {
      run.push(row)
      continue
    }
    flush()
    result.push({ type: `row`, key: row.id, row, foldKey: null })
  }
  flush()
  return result
})

// 逐字标注：只给「改写」且对应有把握、改动不超过一半的行；重写、新增、删除和对应不确定的行只显示文字。
// 每次渲染都会问一遍，LCS 结果按两段文字缓存（对照栏的行很少，缓存只留最近的一批）
const planCache = new Map<string, ReturnType<typeof planInlineMarks>>()
function cellPieces(row: CompareRow, side: `original` | `revised`) {
  if (row.kind !== `changed` || row.confidence === `low`)
    return null
  const key = `${row.original}\u0000${row.revised}`
  let plan = planCache.get(key)
  if (!plan) {
    plan = planInlineMarks(row.original, row.revised)
    if (planCache.size > 200)
      planCache.clear()
    planCache.set(key, plan)
  }
  return plan.mode === `chars` ? sidePieces(plan.pieces, side) : null
}

function toggleFold(key: string) {
  const next = new Set(openFolds.value)
  const opening = !next.delete(key)
  if (opening)
    next.add(key)
  openFolds.value = next
  // 展开时，新露出来的几行也和打开对照栏一样浮起
  if (opening) {
    nextTick(() => {
      const rows = Array.from(listRef.value?.querySelectorAll<HTMLElement>(`[data-ai-compare-row]`) ?? [])
      playItemsEnter(rows.filter(el => el.dataset.foldKey === key))
    })
  }
}

/** 回到编辑区，并在编辑器里选中这一行改后的文字。要等对照栏收起、编辑器重新显示之后再定位 */
async function edit(row: CompareRow) {
  ai.selectRow(row.id)
  ai.setCompareOpen(false)
  await nextTick()
  ai.focusRow(row.id)
}

// 点行只是选中（行内按钮随之出现）。桌面上预览同屏，顺带让预览滚到对应位置；
// 手机上没有预览同屏，也不再一点就跳回编辑区，要改再点「编辑」
function activate(row: CompareRow) {
  ai.selectRow(row.id)
  if (!uiStore.isMobile)
    ai.scrollPreviewToRow(row.id)
}

function restore(row: CompareRow) {
  ai.restoreRow(row.id)
}

function keep(row: CompareRow) {
  ai.keepRow(row.id)
}

function rowElementFor(id: string) {
  return Array.from(listRef.value?.querySelectorAll<HTMLElement>(`[data-ai-compare-row]`) ?? []).find(el => el.dataset.rowId === id)
}

/** 这一行如果被「未改动」摘要折起来了，返回那一批的键 */
function foldKeyOf(id: string): string | null {
  if (!onlyChanged.value)
    return null
  let runStart: string | null = null
  for (const row of ai.compareRows.value) {
    if (row.kind !== `same`) {
      runStart = null
      continue
    }
    runStart ??= row.id
    if (row.id === id)
      return `fold:${runStart}`
  }
  return null
}

// 头部的上一处 / 下一处请求滚到某一行：折起来的先展开，滚进视口后清掉请求（同一行再请求也能再滚）
watch(() => ai.scrollRowId.value, async (id) => {
  if (!id)
    return
  ai.scrollRowId.value = null
  const key = foldKeyOf(id)
  if (key && !openFolds.value.has(key))
    openFolds.value = new Set(openFolds.value).add(key)
  await nextTick()
  const reduce = typeof window.matchMedia === `function` && window.matchMedia(`(prefers-reduced-motion: reduce)`).matches
  rowElementFor(id)?.scrollIntoView?.({ block: `center`, behavior: reduce ? `auto` : `smooth` })
})

// 编辑器里点了黄色高亮：滚到对应行并突出一下。消费后清空，同一处再点一次也能再触发
watch(() => ai.activeRowId.value, async (id) => {
  if (!id)
    return
  ai.activeRowId.value = null
  ai.selectRow(id)
  flashId.value = id
  window.clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => {
    flashId.value = null
  }, 1200)
  await nextTick()
  const target = rowElementFor(id)
  const reduce = typeof window.matchMedia === `function` && window.matchMedia(`(prefers-reduced-motion: reduce)`).matches
  target?.scrollIntoView?.({ block: `center`, behavior: reduce ? `auto` : `smooth` })
})

onBeforeUnmount(() => {
  window.clearTimeout(flashTimer)
})
</script>

<template>
  <section ref="listRef" class="ai-compare" aria-label="原文与改后对照" data-ai-compare>
    <p v-if="!ai.compareRows.value.length" class="ai-compare__empty" data-ai-compare-empty>
      还没有可对照的改动
    </p>
    <template v-else>
      <div class="ai-compare__heads" aria-hidden="true">
        <span>原文</span>
        <span>改后</span>
      </div>
      <div v-list-enter class="ai-compare__list">
        <template v-for="item in items" :key="item.key">
          <button
            v-if="item.type === 'fold'"
            type="button"
            class="ai-compare__fold"
            :aria-expanded="item.open"
            data-ai-compare-fold
            @click="toggleFold(item.key)"
          >
            {{ item.open ? '收起' : '' }}未改动 · {{ item.count }} 段
          </button>
          <div
            v-else
            class="ai-compare__row"
            :class="{
              'is-selected': selectedId === item.row.id,
              'is-flash': flashId === item.row.id,
              'is-kept': item.row.accepted,
            }"
            role="group"
            tabindex="0"
            :aria-label="`${KIND_LABEL[item.row.kind]}，${uiStore.isMobile ? '点一下选中，再点「编辑」回到编辑区修改' : '按回车让预览滚到这里'}`"
            :data-kind="item.row.kind"
            :data-confidence="item.row.confidence"
            :data-row-id="item.row.id"
            :data-fold-key="item.foldKey ?? undefined"
            data-ai-compare-row
            @click="activate(item.row)"
            @keydown.self.enter.prevent="activate(item.row)"
            @keydown.self.space.prevent="activate(item.row)"
          >
            <div class="ai-compare__cols">
              <div class="ai-compare__cell ai-compare__cell--original">
                <span class="ai-compare__tag">原文</span>
                <p v-if="item.row.kind === 'added'" class="ai-compare__placeholder">
                  新增
                </p>
                <p v-else class="ai-compare__text">
                  <template v-if="cellPieces(item.row, 'original')">
                    <template v-for="(piece, index) in cellPieces(item.row, 'original')" :key="index">
                      <del v-if="piece.mark">{{ piece.text }}</del><template v-else>
                        {{ piece.text }}
                      </template>
                    </template>
                  </template><template v-else>
                    {{ item.row.original }}
                  </template>
                </p>
              </div>
              <div class="ai-compare__cell ai-compare__cell--revised">
                <span class="ai-compare__tag">改后</span>
                <p v-if="item.row.kind === 'removed'" class="ai-compare__placeholder">
                  已删
                </p>
                <p v-else class="ai-compare__text">
                  <template v-if="cellPieces(item.row, 'revised')">
                    <template v-for="(piece, index) in cellPieces(item.row, 'revised')" :key="index">
                      <ins v-if="piece.mark">{{ piece.text }}</ins><template v-else>
                        {{ piece.text }}
                      </template>
                    </template>
                  </template><template v-else>
                    {{ item.row.revised }}
                  </template>
                </p>
                <span
                  v-if="item.row.confidence === 'low'"
                  class="ai-compare__uncertain"
                  title="这一行是按顺序对应的，AI 改动较大，仅供参考"
                  data-ai-compare-low
                >对应不确定</span>
                <span v-if="item.row.accepted" class="ai-compare__kept" data-ai-compare-kept>已保留</span>
              </div>
            </div>
            <span class="ai-compare__actions">
              <button
                type="button"
                title="回到编辑区修改这一段"
                :disabled="ai.busy.value"
                data-ai-compare-edit
                @click.stop="edit(item.row)"
              >编辑</button>
              <button
                v-if="(item.row.kind === 'changed' || item.row.kind === 'added') && !item.row.accepted"
                type="button"
                title="接受这一段的改动，去掉高亮；全部撤销时仍会还原"
                :disabled="ai.busy.value"
                data-ai-compare-keep
                @click.stop="keep(item.row)"
              >保留</button>
              <button
                v-if="item.row.kind !== 'same'"
                type="button"
                :disabled="ai.busy.value"
                data-ai-compare-restore
                @click.stop="restore(item.row)"
              >还原这一段</button>
            </span>
          </div>
        </template>
      </div>
    </template>
  </section>
</template>
