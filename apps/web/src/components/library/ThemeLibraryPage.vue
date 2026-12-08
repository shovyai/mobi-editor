<script setup lang="ts">
import type { ThemeName } from '@mobi/shared/configs'
import type { LibrarySubFilter } from '@/utils/library'
import { useElementSize, useWindowSize } from '@vueuse/core'
import { Check, Sparkles, Star } from 'lucide-vue-next'
import ThemeSampleFrame from '@/components/theme/ThemeSampleFrame.vue'
import { MobiIcon } from '@/components/ui/icon'
import { AI_LAYOUT_ENABLED, openAiLayout } from '@/composables/useAiGate'
import { useLibraryPageMode } from '@/composables/useLibraryPageMode'
import { useThemeChange } from '@/composables/useThemeChange'
import { useThemeUndo } from '@/composables/useThemeUndo'
import { isFeatureRetired, librarySearchPlaceholder, shouldStartThemeTrial } from '@/config/retired-features'
import { themeRecommendationConfig } from '@/config/theme-recommendation'
import { createThemeRecommendationSession, recommendationContentSignature, recommendationScopeAction, THEME_RECOMMEND_CONFIRM_TEXT, themeRecommendApplyProps } from '@/services/theme-recommendation'
import { useAccountProfileStore } from '@/stores/accountProfile'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { useThemeStore } from '@/stores/theme'
import { useUIStore } from '@/stores/ui'
import {
  bucketSearchLength,
  countThemesByCategory,
  filterThemeLibrary,
  libraryCardThemeSource,
  readLibraryActivity,
  rememberLibraryActivity,
  writeLibraryActivity,
} from '@/utils/library'
import { trackError, trackEvent } from '@/utils/telemetry'
import { THEME_PAGE_GRID, themeCardGap, themeCardGrid, themeCardMin, themeTint } from '@/utils/theme-card'
import { themeDecisionBadges } from '@/utils/theme-decision'
import { buildThemeLibrarySamples } from '@/utils/theme-sample'
import { viewportTier } from '@/utils/workspace-layout'
import LayoutLeftSwitch from './LayoutLeftSwitch.vue'
import LibraryColumn from './LibraryColumn.vue'

// 模板里用的是 setup 绑定，常量先落成局部变量
const aiLayoutEnabled = AI_LAYOUT_ENABLED

const themeStore = useThemeStore()
const editorStore = useEditorStore()
const postStore = usePostStore()
const profileStore = useAccountProfileStore()
const { theme, favoriteThemes, recentThemes } = storeToRefs(themeStore)
const uiStore = useUIStore()
const { step, isMobile } = storeToRefs(uiStore)
const { pageMode } = useLibraryPageMode()
const { commitTheme, previewTheme, restoreThemeIfLeft } = useThemeChange()
// 提示状态是共用的：桌面画在预览头左侧（CodemirrorEditor.vue），手机仍是这里的固定浮层
const { state: themeUndo, show: showThemeUndo, undo: undoTheme, clear: clearThemeUndo } = useThemeUndo()

const themeRecommendationEnabled = themeRecommendationConfig.enabled
const session = createThemeRecommendationSession({
  enabled: themeRecommendationConfig.enabled,
  endpoint: themeRecommendationConfig.endpoint,
  readMarkdown: () => editorStore.getContent(),
  confirm: message => window.confirm(message),
  track: trackEvent,
  trackError,
})
const recommendation = ref(session.view())
const stopRecommendation = session.subscribe(() => {
  recommendation.value = session.view()
})

const searchQuery = ref(``)
// 搜索框退场（config/retired-features.ts）后输入框不画，残留的词也不参与过滤，免得列表被无声筛空、又没处清
const effectiveQuery = computed(() => isFeatureRetired(`librarySearch`) ? `` : searchQuery.value)
const category = ref(`all`)
const sub = ref<LibrarySubFilter>(`all`)
const listRef = ref<HTMLElement | null>(null)

// 排版页桌面和素材页（页面模式）：色块托缩略图的卡片网格。手机仍是原来的行布局（贴底主题条归第 6 批）
const tiles = computed(() => (step.value === `layout` || pageMode.value) && !isMobile.value)
const { width: listWidth } = useElementSize(listRef)
const { width: windowWidth } = useWindowSize()
const tier = computed(() => viewportTier(windowWidth.value))
// 列数交给 CSS 的 auto-fill，这里只量出缩略图要缩放多少，让卡片放大时缩略图等比放大
const gridStyle = computed(() => {
  if (!tiles.value)
    return undefined
  // 素材页卡片大得多：列规则在样式里（260px / 16px），这里按同一套数字量出缩略图缩放。
  // ThemeSampleFrame 自己声明了 --theme-sample-scale，容器上的值继承不进去，所以另用 --theme-card-scale 交给样式
  if (pageMode.value)
    return { '--theme-card-scale': String(themeCardGrid(listWidth.value, tier.value, THEME_PAGE_GRID).scale) }
  return {
    '--theme-card-min': `${themeCardMin(tier.value)}px`,
    '--theme-card-gap': `${themeCardGap(tier.value)}px`,
    '--theme-sample-scale': String(themeCardGrid(listWidth.value, tier.value).scale),
  }
})

// 退场的主题不进选择器，但正在用的那套还留着，免得当前主题在列表里凭空消失
const keepIds = computed(() => [theme.value])
const samples = computed(() => buildThemeLibrarySamples([], keepIds.value))
const sampleMap = computed(() => new Map(samples.value.flatMap(group => group.themes.map(item => [item.id, item]))))

const categories = computed(() => countThemesByCategory(undefined, undefined, keepIds.value))
const subFilters = computed(() => {
  const items: Array<{ id: LibrarySubFilter, label: string, count?: number }> = [
    { id: `all`, label: `全部` },
    { id: `recent`, label: `最近`, count: recentThemes.value.length || undefined },
    { id: `favorite`, label: `收藏`, count: favoriteThemes.value.length },
  ]
  if (!recommendation.value.showRecommendedSub)
    return items
  return [{ id: `recommended` as const, label: `适合这篇` }, ...items]
})

function themeFilter(query = effectiveQuery.value) {
  return {
    category: category.value,
    sub: sub.value,
    query,
    recent: recentThemes.value,
    favorites: favoriteThemes.value,
    recommendedIds: recommendation.value.themeIds,
    keepIds: keepIds.value,
  }
}

const visibleThemes = computed(() => filterThemeLibrary(themeFilter()))

const visibleSamples = computed(() => visibleThemes.value
  .map((option) => {
    const item = sampleMap.value.get(option.value)
    if (!item)
      return null
    return {
      ...item,
      desc: option.desc,
      explanation: sub.value === `recommended` ? recommendation.value.explanations[option.value] ?? `` : ``,
      badges: themeDecisionBadges(item.id),
    }
  })
  .filter((item): item is NonNullable<typeof item> => Boolean(item)))

const allCount = computed(() => categories.value.find(item => item.id === `all`)?.count ?? 0)

watch(category, (value) => {
  trackEvent(`library_filter`, { kind: `category`, value })
})

watch(sub, (value) => {
  trackEvent(`library_filter`, { kind: `sub`, value })
})

watch(searchQuery, (value) => {
  const trimmed = value.trim()
  if (trimmed.length < 1)
    return
  const hits = filterThemeLibrary(themeFilter(trimmed))
  trackEvent(`library_search`, {
    length: bucketSearchLength(trimmed.length),
    hits: hits.length > 0 ? `some` : `none`,
  })
})

function isFavorite(id: string) {
  return favoriteThemes.value.includes(id)
}

function isRecent(id: string) {
  return recentThemes.value.includes(id)
}

function recordActivity(id: string, via: `recent` | `favorite`) {
  writeLibraryActivity(rememberLibraryActivity(readLibraryActivity(), {
    kind: `theme`,
    id,
    via,
  }))
}

function onFavorite(id: string) {
  const on = themeStore.toggleFavoriteTheme(id)
  trackEvent(`library_favorite`, { type: `theme`, on })
  if (on)
    recordActivity(id, `favorite`)
}

// 悬停 / 聚焦试穿：排版步骤本来就不试穿；试穿入口退场后任何步骤都不开始。点卡片直接换主题不受影响
function startHoverTrial(id: ThemeName) {
  if (step.value === `layout` || !shouldStartThemeTrial())
    return
  void previewTheme(id, libraryCardThemeSource(sub.value))
}

function onRecommend() {
  void session.request()
}

function commitLibraryTheme(id: ThemeName) {
  const from = theme.value
  if (sub.value === `recommended`) {
    const rank = recommendation.value.themeIds.indexOf(id) + 1
    if (rank > 0)
      trackEvent(`theme_recommend_apply`, themeRecommendApplyProps(id, rank))
    commitTheme(id, `recommendation`)
  }
  else {
    commitTheme(id, `library`)
  }
  recordActivity(id, `recent`)
  if (step.value === `layout` && from !== id) {
    const label = sampleMap.value.get(id)?.label ?? id
    showThemeUndo(from, label)
  }
}

watch(() => recommendation.value.showRecommendedSub, (show) => {
  if (show) {
    category.value = `all`
    searchQuery.value = ``
    sub.value = `recommended`
    return
  }
  if (sub.value === `recommended`)
    sub.value = `all`
})

watch(
  () => ({
    postId: postStore.currentPostId,
    profileId: profileStore.currentProfileId,
    // 编辑器实例不会因为打字更换，getContent() 本身不会触发监听。
    // 停手约 300ms 后正文写回当前文章，这里用那份内容判断签名。
    signature: recommendationContentSignature(postStore.currentPost?.content ?? ``),
    phase: recommendation.value.phase,
  }),
  (next, previous) => {
    if (!previous)
      return
    if (recommendationScopeAction(previous, next) === `keep`)
      return
    session.clear()
  },
)

onUnmounted(() => {
  clearThemeUndo()
  session.clear()
  stopRecommendation()
})

function scrollCurrentIntoView() {
  const current = listRef.value?.querySelector<HTMLElement>(`[data-library-theme="${theme.value}"]`)
  current?.scrollIntoView({ block: `nearest` })
}

watch([theme, visibleSamples], () => {
  nextTick(scrollCurrentIntoView)
}, { immediate: true })
</script>

<template>
  <LibraryColumn
    v-model:search="searchQuery"
    v-model:category="category"
    v-model:sub="sub"
    :flat-tabs="step === 'layout'"
    title="主题"
    :meta="step === 'layout' ? `${allCount}` : `${allCount} 套`"
    :search-placeholder="librarySearchPlaceholder(step === 'layout' ? `找主题：中式、科技、留白…` : `搜名称或用途`)"
    :categories="categories"
    :sub-filters="subFilters"
  >
    <template v-if="step === 'layout'" #top>
      <LayoutLeftSwitch />
    </template>
    <template #head>
      <div v-if="themeRecommendationEnabled" class="theme-recommend" data-theme-recommend>
        <div class="theme-recommend__row">
          <button
            type="button"
            class="theme-recommend__button"
            data-theme-recommend-button
            :disabled="recommendation.phase === 'loading'"
            @click="onRecommend"
          >
            为这篇推荐
          </button>
          <details class="theme-recommend__note">
            <summary>发送说明</summary>
            <p>{{ THEME_RECOMMEND_CONFIRM_TEXT }}</p>
          </details>
        </div>
        <p v-if="recommendation.statusText" class="theme-recommend__status" data-theme-recommend-status>
          {{ recommendation.statusText }}
        </p>
        <p v-if="recommendation.diagnostic" class="theme-recommend__status" data-theme-recommend-diagnostic>
          {{ recommendation.diagnostic }}
        </p>
      </div>
      <!-- 桌面端的 AI 排版入口在预览头最右边（CodemirrorEditor.vue），这里只给手机的主题面板留一个 -->
      <div v-if="aiLayoutEnabled && step === 'layout' && isMobile" class="ai-layout-entry" data-ai-layout-entry>
        <button type="button" class="ai-layout-entry__button" @click="openAiLayout()">
          <MobiIcon :icon="Sparkles" :size="14" />
          AI 排版
        </button>
        <p class="ai-layout-entry__hint">
          让 AI 挑板块、推荐主题，先预览再写入，不改你的文字。
        </p>
      </div>
    </template>
    <div
      ref="listRef"
      class="theme-library"
      :class="{ 'theme-library--rows': step === 'layout' && !tiles, 'theme-library--tiles': tiles }"
      :style="gridStyle"
    >
      <p v-if="visibleSamples.length === 0" class="theme-library__empty">
        没有匹配的主题
      </p>
      <div
        v-for="item in visibleSamples"
        :key="item.id"
        class="theme-library__card"
        :data-library-theme="item.id"
        :data-active="theme === item.id"
        @pointerenter="startHoverTrial(item.id)"
        @pointerleave="step === 'layout' ? null : restoreThemeIfLeft($event)"
      >
        <button
          type="button"
          class="theme-library__main"
          :title="item.label"
          @focus="startHoverTrial(item.id)"
          @blur="step === 'layout' ? null : restoreThemeIfLeft($event)"
          @click="commitLibraryTheme(item.id)"
          @keydown.enter.prevent="commitLibraryTheme(item.id)"
          @keydown.space.prevent="commitLibraryTheme(item.id)"
        >
          <span class="theme-library__tile" :data-tint="themeTint(item.id)">
            <ThemeSampleFrame
              :scope-id="item.scopeId"
              :markup="item.markup"
              size="library"
            />
            <span class="theme-library__badge" aria-hidden="true">
              <MobiIcon :icon="Check" :size="14" />
            </span>
          </span>
          <span class="theme-library__meta">
            <span class="theme-library__label">{{ item.label }}</span>
            <span v-if="item.explanation" class="theme-library__explain" data-theme-recommend-explanation>{{ item.explanation }}</span>
            <span v-if="item.explanation || step === 'layout'" class="theme-library__desc">{{ item.desc }}</span>
            <span v-if="item.badges.length" class="theme-library__badges">
              <span v-for="badge in item.badges" :key="badge" class="theme-library__pill">{{ badge }}</span>
            </span>
            <span
              v-if="theme === item.id || isRecent(item.id) || isFavorite(item.id)"
              class="theme-library__marks"
            >
              <span v-if="theme === item.id" class="theme-library__pill">当前</span>
              <span v-if="isRecent(item.id)" class="theme-library__pill">最近</span>
              <span v-if="isFavorite(item.id)" class="theme-library__pill">收藏</span>
            </span>
          </span>
        </button>
        <button
          type="button"
          class="theme-library__star"
          :data-on="isFavorite(item.id)"
          :title="isFavorite(item.id) ? `取消收藏` : `收藏`"
          @click.stop="onFavorite(item.id)"
        >
          <MobiIcon :icon="Star" :size="14" :fill="isFavorite(item.id) ? `currentColor` : `none`" />
        </button>
        <span v-if="step === 'layout' && !tiles && theme === item.id" class="theme-library__current" aria-hidden="true" />
      </div>
    </div>
  </LibraryColumn>
  <div v-if="step === 'layout' && isMobile && themeUndo" class="theme-undo" role="status">
    <span>已换成「{{ themeUndo.label }}」</span>
    <button type="button" @click="undoTheme">
      撤销
    </button>
  </div>
</template>

<style lang="less" scoped>
.theme-library {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.theme-library--rows {
  grid-template-columns: 1fr;
}

// 色块是纯背景，rows 布局（手机）里它不存在
.theme-library__tile {
  display: contents;
}

.theme-library__badge {
  display: none;
}

// 排版页桌面：卡片 = 色块托着缩略图 + 下面一行名字和说明。列数 auto-fill，缩略图缩放在脚本里随卡宽算
.theme-library--tiles {
  grid-template-columns: repeat(auto-fill, minmax(var(--theme-card-min), 1fr));
  gap: var(--theme-card-gap);
  padding: 4px 6px 6px;
}

.theme-library--tiles .theme-library__card {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.theme-library--tiles .theme-library__card[data-active='true'] {
  border: 0;
  box-shadow: none;
}

.theme-library--tiles .theme-library__main {
  padding: 0;
  gap: 8px;
}

.theme-library--tiles .theme-library__tile {
  position: relative;
  display: block;
  overflow: hidden;
  aspect-ratio: 5 / 5.4;
  padding: 7% 7% 0;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-tint-sand);
  transition: transform var(--mobi-dur-base) var(--mobi-ease-standard), box-shadow var(--mobi-dur-base) var(--mobi-ease-standard);
}

.theme-library--tiles .theme-library__tile[data-tint='mint'] {
  background: var(--mobi-tint-mint);
}

.theme-library--tiles .theme-library__tile[data-tint='butter'] {
  background: var(--mobi-tint-butter);
}

.theme-library--tiles .theme-library__tile[data-tint='peri'] {
  background: var(--mobi-tint-peri);
}

.theme-library--tiles .theme-library__tile[data-tint='blush'] {
  background: var(--mobi-tint-blush);
}

.theme-library--tiles .theme-library__card:hover .theme-library__tile {
  transform: translateY(-2px);
  box-shadow: var(--mobi-elev-soft);
}

.theme-library--tiles .theme-library__card[data-active='true'] .theme-library__tile {
  box-shadow: 0 0 0 2px var(--mobi-primary);
}

// 缩略图是一张白纸，贴着色块底边，上缘圆角
.theme-library--tiles .theme-library__tile :deep(.theme-sample-frame) {
  height: 100%;
  border-radius: 12px 12px 0 0;
  background: var(--mobi-paper);
  box-shadow: 0 6px 18px rgba(36, 33, 30, 0.12);
}

.theme-library--tiles .theme-library__badge {
  position: absolute;
  top: 10px;
  right: 10px;
  display: grid;
  width: 22px;
  height: 22px;
  place-items: center;
  border-radius: 50%;
  background: var(--mobi-primary-fill);
  color: var(--mobi-text-on-primary);
  transform: scale(0);
  transition: transform var(--mobi-dur-emphasis) var(--mobi-ease-seal);
}

.theme-library--tiles .theme-library__card[data-active='true'] .theme-library__badge {
  transform: scale(1);
}

// 素材页（页面模式）：卡片比排版页大，列数由面板宽度决定（约 1100 宽 3 列，1920 档 4 列，2560 档 5 列）
.library-column--page .theme-library--tiles {
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

// 缩略图按卡宽等比放大：scale 在脚本里随卡宽算（--theme-card-scale），样式把它交给缩略图
.library-column--page .theme-library--tiles .theme-library__tile :deep(.theme-sample-frame) {
  --theme-sample-scale: var(--theme-card-scale);
}

.library-column--page .theme-recommend {
  margin-top: 12px;
}

.library-column--page .theme-library__empty {
  margin: 48px 0;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-md);
}

.theme-library--tiles .theme-library__meta {
  padding: 0 2px;
}

.theme-library--tiles .theme-library__label {
  font-weight: 600;
}

.theme-library--tiles .theme-library__marks,
.theme-library--tiles .theme-library__badges {
  display: none;
}

.theme-library--tiles .theme-library__desc {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-xs);
}

// 星标放到色块的左上角，悬停或已收藏才出现（右上角留给选中的对勾）
.theme-library--tiles .theme-library__star {
  top: 10px;
  right: auto;
  left: 10px;
  opacity: 0;
  transition: opacity var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.theme-library--tiles .theme-library__card:hover .theme-library__star,
.theme-library--tiles .theme-library__star:focus-visible,
.theme-library--tiles .theme-library__star[data-on='true'] {
  opacity: 1;
}

.theme-library--rows .theme-library__card {
  flex-direction: row;
  align-items: center;
  border-radius: 8px;
}

.theme-library--rows .theme-library__card[data-active='true'] {
  border-color: transparent;
  background: var(--mobi-fill-selected);
  box-shadow: none;
}

.theme-library--rows .theme-library__main {
  flex-direction: row;
  align-items: center;
  gap: 10px;
}

.theme-library--rows .theme-library__main :deep(.theme-sample-frame) {
  --theme-sample-scale: 0.24;
  flex: 0 0 72px;
  width: 72px;
  height: 92px;
}

.theme-library--rows .theme-library__marks,
.theme-library--rows .theme-library__badges {
  display: none;
}

.theme-library--rows .theme-library__desc {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.theme-library--rows .theme-library__meta {
  flex: 1 1 0;
  padding-right: 18px;
}

.theme-library--rows .theme-library__label {
  white-space: normal;
  line-height: 1.35;
}

.theme-library__current {
  width: 6px;
  height: 6px;
  margin-right: 10px;
  border-radius: 1px;
  background: var(--mobi-primary);
}

.theme-undo {
  position: fixed;
  z-index: 40;
  left: 50%;
  bottom: 24px;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 36px;
  padding: 0 8px 0 14px;
  transform: translateX(-50%);
  border-radius: 999px;
  background: var(--mobi-ink-solid);
  color: var(--mobi-text-on-ink);
  font-size: var(--mobi-fs-sm);
}

.theme-undo button {
  height: 28px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

@media (max-width: 767px) {
  .theme-undo {
    bottom: 84px;
  }

  .theme-undo button {
    min-height: 44px;
  }
}

.theme-library__empty {
  grid-column: 1 / -1;
  margin: 24px 0;
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-sm);
  text-align: center;
}

.theme-library__card {
  position: relative;
  display: flex;
  min-width: 0;
  flex-direction: column;
  border: 1px solid hsl(var(--border));
  border-radius: 10px;
  background: hsl(var(--background));
  // 选中态切换、悬停、按下都有过渡：卡片是「点一下就换整篇样子」的入口，手感要有回应
  transition: border-color var(--mobi-dur-fast) var(--mobi-ease-standard), background-color var(--mobi-dur-fast) var(--mobi-ease-standard), box-shadow var(--mobi-dur-base) var(--mobi-ease-standard), transform var(--mobi-dur-instant) var(--mobi-ease-standard);

  &:hover:not([data-active='true']) {
    border-color: var(--mobi-line-strong);
  }

  &[data-active='true'] {
    border-color: hsl(var(--foreground));
    box-shadow: 0 0 0 1px hsl(var(--foreground));
  }
}

.theme-library__card:active {
  transform: scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .theme-library__card {
    transition: none;
  }

  .theme-library__card:active {
    transform: none;
  }
}

.theme-library__main {
  display: flex;
  width: 100%;
  min-width: 0;
  flex-direction: column;
  gap: 6px;
  border: 0;
  border-radius: inherit;
  padding: 6px;
  text-align: left;
  color: inherit;
  font: inherit;
  background: transparent;
  cursor: pointer;
}

.theme-library__meta {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
  padding: 0 2px 2px;
}

.theme-library__label {
  overflow: hidden;
  font-size: var(--mobi-fs-sm);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.theme-library--rows .theme-library__label {
  font-size: var(--mobi-fs-md);
  font-weight: 600;
}

.theme-library--rows .theme-library__desc {
  font-size: var(--mobi-fs-sm);
}

/* 排版页的主题行没有星标，鼠标移上去或键盘聚焦、已收藏时才出现 */
.theme-library--rows .theme-library__star {
  opacity: 0;
  transition: opacity var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.theme-library--rows .theme-library__card:hover .theme-library__star,
.theme-library--rows .theme-library__star:focus-visible,
.theme-library--rows .theme-library__star[data-on='true'] {
  opacity: 1;
}

.theme-recommend {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.theme-recommend__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.theme-recommend__button {
  height: 28px;
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
  padding: 0 10px;
  font-size: var(--mobi-fs-sm);
  background: hsl(var(--background));

  &:disabled {
    opacity: 0.6;
  }
}

.theme-recommend__note {
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-sm);
}

.theme-recommend__note summary {
  cursor: pointer;
}

.theme-recommend__note p {
  margin: 4px 0 0;
  line-height: 1.45;
}

.theme-recommend__status {
  margin: 0;
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-sm);
  line-height: 1.45;
}

.ai-layout-entry {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
}

.ai-layout-entry__button {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 4px;
  height: 28px;
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
  padding: 0 10px;
  font-size: var(--mobi-fs-sm);
  background: hsl(var(--background));
}

.ai-layout-entry__hint {
  margin: 0;
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-sm);
  line-height: 1.45;
}

.theme-library__explain,
.theme-library__desc {
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-sm);
  line-height: 1.4;
}

.theme-library__badges,
.theme-library__marks {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.theme-library__pill {
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-xs);
}

.theme-library__star {
  position: absolute;
  z-index: 1;
  top: 10px;
  right: 10px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 0;
  padding: 0;
  border-radius: 999px;
  background: hsl(var(--background) / 0.88);
  color: hsl(var(--muted-foreground));
  box-shadow: 0 1px 3px hsl(var(--foreground) / 0.12);

  // 视觉保持 22px，点击范围扩到 44px
  &::after {
    content: '';
    position: absolute;
    inset: -11px;
  }

  &[data-on='true'] {
    color: #c4a35a;
  }
}
</style>
