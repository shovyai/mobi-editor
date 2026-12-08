<script setup lang="ts">
import type { BlockPreset, BlockState, ParsedBlock } from '@/utils/blocks/types'
import { armBlockFieldEditJoin, resetBlockFieldEditJoin } from '@mobi/shared/editor'
import { Minus, Plus, RotateCcw, Trash2, Type } from 'lucide-vue-next'
import BlockPresetCardList from '@/components/library/BlockPresetCardList.vue'
import { MobiIcon } from '@/components/ui/icon'
import { filterVisibleBlockPresets } from '@/config/retired-features'
import { useAccountProfileStore } from '@/stores/accountProfile'
import { useBlockSelectionStore } from '@/stores/blockSelection'
import { useBlockTrialStore } from '@/stores/blockTrial'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { useRenderStore } from '@/stores/render'
import { useUIStore } from '@/stores/ui'
import { rankPresetsByRecent } from '@/utils/account-profile'
import { attachBlockSourceKind } from '@/utils/blocks/floating-bar'
import { blockStateToPlainMarkdown } from '@/utils/blocks/plain-markdown'
import {
  BLOCK_FONT_SCALE_OPTIONS,
  blockCategories,
  buildBlockMarkup,
  DEFAULT_BLOCK_FONT_SCALE,
  parseBlockEntries,
} from '@/utils/blocks/registry'
import { trackEvent } from '@/utils/telemetry'
import { applyWechatPreviewTextureDowngradeToHtml } from '@/utils/wechat-preview'

const props = withDefaults(defineProps<{
  categoryId?: string
  mode?: `library` | `inspector`
}>(), {
  categoryId: `heading`,
  mode: `library`,
})

const { mode } = toRefs(props)

const editorStore = useEditorStore()
const profileStore = useAccountProfileStore()
const blockSelectionStore = useBlockSelectionStore()
const blockTrialStore = useBlockTrialStore()
const postStore = usePostStore()
const renderStore = useRenderStore()
const uiStore = useUIStore()
const { selection: blockSelection } = storeToRefs(blockSelectionStore)
const category = computed(() => blockCategories.find(item => item.id === props.categoryId) ?? blockCategories[0])
const recentPresetIds = computed(() => profileStore.currentProfile?.recentBlockPresets ?? [])
// 退场的板块预设不进选择列表（config/retired-features.ts）；正在编辑的那块还留着，它的定义也还在 category.presets 里
const presets = computed(() => rankPresetsByRecent(
  filterVisibleBlockPresets(category.value.presets, [blockSelection.value?.presetId]),
  recentPresetIds.value,
))
const selectedPresetId = ref(presets.value[0].id)
const state = reactive<BlockState>({
  ...category.value.createDefaultState(presets.value[0]),
  fontScale: DEFAULT_BLOCK_FONT_SCALE,
})
const editingRange = ref<{ from: number, to: number } | null>(null)

const selectedPreset = computed(() => category.value.presets.find(preset => preset.id === selectedPresetId.value) ?? presets.value[0])
const previewMarkup = computed(() => applyWechatPreviewTextureDowngradeToHtml(
  buildBlockMarkup(selectedPreset.value, state, true),
))
const fontScale = computed({
  get: () => Number(state.fontScale ?? DEFAULT_BLOCK_FONT_SCALE),
  set: value => state.fontScale = value,
})

/**
 * 缩略图直接渲染板块本体，再整体缩到栏宽。
 *
 * 之前这里是一个「色块 + 竖条 + 名字前四个字」的占位，20 个预设长得完全一样，
 * 只有取自 palette 的颜色不同，挑样式只能靠读描述。
 *
 * 用 `zoom` 而不是 `transform: scale`：缩放要参与布局，否则外层留下原始高度的空白。
 */
const content = computed(() => postStore.currentPost?.content ?? editorStore.getContent())
const existingBlocks = computed(() => parseBlockEntries(content.value).filter(block => block.category === category.value.id))
const showCustomBlockThemeNote = computed(() => {
  return Boolean(editingRange.value && blockSelection.value?.presetId)
})

watch(selectedPreset, (preset) => {
  const next = category.value.createDefaultState(preset)
  Object.keys(next).forEach((key) => {
    if (!(key in state)) {
      state[key] = next[key]
    }
  })
})

watch([category, blockSelection], ([nextCategory, selection]) => {
  if (!selection || selection.category !== nextCategory.id) {
    const preset = nextCategory.presets[0]
    selectedPresetId.value = preset.id
    Object.assign(state, nextCategory.createDefaultState(preset), { fontScale: DEFAULT_BLOCK_FONT_SCALE })
    editingRange.value = null
    return
  }

  const preset = selection.presetId
    ? nextCategory.presets.find(item => item.id === selection.presetId)
    : nextCategory.presets[0]
  if (!preset) {
    return
  }

  selectedPresetId.value = preset.id
  Object.assign(state, nextCategory.createDefaultState(preset), selection.state)
  editingRange.value = { from: selection.from, to: selection.to }
}, { immediate: true })

function applyPreset(preset: BlockPreset, options: { trial?: boolean, source?: `float` | `library` | `inspector` } = {}) {
  selectedPresetId.value = preset.id
  const next = category.value.createDefaultState(preset)
  Object.keys(next).forEach((key) => {
    if (!(key in state))
      state[key] = next[key]
  })

  const trial = !uiStore.isMobile && options.trial !== false && Boolean(editingRange.value)

  if (trial) {
    blockTrialStore.applyPreset(preset, {
      source: options.source ?? `library`,
      state: { ...state },
    })
    return
  }

  if (editingRange.value) {
    beginFieldEditSession()
    writeBlock(preset, `${category.value.name}板块已换成「${preset.name}」`)
    return
  }

  writeBlock(preset, `已插入「${preset.name}」，可继续修改内容`)
}

function applyPresetToAllSameKind() {
  blockTrialStore.applyPresetToAllSameKind(selectedPreset.value, { ...state })
}

let persistTimer: ReturnType<typeof setTimeout> | undefined

function selectPreset(preset: BlockPreset) {
  clearTimeout(persistTimer)
  if (editingRange.value && preset.id === selectedPresetId.value) {
    return
  }

  const previous = selectedPreset.value
  selectedPresetId.value = preset.id
  uiStore.openBlockInspector()

  const next = category.value.createDefaultState(preset)
  Object.keys(next).forEach((key) => {
    if (!(key in state)) {
      state[key] = next[key]
    }
  })

  if (editingRange.value) {
    applyPreset(preset, { trial: true, source: `library` })
    return
  }

  if (previous.id !== preset.id) {
    Object.assign(state, next)
  }
  writeBlock(preset, `已插入「${preset.name}」，可继续修改内容`)
}

function resetState() {
  Object.assign(state, category.value.createDefaultState(selectedPreset.value), { fontScale: DEFAULT_BLOCK_FONT_SCALE })
  persistEditingBlock()
}

function stepFontScale(direction: -1 | 1) {
  const currentIndex = BLOCK_FONT_SCALE_OPTIONS.findIndex(value => value === fontScale.value)
  const safeIndex = currentIndex >= 0 ? currentIndex : 2
  const nextIndex = Math.min(BLOCK_FONT_SCALE_OPTIONS.length - 1, Math.max(0, safeIndex + direction))
  fontScale.value = BLOCK_FONT_SCALE_OPTIONS[nextIndex]
  persistEditingBlock()
}

function setFontScale(value: number) {
  fontScale.value = value
  persistEditingBlock()
}

let fieldEditSessionActive = false

function beginFieldEditSession() {
  fieldEditSessionActive = false
  resetBlockFieldEditJoin()
}

function schedulePersist() {
  clearTimeout(persistTimer)
  persistTimer = setTimeout(persistEditingBlock, 320)
}

onUnmounted(() => {
  clearTimeout(persistTimer)
  beginFieldEditSession()
})

watch(() => blockSelection.value?.from, (from, previous) => {
  if (from !== previous && !blockTrialStore.isActive)
    beginFieldEditSession()
})

watch(() => uiStore.isOpenRightSlider, (open) => {
  if (!open)
    beginFieldEditSession()
})

function updateField(key: string, value: string | number) {
  state[key] = String(value ?? ``)
  schedulePersist()
}

function persistEditingBlock() {
  if (editingRange.value) {
    writeBlock(selectedPreset.value, undefined, {
      composeHistory: fieldEditSessionActive,
      trial: blockTrialStore.isActive,
    })
    fieldEditSessionActive = true
    armBlockFieldEditJoin()
  }
}

function editBlock(block: ParsedBlock) {
  const preset = category.value.presets.find(item => item.id === block.presetId)
  if (!preset) {
    toast.error(`该板块预设已不可用`)
    return
  }
  blockSelectionStore.select({
    category: block.category,
    from: block.from,
    to: block.to,
    presetId: block.presetId,
    state: { ...block.state },
    title: block.title,
  })
  uiStore.openBlockInspector()
}

// 删除时连带吃掉板块前后的空行，否则正文里会留下越积越多的空白
function removeRange(from: number, to: number) {
  const current = editorStore.getContent()
  let start = from
  let end = to
  while (start > 0 && /[\t ]/.test(current[start - 1])) {
    start -= 1
  }
  while (end < current.length && /[\t ]/.test(current[end])) {
    end += 1
  }
  if (current[start - 1] === `\n` && current[end] === `\n`) {
    end += 1
  }
  persistContent(`${current.slice(0, start)}${current.slice(end)}`)
}

function deleteBlock(block: ParsedBlock) {
  removeRange(block.from, block.to)
  if (blockSelection.value?.from === block.from) {
    blockSelectionStore.clear()
  }
  editingRange.value = null
  toast.success(`已删除「${block.title || category.value.name}」`)
}

function deleteSelected() {
  if (!editingRange.value) {
    return
  }
  removeRange(editingRange.value.from, editingRange.value.to)
  editingRange.value = null
  blockSelectionStore.clear()
  Object.assign(state, category.value.createDefaultState(selectedPreset.value))
  toast.success(`已删除当前${category.value.name}板块`)
}

function restoreToPlainMarkdown() {
  if (blockTrialStore.isActive || blockSelection.value?.presetId) {
    blockTrialStore.restoreToPlainMarkdown()
    editingRange.value = null
    return
  }
  if (!editingRange.value) {
    return
  }

  const markdown = blockStateToPlainMarkdown(category.value.id, state)
  const { from, to } = editingRange.value
  const current = editorStore.getContent()
  persistContent(`${current.slice(0, from)}${markdown}${current.slice(to)}`)
  editingRange.value = null
  blockSelectionStore.clear()
  toast.success(`已还原为普通文本，会跟随当前主题`)
}

function persistContent(nextContent: string, options: { preserveBlockSelection?: boolean } = {}) {
  editorStore.importContent(nextContent, options)
  if (postStore.currentPost) {
    postStore.updatePostContent(postStore.currentPost.id, nextContent)
  }
  renderStore.render(nextContent)
}

function syncBlockSelection(preset: BlockPreset, range: { from: number, to: number }) {
  blockSelectionStore.select({
    category: category.value.id,
    from: range.from,
    to: range.to,
    presetId: preset.id,
    state: { ...state },
    title: String(state.title ?? state.quote ?? state.item1 ?? preset.name),
    sourceKind: blockSelection.value?.sourceKind,
    sourceOrdinal: blockSelection.value?.sourceOrdinal,
  })
}

function writeBlock(preset: BlockPreset, message?: string, options: { composeHistory?: boolean, trial?: boolean } = {}) {
  if (!options.trial)
    profileStore.rememberBlockPreset(preset.id)
  const markup = attachBlockSourceKind(
    buildBlockMarkup(preset, state),
    blockSelection.value?.sourceKind,
  )
  if (message && !options.trial) {
    trackEvent(`block_apply`, { category: preset.category, preset: preset.id })
  }

  if (editingRange.value) {
    const { from, to } = editingRange.value
    const nextRange = editorStore.replaceRange(from, to, markup, {
      preserveBlockSelection: true,
      composeHistory: options.trial ? true : Boolean(options.composeHistory && !message), // composeHistory: true
    })
    editingRange.value = nextRange ?? { from, to: from + markup.length }
    const nextContent = editorStore.getContent()
    if (postStore.currentPost) {
      postStore.updatePostContent(postStore.currentPost.id, nextContent)
    }
    renderStore.render(nextContent)
    syncBlockSelection(preset, editingRange.value)
    if (message) {
      toast.success(message)
    }
    return
  }

  const insertedRange = editorStore.insertBlockAtEnd(markup, { preserveBlockSelection: true })
  const nextContent = editorStore.getContent()
  if (postStore.currentPost) {
    postStore.updatePostContent(postStore.currentPost.id, nextContent)
  }
  renderStore.render(nextContent)

  editingRange.value = insertedRange ?? null
  if (editingRange.value) {
    syncBlockSelection(preset, editingRange.value)
  }
  if (message) {
    toast.success(message)
  }
}

defineExpose({
  applyPreset,
  applyPresetToAllSameKind,
})
</script>

<template>
  <div class="heading-block-workspace" :class="`heading-block-workspace--${mode}`">
    <section v-if="mode === 'library'" class="heading-block-section">
      <div class="heading-block-section__head">
        <div>
          <h3>选择{{ category.name }}样式</h3>
          <p>{{ editingRange ? '点任意样式，原地替换当前板块。' : '点任意样式，插到文末。' }}</p>
          <p v-if="showCustomBlockThemeNote">
            这一块是单独处理的，所以还是它自己的颜色。
            <button type="button" class="heading-block-restore" @click="restoreToPlainMarkdown">
              还原为普通文本
            </button>
          </p>
        </div>
        <span class="heading-block-count">{{ presets.length }} 种</span>
      </div>

      <BlockPresetCardList
        :presets="presets"
        :selected-id="selectedPresetId"
        :recent-ids="recentPresetIds"
        :favorite-ids="profileStore.currentProfile?.favoriteBlockPresets ?? []"
        :show-favorite="false"
        @select="selectPreset"
      />
    </section>

    <section v-if="mode === 'inspector'" class="heading-block-section heading-block-inspector">
      <div class="heading-block-section__head">
        <div>
          <h3>{{ editingRange ? '编辑当前板块' : '填写内容' }}</h3>
          <p>{{ editingRange ? '文字和字号会实时同步到正文与预览。' : '点上方任意样式即可直接生成。' }}</p>
          <p v-if="showCustomBlockThemeNote">
            这一块是单独处理的，所以还是它自己的颜色。
            <button type="button" class="heading-block-restore" @click="restoreToPlainMarkdown">
              还原为普通文本
            </button>
          </p>
        </div>
        <Button variant="ghost" size="sm" @click="resetState">
          <MobiIcon :icon="RotateCcw" :size="14" class="mr-2" />
          重置
        </Button>
      </div>

      <div class="heading-block-fields">
        <div v-for="field in selectedPreset.fields" :key="field.key" class="grid gap-2">
          <Label :for="`heading-block-${field.key}`">{{ field.label }}</Label>
          <Textarea
            v-if="field.type === 'textarea'"
            :id="`heading-block-${field.key}`"
            :model-value="state[field.key] as string"
            :placeholder="field.placeholder"
            @update:model-value="updateField(field.key, $event)"
          />
          <Input
            v-else
            :id="`heading-block-${field.key}`"
            :model-value="state[field.key] as string"
            :placeholder="field.placeholder"
            @update:model-value="updateField(field.key, $event)"
          />
        </div>
      </div>

      <div class="heading-block-type-scale">
        <div class="heading-block-type-scale__label">
          <MobiIcon :icon="Type" />
          <span>
            <strong>组件字号</strong>
            <small>同时调整组件内部文字，装饰比例保持协调</small>
          </span>
        </div>
        <div class="heading-block-type-scale__control">
          <button type="button" title="缩小组件文字" @click="stepFontScale(-1)">
            <MobiIcon :icon="Minus" :size="14" />
          </button>
          <button
            v-for="option in BLOCK_FONT_SCALE_OPTIONS"
            :key="option"
            type="button"
            :class="{ active: option === fontScale }"
            @click="setFontScale(option)"
          >
            {{ Math.round(option * 100) }}%
          </button>
          <button type="button" title="放大组件文字" @click="stepFontScale(1)">
            <MobiIcon :icon="Plus" :size="14" />
          </button>
        </div>
      </div>

      <div class="heading-block-preview">
        <div v-html="previewMarkup" />
      </div>

      <div v-if="editingRange" class="heading-block-actions">
        <Button class="flex-1" variant="outline" @click="deleteSelected">
          <MobiIcon :icon="Trash2" :size="14" class="mr-2" />
          删除当前板块
        </Button>
      </div>
    </section>

    <section v-if="mode === 'library' && existingBlocks.length" class="heading-block-section">
      <div class="heading-block-section__head">
        <div>
          <h3>正文中的{{ category.name }}板块</h3>
          <p>点条目回填编辑，点垃圾桶从正文里移除。</p>
        </div>
        <span class="heading-block-count">{{ existingBlocks.length }} 个</span>
      </div>
      <div
        v-for="block in existingBlocks"
        :key="`${block.from}-${block.presetId}`"
        class="heading-block-existing"
      >
        <button type="button" class="heading-block-existing__main" @click="editBlock(block)">
          <span>{{ block.title }}</span>
          <small>编辑板块</small>
        </button>
        <button
          type="button"
          class="heading-block-existing__remove"
          title="从正文中删除"
          @click.stop="deleteBlock(block)"
        >
          <MobiIcon :icon="Trash2" :size="14" />
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped lang="less">
.heading-block-workspace {
  display: grid;
  gap: 1rem;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
}

.heading-block-section {
  padding: 1rem;
  border: 1px solid hsl(var(--border) / 0.78);
  border-radius: 24px;
  background: hsl(var(--background) / 0.9);
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
}

.heading-block-inspector {
  padding: 0.85rem;
  border-radius: 16px;
}

.heading-block-inspector .heading-block-preview {
  display: none;
}

.heading-block-section__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.9rem;
}

.heading-block-section__head h3 {
  margin: 0;
  font-size: var(--mobi-fs-md);
  font-weight: 700;
}

.heading-block-section__head p {
  margin: 0.3rem 0 0;
  font-size: var(--mobi-fs-sm);
  line-height: 1.5;
  color: hsl(var(--muted-foreground));
}

.heading-block-restore {
  display: inline;
  margin-left: 0.35rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: hsl(var(--primary));
  font-size: inherit;
  line-height: inherit;
  text-decoration: underline;
  text-underline-offset: 0.16em;
  cursor: pointer;
}

.heading-block-count {
  padding: 0.28rem 0.58rem;
  border-radius: 999px;
  background: hsl(var(--secondary));
  font-size: var(--mobi-fs-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: hsl(var(--muted-foreground));
}

.heading-block-type-scale {
  display: grid;
  gap: 0.65rem;
  margin-top: 0.9rem;
  padding: 0.8rem;
  border: 1px solid hsl(var(--border));
  border-radius: 14px;
  background: hsl(var(--secondary) / 0.35);
}

.heading-block-type-scale__label {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  color: hsl(var(--foreground));
}

.heading-block-type-scale__label span {
  display: grid;
}

.heading-block-type-scale__label strong {
  font-size: var(--mobi-fs-sm);
}

.heading-block-type-scale__label small {
  margin-top: 0.15rem;
  font-size: var(--mobi-fs-xs);
  color: hsl(var(--muted-foreground));
}

.heading-block-type-scale__control {
  display: flex;
  overflow: hidden;
  border: 1px solid hsl(var(--border));
  border-radius: 10px;
  background: hsl(var(--background));
}

.heading-block-type-scale__control button {
  display: inline-flex;
  flex: 1;
  min-width: 2rem;
  height: 2rem;
  align-items: center;
  justify-content: center;
  border: 0;
  border-left: 1px solid hsl(var(--border));
  background: transparent;
  font-size: var(--mobi-fs-sm);
  color: hsl(var(--muted-foreground));
  cursor: pointer;
}

.heading-block-type-scale__control button:first-child {
  border-left: 0;
}

.heading-block-type-scale__control button:hover,
.heading-block-type-scale__control button.active {
  background: hsl(var(--foreground));
  color: hsl(var(--background));
}

.heading-block-preset-grid {
  display: grid;
  gap: 0.65rem;
}

.heading-block-preset {
  display: grid;
  gap: 0.4rem;
  padding: 0.4rem;
  border: 1px solid hsl(var(--border));
  border-radius: 14px;
  text-align: left;
  background: hsl(var(--background));
  transition: border-color var(--mobi-dur-fast) var(--mobi-ease-standard), box-shadow var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.heading-block-preset:hover,
.heading-block-preset--active {
  border-color: hsl(var(--ring));
  box-shadow: 0 0 0 2px hsl(var(--accent) / 0.3);
}

.heading-block-preset__thumb {
  position: relative;
  max-height: 11rem;
  padding: 0.5rem 0.6rem;
  border-radius: 10px;
  background: #ffffff;
  overflow: hidden;
}

.paste-caveat-badge {
  position: absolute;
  top: 0.35rem;
  right: 0.35rem;
  z-index: 2;
  padding: 0.08rem 0.32rem;
  border-radius: 999px;
  background: hsl(24 9% 13% / 0.82);
  color: hsl(40 22% 95%);
  font-size: var(--mobi-fs-xs);
  line-height: 1.4;
  letter-spacing: 0.01em;
}

/* 裁掉高板块的下沿。不溢出时这层白到白的渐变看不出来，所以不用判断是否溢出 */
.heading-block-preset__thumb::after {
  content: '';
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 1.6rem;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0), #ffffff);
  pointer-events: none;
}

.heading-block-preset__canvas {
  width: 375px;
}

.heading-block-preset__canvas :deep(.md-block) {
  margin: 0 !important;
}

.heading-block-preset__meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0 0.15rem;
}

.heading-block-preset__recent {
  flex-shrink: 0;
  padding: 0.04rem 0.32rem;
  border-radius: 999px;
  background: hsl(var(--secondary));
  font-size: var(--mobi-fs-xs);
  font-style: normal;
  color: hsl(var(--muted-foreground));
}

.heading-block-preset__meta strong {
  overflow: visible;
  font-size: var(--mobi-fs-sm);
  white-space: normal;
}

.heading-block-preset__meta span {
  overflow: hidden;
  flex: 1;
  font-size: var(--mobi-fs-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: hsl(var(--muted-foreground));
}

.heading-block-fields {
  display: grid;
  gap: 0.75rem;
}

.heading-block-preview {
  margin: 1rem 0;
  padding: 0.8rem;
  border-radius: 18px;
  background: #ffffff;
}

.heading-block-existing {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: 0.55rem;
  padding: 0.75rem 0.85rem;
  border: 1px solid hsl(var(--border));
  border-radius: 14px;
  background: hsl(var(--background));
  text-align: left;
}

.heading-block-existing__main {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  text-align: left;
}

.heading-block-existing span {
  overflow: hidden;
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.heading-block-existing small {
  font-size: var(--mobi-fs-xs);
  white-space: nowrap;
  color: hsl(var(--muted-foreground));
}

.heading-block-existing__remove {
  display: flex;
  width: 1.75rem;
  height: 1.75rem;
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  color: hsl(var(--muted-foreground));
  transition: color var(--mobi-dur-fast) var(--mobi-ease-standard), background-color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.heading-block-existing__remove:hover {
  background: hsl(var(--destructive) / 0.12);
  color: hsl(var(--destructive));
}

.heading-block-actions {
  display: flex;
  gap: 0.5rem;
}
</style>
