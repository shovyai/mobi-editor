<script setup lang="ts">
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { useLibraryPageMode } from '@/composables/useLibraryPageMode'
import { vSlidingThumb } from '@/directives/sliding-thumb'
import { useUIStore } from '@/stores/ui'
import { playListEnter } from '@/utils/motion'
import { resolveScrollArrows, scrollTargetFor } from '@/utils/scroll-arrows'

export interface LibraryTab {
  id: string
  label: string
  count?: number
}

const props = defineProps<{
  title: string
  meta?: string
  searchPlaceholder?: string
  categories: LibraryTab[]
  subFilters: LibraryTab[]
  flatTabs?: boolean
}>()

const uiStore = useUIStore()
const { pageMode } = useLibraryPageMode()
// 页面模式（桌面稿子页的素材模式）：整块页面里的标题 + 工具行 + 卡片网格；排版页的平铺模式优先
const isPage = computed(() => pageMode.value && !props.flatTabs)

const searchQuery = defineModel<string>(`search`, { default: `` })
const category = defineModel<string>(`category`, { default: `all` })
const sub = defineModel<string>(`sub`, { default: `recommended` })

// 列表入场：刚打开这一栏（含从「主题」切到「组件」）、以及切分类 / 筛选时，前几项错峰浮起。
// 输入搜索时不播：每敲一个字都动一次会很吵，也会拖慢输入的手感
const bodyRef = ref<HTMLElement | null>(null)
onMounted(() => playListEnter(bodyRef.value))
watch([category, sub], () => nextTick(() => playListEnter(bodyRef.value)))

// 排版页的筛选只有一行：分类在前，「最近 / 收藏 / 适合这篇」接在后面，不再另起一行
const flatTabList = computed(() => [
  ...props.categories.map(item => ({ key: `c:${item.id}`, label: item.label, active: category.value === item.id && sub.value === `all` })),
  ...props.subFilters.filter(item => item.id !== `all`).map(item => ({ key: `s:${item.id}`, label: item.label, active: sub.value === item.id })),
])

// 排版页的标签栏只有一行，放不下就横向滚动。滚动条是藏起来的，鼠标用户没有办法滚，
// 所以两边各放一个箭头：那个方向还有内容才出现，点一下滚大半屏
const tabsRef = ref<HTMLElement | null>(null)
const tabArrows = reactive({ left: false, right: false })

function updateTabArrows() {
  const el = tabsRef.value
  const next = el
    ? resolveScrollArrows({ scrollLeft: el.scrollLeft, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth })
    : { left: false, right: false }
  tabArrows.left = next.left
  tabArrows.right = next.right
}

function scrollTabs(direction: `left` | `right`) {
  const el = tabsRef.value
  if (!el)
    return
  el.scrollTo({
    left: scrollTargetFor(direction, { scrollLeft: el.scrollLeft, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth }),
    behavior: `smooth`,
  })
}

let tabsResizeObserver: ResizeObserver | undefined
onMounted(() => {
  updateTabArrows()
  if (tabsRef.value && typeof ResizeObserver !== `undefined`) {
    tabsResizeObserver = new ResizeObserver(updateTabArrows)
    tabsResizeObserver.observe(tabsRef.value)
  }
})
onBeforeUnmount(() => tabsResizeObserver?.disconnect())
watch(flatTabList, () => nextTick(updateTabArrows))

function selectFlatTab(key: string) {
  const [kind, id] = [key.slice(0, 1), key.slice(2)]
  if (kind === `c`) {
    category.value = id
    sub.value = `all`
    return
  }
  category.value = `all`
  sub.value = id
}

function selectCategory(id: string) {
  category.value = id
}

function selectSub(id: string) {
  sub.value = id
}
</script>

<template>
  <section class="library-column" data-library-column :class="{ 'library-column--flat': flatTabs, 'library-column--page': isPage }">
    <header class="library-column__head">
      <slot name="top" />
      <!-- 排版页的平铺模式上面已经有「主题 / 组件」切换，标题和数量都是重复的，不再显示 -->
      <div v-if="!flatTabs" class="library-column__title-row">
        <h2>{{ props.title }}</h2>
        <span v-if="props.meta" class="library-column__meta">{{ props.meta }}</span>
        <div v-if="isPage && $slots.actions" class="library-column__actions">
          <slot name="actions" />
        </div>
        <button v-if="!flatTabs && uiStore.step !== 'drafts'" type="button" class="library-column__close" aria-label="关闭" title="关闭" @click="uiStore.collapseLibrary()">
          <MobiIcon :icon="X" :size="20" />
        </button>
      </div>
      <slot name="head" />
      <label v-if="!isPage && props.searchPlaceholder !== ``" class="library-column__search">
        <span class="sr-only">搜索</span>
        <MobiIcon v-if="flatTabs" :icon="Search" class="library-column__search-icon" />
        <input
          v-model="searchQuery"
          type="search"
          :placeholder="props.searchPlaceholder ?? `搜名称或用途`"
        >
      </label>
    </header>

    <!-- 页面模式：搜索框和分类在同一行，放不下整体换行；子筛选用下划线滑块 -->
    <div v-if="isPage" class="library-column__tools">
      <label v-if="props.searchPlaceholder !== ``" class="library-column__search">
        <span class="sr-only">搜索</span>
        <MobiIcon :icon="Search" class="library-column__search-icon" />
        <input
          v-model="searchQuery"
          type="search"
          :placeholder="props.searchPlaceholder ?? `搜名称或用途`"
        >
      </label>
      <div v-if="props.categories.length" class="library-column__tabs" role="tablist" aria-label="分类">
        <button
          v-for="item in props.categories"
          :key="item.id"
          type="button"
          role="tab"
          class="library-column__tab"
          :data-active="category === item.id"
          :aria-selected="category === item.id"
          @click="selectCategory(item.id)"
        >
          {{ item.label }}
          <span v-if="item.count != null" class="library-column__count">{{ item.count }}</span>
        </button>
      </div>
    </div>
    <div v-if="isPage && props.subFilters.length" v-sliding-thumb="'underline'" class="library-column__subs" role="tablist" aria-label="筛选">
      <button
        v-for="item in props.subFilters"
        :key="item.id"
        type="button"
        class="library-column__sub"
        :data-active="sub === item.id"
        @click="selectSub(item.id)"
      >
        {{ item.label }}
        <span v-if="item.count != null">{{ item.count }}</span>
      </button>
    </div>

    <template v-if="!isPage">
      <div v-if="flatTabs && props.categories.length" class="library-column__tabs-wrap">
        <button
          v-if="tabArrows.left"
          type="button"
          class="library-column__arrow library-column__arrow--left"
          aria-label="向左滚动分类"
          title="向左滚动分类"
          @click="scrollTabs(`left`)"
        >
          <MobiIcon :icon="ChevronLeft" />
        </button>
        <div
          ref="tabsRef"
          v-sliding-thumb="'underline'"
          class="library-column__tabs"
          role="tablist"
          aria-label="分类"
          @scroll.passive="updateTabArrows"
        >
          <button
            v-for="item in flatTabList"
            :key="item.key"
            type="button"
            role="tab"
            class="library-column__tab"
            :data-active="item.active"
            :aria-selected="item.active"
            @click="selectFlatTab(item.key)"
          >
            {{ item.label }}
          </button>
        </div>
        <button
          v-if="tabArrows.right"
          type="button"
          class="library-column__arrow library-column__arrow--right"
          aria-label="向右滚动分类"
          title="向右滚动分类"
          @click="scrollTabs(`right`)"
        >
          <MobiIcon :icon="ChevronRight" />
        </button>
      </div>

      <div v-else-if="props.categories.length" class="library-column__tabs" role="tablist" aria-label="分类">
        <button
          v-for="item in props.categories"
          :key="item.id"
          type="button"
          role="tab"
          class="library-column__tab"
          :data-active="category === item.id"
          :aria-selected="category === item.id"
          @click="selectCategory(item.id)"
        >
          {{ item.label }}
          <span v-if="item.count != null" class="library-column__count">{{ item.count }}</span>
        </button>
      </div>

      <div v-if="!flatTabs && props.subFilters.length" class="library-column__subs" role="tablist" aria-label="筛选">
        <button
          v-for="item in props.subFilters"
          :key="item.id"
          type="button"
          class="library-column__sub"
          :data-active="sub === item.id"
          @click="selectSub(item.id)"
        >
          {{ item.label }}
          <span v-if="item.count != null">{{ item.count }}</span>
        </button>
      </div>
    </template>

    <div ref="bodyRef" class="library-column__body">
      <slot />
    </div>
  </section>
</template>

<style lang="less" scoped>
.library-column {
  display: flex;
  height: 100%;
  min-width: 0;
  flex-direction: column;
  background: hsl(var(--background));
  border-right: 1px solid hsl(var(--border) / 0.8);
}

.library-column__head {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 12px 8px;
}

.library-column__title-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.library-column__title-row h2 {
  margin: 0;
  font-size: var(--mobi-fs-md);
  font-weight: 650;
}

.library-column__close {
  display: inline-flex;
  width: 32px;
  height: 32px;
  margin-left: auto;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mobi-text-secondary);
  cursor: pointer;
}

.library-column__close:hover {
  background: var(--mobi-fill-press);
  color: var(--mobi-text);
}

.library-column__close:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 1px;
}

.library-column__meta {
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-xs);
}

.library-column__search input {
  width: 100%;
  height: 32px;
  @media (max-width: 767px) {
    height: 44px;
    font-size: var(--mobi-fs-sm);
  }
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
  background: hsl(var(--background));
  padding: 0 10px;
  font-size: var(--mobi-fs-sm);
}

.library-column__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 12px 8px;
}

.library-column--flat .library-column__head {
  padding: 20px 16px 12px;
  gap: 12px;
}

.library-column--flat {
  border-right: 1px solid var(--mobi-line);
  background: var(--mobi-bg);
}

.library-column--flat .library-column__search {
  position: relative;
  display: block;
}

.library-column__search-icon {
  position: absolute;
  top: 50%;
  left: 12px;
  transform: translateY(-50%);
  color: var(--mobi-text-tertiary);
  pointer-events: none;
}

.library-column--flat .library-column__search input {
  height: 40px;
  padding: 0 12px 0 36px;
  border: 0;
  border-radius: 8px;
  background: var(--mobi-fill-selected);
  font-size: var(--mobi-fs-sm);
}

.library-column__tabs-wrap {
  position: relative;
  margin: 0 16px;
}

.library-column--flat .library-column__tabs {
  flex-wrap: nowrap;
  gap: 0;
  margin: 0;
  padding: 0;
  overflow-x: auto;
  scrollbar-width: none;
  border-bottom: 1px solid var(--mobi-line);
}

.library-column--flat .library-column__tabs::-webkit-scrollbar {
  display: none;
}

// 箭头盖在标签栏两端，底色从页面色渐隐到透明，标签从下面滑过时不会生硬地被切断
.library-column__arrow {
  position: absolute;
  top: 0;
  bottom: 1px;
  z-index: 2;
  display: inline-flex;
  width: 36px;
  align-items: center;
  padding: 0;
  border: 0;
  color: var(--mobi-text-secondary);
  cursor: pointer;
  transition: color var(--mobi-dur-fast) var(--mobi-ease-standard);

  &:hover {
    color: var(--mobi-text);
  }

  &:focus-visible {
    outline: 2px solid var(--mobi-primary);
    outline-offset: -2px;
  }
}

.library-column__arrow--left {
  left: 0;
  justify-content: flex-start;
  background: linear-gradient(to right, var(--mobi-bg) 55%, transparent);
}

.library-column__arrow--right {
  right: 0;
  justify-content: flex-end;
  background: linear-gradient(to left, var(--mobi-bg) 55%, transparent);
}

.library-column--flat .library-column__tab {
  padding: 8px 10px;
  border-radius: 0;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  white-space: nowrap;

  &[data-active='true'] {
    background: transparent;
    color: var(--mobi-text);
    box-shadow: inset 0 -2px 0 var(--mobi-ink-solid);
  }
}

.library-column__tab {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  padding: 4px 9px;
  font-size: var(--mobi-fs-sm);
  color: hsl(var(--muted-foreground));
  background: hsl(var(--secondary) / 0.6);

  &[data-active='true'] {
    background: hsl(var(--foreground));
    color: hsl(var(--background));
  }
}

// 视觉高度不变，上下各扩出点击范围，凑到 44px
.library-column__tab::after,
.library-column__sub::after {
  content: '';
  position: absolute;
  inset: -9px 0;
}

.library-column__count {
  font-variant-numeric: tabular-nums;
}

.library-column__subs {
  display: flex;
  gap: 12px;
  padding: 0 12px 8px;
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-sm);
}

.library-column__sub {
  position: relative;
  padding: 2px 0;
  border-bottom: 2px solid transparent;

  &[data-active='true'] {
    color: hsl(var(--foreground));
    border-bottom-color: hsl(var(--foreground));
    font-weight: 600;
  }
}

.library-column__body {
  min-height: 0;
  flex: 1;
  overflow: auto;
  padding: 4px 10px 12px;
}

// 页面模式（桌面稿子页的素材模式）：面板自己是 --mobi-surface 并给内边距，这里透明、不画边线、头部和 body 不再加内边距
.library-column--page {
  border-right: 0;
  background: transparent;
}

.library-column--page .library-column__head {
  gap: 0;
  padding: 0;
}

.library-column--page .library-column__title-row {
  align-items: baseline;
  gap: 10px;
}

.library-column--page .library-column__title-row h2 {
  color: var(--mobi-text);
  font-family: var(--mobi-font-title);
  font-size: var(--mobi-fs-2xl);
  font-weight: 500;
  line-height: 1.3;
}

.library-column--page .library-column__meta {
  font-size: var(--mobi-fs-md);
  color: var(--mobi-text-tertiary);
}

.library-column__actions {
  display: flex;
  margin-left: auto;
  align-self: center;
}

.library-column--page .library-column__tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
}

.library-column--page .library-column__search {
  position: relative;
  display: block;
  flex: 1 1 220px;
  max-width: 360px;
}

.library-column--page .library-column__search input {
  height: 36px;
  padding: 0 12px 0 36px;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-field);
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
}

.library-column--page .library-column__search input:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 1px;
}

.library-column--page .library-column__tabs {
  flex: 0 1 auto;
  gap: 8px;
  padding: 0;
}

.library-column--page .library-column__tab {
  height: 30px;
  padding: 0 12px;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-field);
  color: var(--mobi-text-secondary);
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard), color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.library-column--page .library-column__tab:hover:not([data-active='true']) {
  background: var(--mobi-fill-press);
}

.library-column--page .library-column__tab[data-active='true'] {
  background: var(--mobi-ink-solid);
  color: var(--mobi-text-on-ink);
}

.library-column--page .library-column__tab:focus-visible,
.library-column--page .library-column__sub:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.library-column--page .library-column__subs {
  gap: 20px;
  margin-top: 16px;
  padding: 0;
}

// 选中项的下划线由 v-sliding-thumb 画，这里只管文字
.library-column--page .library-column__sub {
  padding: 4px 0;
  border-bottom-color: transparent;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-sm);
  transition: color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.library-column--page .library-column__sub[data-active='true'] {
  border-bottom-color: transparent;
  color: var(--mobi-text);
  font-weight: 600;
}

// 内边距 3px、外边距 -3px 抵掉：选中卡的描边和悬停阴影贴着网格边缘时不被 overflow 切掉，版面位置不变
.library-column--page .library-column__body {
  margin: 13px -3px -3px;
  padding: 3px;
  overflow: auto;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
