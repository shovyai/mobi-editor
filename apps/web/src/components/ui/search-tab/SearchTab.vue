<script setup lang="ts">
import type { DecorationSet } from '@codemirror/view'
import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'
import { CaseSensitive, ChevronDown, ChevronRight, ChevronUp, Regex, Replace, ReplaceAll, WholeWord, X } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { findPlainMatches, regexFlags } from '@/utils/search-matches'

const props = defineProps<{
  editorView: EditorView
}>()

const showSearchTab = ref(false)
const searchInputRef = ref<{ focus: () => void, select: () => void } | null>(null)

const searchWord = ref(``)
const isRegex = ref(false)
const isCaseSensitive = ref(false)
const findInSelection = ref(false)
const indexOfMatch = ref(0)
const showReplace = ref(false)
const replaceWord = ref(``)
const selectionRange = ref<{ from: number, to: number } | null>(null)
const isMobileViewport = computed(() => window.innerWidth <= 768 || window.matchMedia(`(pointer: coarse)`).matches)

const matchPositions = ref<Array<Array<{ line: number, ch: number }>>>([])
const numberOfMatches = computed(() => {
  return matchPositions.value.length
})

const currentMatchPosition = computed(() => {
  if (!checkMatchNumber())
    return null
  return matchPositions.value[indexOfMatch.value]
})

// 定义高亮样式的 StateEffect
const setSearchHighlights = StateEffect.define<DecorationSet>()

// 创建搜索高亮的 StateField（需要在编辑器初始化时添加）
const searchHighlightField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none
  },
  update(highlights, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setSearchHighlights)) {
        return effect.value
      }
    }
    return highlights
  },
  provide: f => EditorView.decorations.from(f),
})

function focusSearchInput() {
  // 手机上先不自动抢焦点，避免 Safari 误触发键盘/视口位移。
  if (isMobileViewport.value) {
    return
  }

  searchInputRef.value?.focus()
  searchInputRef.value?.select()
}

const runSearch = useDebounceFn(() => {
  matchPositions.value = []

  if (!searchWord.value) {
    clearAllMarks()
    return
  }
  indexOfMatch.value = 0
  findAllMatches()
}, 300)

// 在组件挂载时动态添加 searchHighlightField
onMounted(() => {
  const extras = [
    searchHighlightField,
    EditorView.updateListener.of((update) => {
      if (update.docChanged && showSearchTab.value && searchWord.value)
        runSearch()
    }),
  ]
  if (!props.editorView.state.field(searchHighlightField, false)) {
    props.editorView.dispatch({
      effects: StateEffect.appendConfig.of(extras),
    })
  }
  else {
    props.editorView.dispatch({
      effects: StateEffect.appendConfig.of(extras[1]),
    })
  }
})

watch([searchWord, isRegex, isCaseSensitive, findInSelection], () => {
  runSearch()
})

watch([indexOfMatch, matchPositions], () => {
  markMatch()
})

watch(showSearchTab, async () => {
  if (!showSearchTab.value) {
    clearAllMarks()
    findInSelection.value = false
    selectionRange.value = null
  }
  else {
    // 如果有选中文本，自动启用 find in selection
    const selection = props.editorView.state.selection.main
    if (!selection.empty) {
      findInSelection.value = true
      selectionRange.value = { from: selection.from, to: selection.to }
    }
    markMatch()
    // 等待DOM更新后聚焦输入框，但不触发编辑器失焦
    await nextTick()
    setTimeout(() => {
      focusSearchInput()
    }, 0)
  }
})

function clearAllMarks() {
  // 清除所有搜索高亮
  props.editorView.dispatch({
    effects: setSearchHighlights.of(Decoration.none),
  })
}

function markMatch() {
  // 清除旧的高亮
  const decorations: any[] = []

  // 为所有匹配项添加高亮装饰
  matchPositions.value.forEach((match, idx) => {
    const from = match[0]
    const to = match[1]
    const fromLine = props.editorView.state.doc.line(from.line + 1)
    const toLine = props.editorView.state.doc.line(to.line + 1)
    const fromPos = fromLine.from + from.ch
    const toPos = toLine.from + to.ch

    // 当前选中的匹配项使用不同的样式
    const isCurrentMatch = idx === indexOfMatch.value
    const mark = Decoration.mark({
      class: isCurrentMatch ? `cm-searchMatch-selected` : `cm-searchMatch`,
    })

    decorations.push(mark.range(fromPos, toPos))
  })

  // 应用装饰
  const decorationSet = Decoration.set(decorations, true)
  props.editorView.dispatch({
    effects: setSearchHighlights.of(decorationSet),
  })

  // 滚动到当前匹配位置
  if (matchPositions.value[indexOfMatch.value]?.[0]) {
    const pos = matchPositions.value[indexOfMatch.value][0]
    const docLine = props.editorView.state.doc.line(pos.line + 1)
    const offset = docLine.from + pos.ch
    props.editorView.dispatch({
      selection: { anchor: offset, head: offset },
      scrollIntoView: true,
    })
  }
}

function findAllMatches() {
  if (!searchWord.value || !showSearchTab.value)
    return

  // 确定搜索范围
  let searchFrom = 0
  let searchTo = props.editorView.state.doc.length
  if (findInSelection.value && selectionRange.value) {
    searchFrom = selectionRange.value.from
    searchTo = selectionRange.value.to
  }

  const content = props.editorView.state.sliceDoc(searchFrom, searchTo)
  const searchTerm = searchWord.value
  const _matchPositions: Array<Array<{ line: number, ch: number }>> = []

  if (searchTerm) {
    if (isRegex.value) {
      try {
        const regex = new RegExp(searchTerm, regexFlags(isCaseSensitive.value))
        let match
        // eslint-disable-next-line no-cond-assign
        while ((match = regex.exec(content)) !== null) {
          if (match[0].length === 0) {
            regex.lastIndex++
            continue
          }
          const startPos = match.index + searchFrom
          const endPos = match.index + match[0].length + searchFrom

          const startLineObj = props.editorView.state.doc.lineAt(startPos)
          const endLineObj = props.editorView.state.doc.lineAt(endPos)

          _matchPositions.push([
            { line: startLineObj.number - 1, ch: startPos - startLineObj.from },
            { line: endLineObj.number - 1, ch: endPos - endLineObj.from },
          ])
        }
      }
      catch (e) {
        console.warn(`Invalid Regex`, e)
      }
    }
    else {
      for (const match of findPlainMatches(content, searchTerm, isCaseSensitive.value, searchFrom)) {
        const startLineObj = props.editorView.state.doc.lineAt(match.from)
        const endLineObj = props.editorView.state.doc.lineAt(match.to)
        _matchPositions.push([
          { line: startLineObj.number - 1, ch: match.from - startLineObj.from },
          { line: endLineObj.number - 1, ch: match.to - endLineObj.from },
        ])
      }
    }
  }

  matchPositions.value = _matchPositions
  if (matchPositions.value.length > 0 && indexOfMatch.value >= matchPositions.value.length) {
    indexOfMatch.value = matchPositions.value.length - 1
  }
}

function nextMatch() {
  if (!checkMatchNumber())
    return
  indexOfMatch.value = (indexOfMatch.value + 1) % numberOfMatches.value
}
function prevMatch() {
  if (!checkMatchNumber())
    return
  indexOfMatch.value = (indexOfMatch.value - 1 + numberOfMatches.value) % numberOfMatches.value
}

function toggleShowReplace() {
  showReplace.value = !showReplace.value
}

function toggleRegex() {
  isRegex.value = !isRegex.value
}

function toggleCaseSensitive() {
  isCaseSensitive.value = !isCaseSensitive.value
}

function toggleFindInSelection() {
  if (!findInSelection.value) {
    // 启用时，保存当前选区
    const selection = props.editorView.state.selection.main
    if (!selection.empty) {
      selectionRange.value = { from: selection.from, to: selection.to }
    }
    else {
      // 如果没有选区，使用整个文档
      selectionRange.value = { from: 0, to: props.editorView.state.doc.length }
    }
  }
  else {
    // 禁用时，清除选区
    selectionRange.value = null
  }
  findInSelection.value = !findInSelection.value
}

function closeSearchTab() {
  showSearchTab.value = false
}

function handleSearchInputKeyDown(e: KeyboardEvent) {
  switch (e.key) {
    case `Enter`:
      nextMatch()
      e.preventDefault()
  }
}

function handleReplaceInputKeyDown(e: KeyboardEvent) {
  switch (e.key) {
    case `Enter`:
      handleReplace()
      e.preventDefault()
  }
}

function handleReplace() {
  if (!checkMatchNumber())
    return
  if (!currentMatchPosition.value)
    return

  const from = currentMatchPosition.value[0]
  const to = currentMatchPosition.value[1]
  const fromLine = props.editorView.state.doc.line(from.line + 1)
  const toLine = props.editorView.state.doc.line(to.line + 1)
  const fromPos = fromLine.from + from.ch
  const toPos = toLine.from + to.ch

  let insertText = replaceWord.value
  if (isRegex.value) {
    try {
      const matchedText = props.editorView.state.sliceDoc(fromPos, toPos)
      insertText = matchedText.replace(new RegExp(searchWord.value, regexFlags(isCaseSensitive.value)), replaceWord.value)
    }
    catch (e) {
      console.warn(`Invalid Regex Replacement`, e)
    }
  }

  props.editorView.dispatch({
    changes: { from: fromPos, to: toPos, insert: insertText },
    selection: { anchor: fromPos + insertText.length },
  })
  findAllMatches()
}

function handleReplaceAll() {
  if (!checkMatchNumber())
    return
  if (!currentMatchPosition.value)
    return

  // 从后往前替换，避免位置偏移
  const sortedPositions = [...matchPositions.value].sort((a, b) => {
    if (a[0].line !== b[0].line) {
      return b[0].line - a[0].line
    }
    return b[0].ch - a[0].ch
  })

  const changes = sortedPositions.map((pos: any) => {
    const from = pos[0]
    const to = pos[1]
    const fromLine = props.editorView.state.doc.line(from.line + 1)
    const toLine = props.editorView.state.doc.line(to.line + 1)
    const fromPos = fromLine.from + from.ch
    const toPos = toLine.from + to.ch

    let insertText = replaceWord.value
    if (isRegex.value) {
      try {
        const matchedText = props.editorView.state.sliceDoc(fromPos, toPos)
        insertText = matchedText.replace(new RegExp(searchWord.value, regexFlags(isCaseSensitive.value)), replaceWord.value)
      }
      catch (e) {
        console.warn(`Invalid Regex Replacement`, e)
      }
    }

    return { from: fromPos, to: toPos, insert: insertText }
  })

  props.editorView.dispatch({ changes })
  findAllMatches()
}

// function handleEditorChange() {
//   const debouncedSearch = useDebounceFn(findAllMatches, 300)
//   debouncedSearch()
// }

function setSearchWord(word: string) {
  searchWord.value = word
  if (!showSearchTab.value) {
    showSearchTab.value = true
  }
  else {
    setTimeout(() => {
      focusSearchInput()
    }, 0)
  }
}

/**
 * 打开搜索面板并展开替换功能
 */
function setSearchWithReplace(word: string) {
  searchWord.value = word
  showReplace.value = true
  if (!showSearchTab.value) {
    showSearchTab.value = true
  }
  else {
    setTimeout(() => {
      focusSearchInput()
    }, 0)
  }
}

onUnmounted(() => {
  // 清理搜索高亮
  clearAllMarks()
})

/**
 * 检查是否有匹配项
 * 返回 false 表示没有匹配项
 * 返回 true 表示有匹配项
 */
function checkMatchNumber(): boolean {
  return numberOfMatches.value > 0
}

defineExpose({
  showSearchTab,
  searchWord,
  setSearchWord,
  setSearchWithReplace,
  showReplace,
})
</script>

<template>
  <Transition name="slide-down">
    <div
      v-if="showSearchTab"
      class="bg-background absolute right-0 top-0 z-50 min-w-[300px] w-fit flex gap-1 border rounded-lg px-2 py-1 shadow-md transition-all"
      :class="showReplace ? 'items-start' : 'items-center'"
    >
      <!-- 折叠/展开按钮 -->
      <Button
        variant="ghost"
        size="icon-sm"
        title="切换替换"
        aria-label="切换替换"
        @click="toggleShowReplace"
      >
        <MobiIcon :icon="showReplace ? ChevronDown : ChevronRight" :size="14" />
      </Button>

      <!-- 查找 / 替换主体 -->
      <div class="flex flex-col gap-0.5">
        <!-- 查找行 -->
        <div class="flex items-center gap-1">
          <Input
            ref="searchInputRef"
            v-model="searchWord"
            placeholder="查找"
            class="h-8 w-40 text-sm"
            @keydown="handleSearchInputKeyDown"
          />
          <Button
            variant="ghost"
            size="icon-sm"
            title="区分大小写"
            aria-label="区分大小写"
            :class="{ 'bg-accent': isCaseSensitive }"
            @click="toggleCaseSensitive"
          >
            <MobiIcon :icon="CaseSensitive" :size="14" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="正则表达式"
            aria-label="正则表达式"
            :class="{ 'bg-accent': isRegex }"
            @click="toggleRegex"
          >
            <MobiIcon :icon="Regex" :size="14" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="在选区内查找"
            aria-label="在选区内查找"
            :class="{ 'bg-accent': findInSelection }"
            @click="toggleFindInSelection"
          >
            <MobiIcon :icon="WholeWord" :size="14" />
          </Button>
          <span class="w-10 select-none text-center text-xs tabular-nums">
            {{ numberOfMatches ? indexOfMatch + 1 : 0 }}/{{ numberOfMatches }}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            title="上一处"
            aria-label="上一处"
            @click="prevMatch"
          >
            <MobiIcon :icon="ChevronUp" :size="14" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="下一处"
            aria-label="下一处"
            @click="nextMatch"
          >
            <MobiIcon :icon="ChevronDown" :size="14" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="关闭"
            aria-label="关闭"
            @click="closeSearchTab"
          >
            <MobiIcon :icon="X" :size="14" />
          </Button>
        </div>

        <!-- 替换行（可折叠） -->
        <div v-if="showReplace" class="flex items-center gap-1">
          <Input
            v-model="replaceWord"
            placeholder="替换"
            class="h-8 w-40 text-sm"
            @keydown="handleReplaceInputKeyDown"
          />
          <Button
            variant="ghost"
            size="icon-sm"
            title="替换"
            aria-label="替换"
            @click="handleReplace"
          >
            <MobiIcon :icon="Replace" :size="14" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="全部替换"
            aria-label="全部替换"
            @click="handleReplaceAll"
          >
            <MobiIcon :icon="ReplaceAll" :size="14" />
          </Button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped lang="less">
.slide-down-enter-active,
.slide-down-leave-active {
  transition: transform var(--mobi-dur-base) var(--mobi-ease-standard), opacity var(--mobi-dur-base) var(--mobi-ease-standard);
}
.slide-down-enter-from,
.slide-down-leave-to {
  transform: translateY(-100%);
  opacity: 0;
}
</style>

<style lang="less">
/* 搜索匹配项高亮样式（全局，不使用 scoped） */
.cm-searchMatch {
  background-color: rgba(255, 237, 100, 0.4);
  border-radius: 2px;
  box-shadow: 0 0 0 1px rgba(255, 193, 7, 0.3);
}

.cm-searchMatch-selected {
  background-color: rgba(255, 152, 0, 0.6);
  border-radius: 2px;
  box-shadow: 0 0 0 2px rgba(255, 152, 0, 0.8);
  font-weight: 500;
}

/* 暗色主题适配 */
.dark .cm-searchMatch {
  background-color: rgba(255, 235, 59, 0.3);
  box-shadow: 0 0 0 1px rgba(255, 235, 59, 0.4);
}

.dark .cm-searchMatch-selected {
  background-color: rgba(255, 152, 0, 0.5);
  box-shadow: 0 0 0 2px rgba(255, 152, 0, 0.7);
}
</style>
