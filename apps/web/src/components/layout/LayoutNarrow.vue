<script setup lang="ts">
import { SlidersHorizontal } from 'lucide-vue-next'
import { ComponentIcon, MobiIcon, ThemeIcon } from '@/components/ui/icon'
import { useThemeStore } from '@/stores/theme'
import { useUIStore } from '@/stores/ui'
import { createAsyncPanel, loadBlockLibraryPage, loadImageLibraryPage, loadThemeLibraryPage } from '@/views/lazy-dialogs'
import LayoutStylePanel from './LayoutStylePanel.vue'

// 窄桌面的左抽屉只在打开时渲染（见下方 v-if="drawer === 'left'"），没有单独的开关可在加载失败时复位
const ThemeLibraryPage = createAsyncPanel(loadThemeLibraryPage, () => {})
const BlockLibraryPage = createAsyncPanel(loadBlockLibraryPage, () => {})
const ImageLibraryPage = createAsyncPanel(loadImageLibraryPage, () => {})

// 窄桌面（769–1279）的排版页：左边一条 60px 细栏放「主题 / 组件 / 样式」，点开成浮层抽屉，
// 抽屉盖在稿纸上，点空白处或按 Esc 收起。宽度够的档位用并排的左右栏（CodemirrorEditor.vue）。
const uiStore = useUIStore()
const { libraryPage } = storeToRefs(uiStore)
const themeStore = useThemeStore()
const { theme } = storeToRefs(themeStore)

type Drawer = `left` | `style` | null
const drawer = ref<Drawer>(null)

const onComponents = computed(() => libraryPage.value === `block` || libraryPage.value === `image`)
const leftPage = computed(() => (onComponents.value ? libraryPage.value : `theme`))
const lastComponentPage = ref<`block` | `image`>(`block`)
watch(libraryPage, (page) => {
  if (page === `block` || page === `image`)
    lastComponentPage.value = page
}, { immediate: true })

const themeOn = computed(() => drawer.value === `left` && !onComponents.value)
const componentOn = computed(() => drawer.value === `left` && onComponents.value)
const styleOn = computed(() => drawer.value === `style`)

function toggleLeft(page: `theme` | `block` | `image`) {
  const same = drawer.value === `left` && ((page === `theme`) !== onComponents.value)
  if (same) {
    drawer.value = null
    return
  }
  uiStore.openLibraryPage(page)
  drawer.value = `left`
}

function toggleStyle() {
  drawer.value = drawer.value === `style` ? null : `style`
}

function close() {
  drawer.value = null
}

// 主题真的换了（store 的 theme 值变了）才收抽屉；点组件库、样式栏的控件不碰 theme，不会误收
watch(theme, () => {
  if (drawer.value === `left` && !onComponents.value)
    close()
})

function onKeydown(event: KeyboardEvent) {
  // 抽屉里的对话框、菜单自己会处理 Esc 并 preventDefault，这里不重复收起
  if (event.key === `Escape` && drawer.value && !event.defaultPrevented)
    close()
}

onMounted(() => window.addEventListener(`keydown`, onKeydown))
onUnmounted(() => window.removeEventListener(`keydown`, onKeydown))
</script>

<template>
  <div class="layout-narrow">
    <div v-if="drawer" class="layout-narrow__scrim" aria-hidden="true" @pointerdown="close" />

    <nav class="layout-narrow__rail" aria-label="排版工具">
      <button type="button" :class="{ 'is-on': themeOn }" :aria-pressed="themeOn" @click="toggleLeft('theme')">
        <MobiIcon :icon="ThemeIcon" :size="20" />
        主题
      </button>
      <button type="button" :class="{ 'is-on': componentOn }" :aria-pressed="componentOn" @click="toggleLeft(lastComponentPage)">
        <MobiIcon :icon="ComponentIcon" :size="20" />
        组件
      </button>
      <button type="button" :class="{ 'is-on': styleOn }" :aria-pressed="styleOn" @click="toggleStyle">
        <MobiIcon :icon="SlidersHorizontal" :size="20" />
        样式
      </button>
    </nav>

    <Transition name="narrow-left">
      <div v-if="drawer === 'left'" class="layout-narrow__drawer layout-narrow__drawer--left">
        <ThemeLibraryPage v-if="leftPage === `theme`" />
        <BlockLibraryPage v-else-if="leftPage === `block`" />
        <ImageLibraryPage v-else />
      </div>
    </Transition>

    <Transition name="narrow-right">
      <div v-if="drawer === 'style'" class="layout-narrow__drawer layout-narrow__drawer--right">
        <LayoutStylePanel />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
/* 盖在画布上的一层，自己不挡操作；只有细栏、抽屉和空白点击层接收指针 */
.layout-narrow {
  position: absolute;
  inset: 0;
  z-index: 20;
  pointer-events: none;
}

.layout-narrow__scrim {
  position: absolute;
  inset: 0;
  pointer-events: auto;
}

.layout-narrow__rail {
  position: absolute;
  top: 8px;
  left: 16px;
  z-index: 2;
  display: flex;
  width: 60px;
  flex-direction: column;
  gap: 4px;
  padding: 8px 6px;
  border-radius: var(--mobi-radius-panel);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-ambient);
  pointer-events: auto;
}

.layout-narrow__rail button {
  display: grid;
  justify-items: center;
  gap: 3px;
  padding: 8px 0;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-xs);
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard), color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.layout-narrow__rail button:hover,
.layout-narrow__rail button.is-on {
  background: var(--mobi-field);
  color: var(--mobi-text);
}

.layout-narrow__rail button:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 1px;
}

.layout-narrow__drawer {
  position: absolute;
  top: 8px;
  bottom: 16px;
  z-index: 1;
  pointer-events: auto;
}

.layout-narrow__drawer--left {
  left: 88px;
  width: min(340px, calc(100% - 104px));
}

.layout-narrow__drawer--right {
  right: 16px;
  width: min(296px, calc(100% - 104px));
}

.layout-narrow__drawer :deep(.library-column),
.layout-narrow__drawer :deep(.layout-style) {
  height: 100%;
}

.narrow-left-enter-active,
.narrow-left-leave-active,
.narrow-right-enter-active,
.narrow-right-leave-active {
  transition: transform var(--mobi-dur-emphasis) var(--mobi-ease-emphasis), opacity var(--mobi-dur-base) var(--mobi-ease-standard);
}

.narrow-left-enter-from,
.narrow-left-leave-to {
  opacity: 0;
  transform: translateX(-24px);
}

.narrow-right-enter-from,
.narrow-right-leave-to {
  opacity: 0;
  transform: translateX(24px);
}
</style>
