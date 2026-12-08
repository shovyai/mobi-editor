<script setup lang="ts">
import { ChevronDown, ChevronLeft, ImageOff, Plus, Search } from 'lucide-vue-next'
import AccountEntry from '@/components/assets/AccountEntry.vue'
import AssetsDrawer from '@/components/drawers/AssetsDrawer.vue'
import DraftsDrawer from '@/components/drawers/DraftsDrawer.vue'
import { AssetsIcon, DraftIcon, MobiIcon } from '@/components/ui/icon'
import WechatDraftPushButton from '@/components/wechat-draft/WechatDraftPushButton.vue'
import { useAiRewrite } from '@/composables/useAiRewrite'
import { useCopyNudge } from '@/composables/useCopyNudge'
import { useCreateDraft } from '@/composables/useCreateDraft'
import { useEditorCopyActions } from '@/composables/useEditorCopyActions'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { usePostStore } from '@/stores/post'
import { useRenderStore } from '@/stores/render'
import { useUIStore } from '@/stores/ui'
import { countUnsafeClipboardImagesFromHtml, resolveLostImageHint } from '@/utils/clipboard-image-status'
import { store } from '@/utils/storage'
import HeaderUtilities from './HeaderUtilities.vue'
import MoreMenu from './MoreMenu.vue'
import NextStepButton from './NextStepButton.vue'
import SaveState from './SaveState.vue'
import StepTabs from './StepTabs.vue'

const emit = defineEmits([`startCopy`, `endCopy`])

const uiStore = useUIStore()
const postStore = usePostStore()
const renderStore = useRenderStore()
const { step, draftsDrawerOpen, isMobile, draftsQuery, draftsSection } = storeToRefs(uiStore)
const searchRef = ref<HTMLInputElement | null>(null)
const { posts, currentPost, currentPostId } = storeToRefs(postStore)
const { output } = storeToRefs(renderStore)
// 手机 AI 改写审阅期间：顶栏中间是「AI 改写 N 处」，右边是「完成」
const ai = useAiRewrite()
const aiReviewing = computed(() => isMobile.value && ai.active.value)

useCopyNudge()

const { handleCopy } = useEditorCopyActions({
  onStart: () => emit(`startCopy`),
  onEnd: () => emit(`endCopy`),
})

const assetLibraryEnabled = isAssetLibraryEnabled()
const imgHost = store.reactive(`imgHost`, `default`)
const hintEpoch = ref(0)
const outputEpoch = ref(0)
watch(currentPostId, () => {
  hintEpoch.value += 1
})
watch(output, () => {
  outputEpoch.value = hintEpoch.value
}, { immediate: true })
const lostImageCount = computed(() => countUnsafeClipboardImagesFromHtml(output.value))
const lostImageHint = computed(() => resolveLostImageHint({
  outputMatchesCurrentPost: outputEpoch.value === hintEpoch.value,
  count: lostImageCount.value,
  html: output.value,
  imgHost: imgHost.value,
  assetLibraryEnabled,
}))

// 点「图片可能丢失」：有图片空间就去「素材」里处理，没有就打开图床设置
function handleLostImageClick() {
  if (assetLibraryEnabled)
    uiStore.openAssetsPage()
  else
    uiStore.toggleShowUploadImgDialog(true)
}

const title = computed(() => currentPost.value?.title?.trim() || `未命名`)
const draftCount = computed(() => posts.value.length)
const assetsPageOpen = computed(() => step.value === `drafts` && [`images`, `components`, `themes`].includes(draftsSection.value))

const createDraft = useCreateDraft()

// 稿子页顶栏的两种模式：「稿子」（列表）和「素材」（图片 / 组件库 / 主题）。点当前这张不做事
function showDraftsMode() {
  if (assetsPageOpen.value)
    draftsSection.value = `all`
}

function showAssetsMode() {
  if (!assetsPageOpen.value)
    uiStore.openAssetsPage()
}

function onKey(event: KeyboardEvent) {
  // 稿子库 / 素材管理页里按 Esc 返回（在输入框里打字时不抢）
  if (event.key === `Escape` && step.value === `drafts` && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement) && !document.querySelector(`[role=dialog]`)) {
    uiStore.leaveDrafts()
    return
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === `k` && step.value === `drafts` && !assetsPageOpen.value) {
    event.preventDefault()
    searchRef.value?.focus()
    return
  }
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== `o`)
    return
  event.preventDefault()
  if (event.shiftKey)
    uiStore.openAssetsPage()
  else
    uiStore.openDraftsDrawer()
}

onMounted(() => window.addEventListener(`keydown`, onKey, true))
onUnmounted(() => window.removeEventListener(`keydown`, onKey, true))
</script>

<template>
  <header class="mobile-header">
    <button type="button" class="mobile-header__hit" aria-label="稿子和素材" @click="uiStore.toggleMobileLibrary()">
      <MobiIcon :icon="ChevronLeft" :size="20" />
    </button>
    <div v-if="aiReviewing" class="mobile-header__ai" data-ai-mobile-title>
      <b>AI 改写</b>
      <span>{{ ai.reviewItems.value.length }} 处</span>
    </div>
    <div v-else class="mobile-header__steps" role="tablist" aria-label="步骤">
      <button
        type="button"
        role="tab"
        :aria-selected="step === 'write'"
        :class="step === 'write' ? 'is-current' : ''"
        @click="step = 'write'"
      >
        写
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="step === 'layout'"
        :class="step === 'layout' ? 'is-current' : ''"
        @click="step = 'layout'"
      >
        排版
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="step === 'publish'"
        :class="step === 'publish' ? 'is-current' : ''"
        @click="step = 'publish'"
      >
        发布
      </button>
    </div>
    <div class="flex shrink-0 items-center gap-1">
      <button v-if="aiReviewing" type="button" class="mobile-header__done" data-ai-mobile-done @click="ai.finish()">
        完成
      </button>
      <MoreMenu v-else-if="isMobile" @copy-format="handleCopy" />
    </div>
  </header>
  <header v-if="step === 'drafts'" class="hidden h-16 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 bg-mobi-desk px-5 md:grid">
    <div class="flex min-w-0 items-center gap-2">
      <button type="button" class="drafts-back" aria-label="返回" @click="uiStore.leaveDrafts()">
        <MobiIcon :icon="ChevronLeft" :size="20" /> 返回
      </button>
      <span class="logo-mark">
        <img src="/logo.svg" alt="">
      </span>
      <button
        type="button"
        class="lib-chip"
        :class="assetsPageOpen ? '' : 'is-current'"
        :aria-current="assetsPageOpen ? undefined : 'page'"
        aria-label="稿子"
        @click="showDraftsMode"
      >
        <MobiIcon :icon="DraftIcon" :size="14" />
        <span class="hidden xl:inline">稿子</span>
      </button>
      <button
        type="button"
        class="lib-chip"
        :class="assetsPageOpen ? 'is-current' : ''"
        :aria-current="assetsPageOpen ? 'page' : undefined"
        aria-label="素材"
        @click="showAssetsMode"
      >
        <MobiIcon :icon="AssetsIcon" :size="14" />
        <span class="hidden xl:inline">素材</span>
      </button>
    </div>
    <label v-if="!assetsPageOpen" class="drafts-search">
      <MobiIcon :icon="Search" :size="20" class="shrink-0 text-mobi-t2" />
      <input ref="searchRef" v-model="draftsQuery" type="search" placeholder="搜稿子的标题和正文" aria-label="搜稿子的标题和正文">
      <kbd>⌘K</kbd>
    </label>
    <span v-else />
    <div class="flex min-w-0 items-center justify-end gap-2">
      <HeaderUtilities v-if="!isMobile" />
      <Button type="button" size="md" @click="createDraft">
        <MobiIcon :icon="Plus" :size="20" class="mr-1" /> 新建稿子
      </Button>
    </div>
  </header>
  <header v-else class="editor-header hidden h-16 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 bg-mobi-desk px-5 md:grid">
    <div class="flex min-w-0 items-center gap-2">
      <button type="button" class="logo-mark" aria-label="稿子库" @click="step = 'drafts'">
        <img src="/logo.svg" alt="墨笔">
      </button>
      <button
        type="button"
        class="lib-chip"
        :class="draftsDrawerOpen ? 'is-open' : ''"
        :aria-label="`稿子 ${draftCount}`"
        @click="uiStore.openDraftsDrawer()"
      >
        <MobiIcon :icon="DraftIcon" :size="14" />
        <span class="hidden xl:inline">稿子 {{ draftCount }}</span>
        <MobiIcon :icon="ChevronDown" :size="14" class="lib-chip__caret hidden xl:inline" />
      </button>
      <button
        type="button"
        class="lib-chip"
        :class="assetsPageOpen ? 'is-open' : ''"
        aria-label="素材"
        @click="uiStore.openAssetsPage()"
      >
        <MobiIcon :icon="AssetsIcon" :size="14" />
        <span class="hidden xl:inline">素材</span>
      </button>
      <p class="doc-title hidden xl:block">
        {{ title }}
      </p>
    </div>

    <StepTabs />

    <div class="editor-header__actions flex min-w-0 items-center justify-end gap-2">
      <button
        v-if="lostImageHint"
        type="button"
        class="lost-image-chip inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-ctl bg-mobi-caution-soft px-2.5 text-sm text-mobi-caution hover:brightness-95"
        :aria-label="lostImageHint"
        :title="lostImageHint"
        @click="handleLostImageClick"
      >
        <MobiIcon :icon="ImageOff" :size="14" />
        <span class="hidden xl:inline">图片可能丢失</span>
      </button>
      <SaveState />
      <div data-header-account class="flex items-center">
        <AccountEntry :show-trigger="false" />
        <WechatDraftPushButton :show-button="false" />
        <slot name="account" />
      </div>
      <HeaderUtilities v-if="!isMobile" />
      <NextStepButton />
    </div>
  </header>
  <DraftsDrawer />
  <AssetsDrawer v-if="isMobile" />
</template>

<style scoped>
.drafts-back {
  display: inline-flex;
  height: 32px;
  align-items: center;
  gap: 2px;
  padding: 0 10px 0 6px;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-soft);
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

.drafts-back:hover {
  background: var(--mobi-fill-press);
}

.drafts-back:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.drafts-search {
  display: flex;
  height: 36px;
  width: 380px;
  max-width: 100%;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-soft);
}

@media (width < 1280px) {
  .drafts-search {
    width: 220px;
  }
}

.drafts-search input {
  min-width: 0;
  flex: 1;
  border: 0;
  background: transparent;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
  outline: none;
}

.drafts-search:focus-within {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 1px;
}

.drafts-search kbd {
  padding: 0 6px;
  border-radius: var(--mobi-radius-xs);
  background: var(--mobi-field);
  color: var(--mobi-text-tertiary);
  font-family: inherit;
  font-size: var(--mobi-fs-xs);
}

/* 标志：32×32、圆角、朱砂底自带（logo.svg 本身画了底色），加一圈轻阴影 */
.logo-mark {
  display: inline-flex;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  overflow: hidden;
  border-radius: var(--mobi-radius-ctl);
  box-shadow: var(--mobi-elev-fab);
  cursor: pointer;
}

.logo-mark img {
  display: block;
  width: 100%;
  height: 100%;
}

/* 「稿子」「素材」：面板底 + 柔和阴影的小卡片，不再用描边 */
.lib-chip {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-soft);
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

.lib-chip:hover {
  background: var(--mobi-fill-press);
}

.lib-chip.is-open {
  background: var(--mobi-fill-selected);
}

/* 稿子页顶栏里当前所在的模式：柔和阴影上再叠一圈朱砂描边 */
.lib-chip.is-current {
  box-shadow: var(--mobi-elev-soft), 0 0 0 1.5px var(--mobi-primary);
}

.lib-chip:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.lib-chip__caret {
  color: var(--mobi-text-tertiary);
}

.doc-title {
  min-width: 0;
  overflow: hidden;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.mobile-header {
  display: flex;
  height: 52px;
  align-items: center;
  border-bottom: 1px solid var(--mobi-line);
  background: var(--mobi-bg);
  padding: 0 4px;
}

@media (min-width: 768px) {
  .mobile-header {
    display: none;
  }
}

.mobile-header__hit {
  display: inline-flex;
  width: 44px;
  height: 44px;
  align-items: center;
  justify-content: center;
  border: 0;
  background: transparent;
  color: var(--mobi-text);
}

.mobile-header__ai {
  display: flex;
  min-width: 0;
  align-items: baseline;
  gap: 8px;
  margin: 0 auto;
  font-size: var(--mobi-fs-md);
}

.mobile-header__ai b {
  font-weight: 600;
}

.mobile-header__ai span {
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
}

.mobile-header__done {
  height: 38px;
  margin-right: 8px;
  padding: 0 16px;
  border: 0;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-primary-fill);
  color: var(--mobi-text-on-primary);
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
}

.mobile-header__steps {
  display: flex;
  margin: 0 auto;
  padding: 3px;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-soft);
}

.mobile-header__steps button {
  height: 38px;
  min-width: 56px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--mobi-radius-full);
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
  transition:
    background-color var(--mobi-dur-fast) var(--mobi-ease-standard),
    color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.mobile-header__steps button.is-current {
  background: var(--mobi-ink-solid);
  color: var(--mobi-text-on-ink);
}

@media (prefers-reduced-motion: reduce) {
  .mobile-header__steps button {
    transition-duration: 1ms;
  }
}
</style>
