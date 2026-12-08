<script setup lang="ts">
import type { Format } from 'vue-pick-colors'
import { codeBlockThemeOptions, colorOptions, fontCategoryOptions } from '@mobi/shared/configs'
import { Check, ChevronDown, Ellipsis } from 'lucide-vue-next'
import { defineAsyncComponent } from 'vue'
import HeadingBlockWorkspace from '@/components/editor/HeadingBlockWorkspace.vue'
import { MobiIcon } from '@/components/ui/icon'
import { useMyTheme } from '@/composables/useMyTheme'
import { vSlidingThumb } from '@/directives/sliding-thumb'
import { useBlockSelectionStore } from '@/stores/blockSelection'
import { useEditorStore } from '@/stores/editor'
import { useRenderStore } from '@/stores/render'
import { useThemeStore } from '@/stores/theme'
import { useThemeDesignerStore } from '@/stores/themeDesigner'
import { useUIStore } from '@/stores/ui'
import { playPanelSwap, prefersReducedMotion } from '@/utils/motion'
import { resolvePanelMotion } from '@/utils/panel-motion'
import { trackEvent } from '@/utils/telemetry'
import { styleMoreDefaultOpen, viewportTier } from '@/utils/workspace-layout'

// 颜色选择器只在「更多样式」展开后才会渲染，不用进首屏的 startup 依赖图。
const PickColors = defineAsyncComponent(() => import('vue-pick-colors'))

const SIZES = [`14px`, `15px`, `16px`, `17px`]
const SWATCH_COUNT = 6
const LINE_HEIGHTS = [
  { value: `tight`, label: `紧` },
  { value: `normal`, label: `适中` },
  { value: `loose`, label: `松` },
] as const

const themeStore = useThemeStore()
const editorStore = useEditorStore()
const renderStore = useRenderStore()
const designerStore = useThemeDesignerStore()
const blockSelectionStore = useBlockSelectionStore()
const uiStore = useUIStore()
const myTheme = useMyTheme()
const { customThemes } = myTheme
const {
  fontFamily,
  fontSize,
  primaryColor,
  hiddenColors,
  isUseIndent,
  isUseJustify,
  lineHeight,
  codeBlockTheme,
  isShowCodeLanguage,
  isShowLineNumber,
  isCiteStatus,
  isCountStatus,
  isPrimaryColorFollowingTheme,
} = storeToRefs(themeStore)
const { isDark } = storeToRefs(uiStore)
const { selection: blockSelection } = storeToRefs(blockSelectionStore)
const { blockInspectorRequest } = storeToRefs(uiStore)

// 全局样式是整篇的外观；当前组件是预览里选中的那一块
const activePanel = ref<`style` | `component`>(`style`)
const stylePaneRef = useTemplateRef<HTMLElement>(`stylePaneRef`)
const componentPaneRef = useTemplateRef<HTMLElement>(`componentPaneRef`)
const PANEL_ORDER = { style: 0, component: 1 } as const

// 全局样式 ↔ 当前组件：内容从切换的方向滑入（往右边的面板切从右进）
watch(activePanel, (to, from) => {
  const motion = resolvePanelMotion(PANEL_ORDER[from], PANEL_ORDER[to], { reducedMotion: prefersReducedMotion() })
  if (!motion)
    return
  nextTick(() => playPanelSwap(to === `style` ? stylePaneRef.value : componentPaneRef.value, motion))
})
const moreOpen = ref(styleMoreDefaultOpen(viewportTier(window.innerWidth)))
const isSaveAsOpen = ref(false)
const saveAsName = ref(``)
const saveAsError = ref(``)
const pickColorsContainer = useTemplateRef<HTMLElement | undefined>(`pickColorsContainer`)
const colorFormat = ref<Format>(`rgb`)
const colorFormatOptions: Format[] = [`rgb`, `hex`, `hsl`, `hsv`]

watch(blockInspectorRequest, (request) => {
  if (request)
    activePanel.value = `component`
}, { immediate: true })

watch(activePanel, panel => trackEvent(`style_tab_open`, { tab: panel }))

// 小标题：只列主题里现成的三种写法，样式值就是现有的 heading style
const HEADING_CHOICES = [
  { value: `default`, label: `默认` },
  { value: `border-bottom`, label: `下边框` },
  { value: `border-left`, label: `左边框` },
] as const
const headingStyle = computed(() => themeStore.getHeadingStyle(`h2`))
const allFonts = fontCategoryOptions.flatMap(category => category.fonts)
const activeMyThemeId = computed(() => designerStore.draft.sourceId)

const swatches = computed(() => {
  const list = colorOptions
    .filter(option => !hiddenColors.value.includes(option.value as string))
    .slice(0, SWATCH_COUNT)
    .map(option => ({ label: option.label, value: option.value as string }))
  const current = primaryColor.value as string
  if (current && !list.some(item => item.value === current))
    list.unshift({ label: `当前颜色`, value: current })
  return list
})

function refresh() {
  themeStore.applyCurrentTheme()
  themeStore.updateCodeTheme()
  renderStore.render(renderStore.resolvePreviewContent(editorStore.getContent()))
}

function track(control: string, value?: string) {
  trackEvent(`style_adjust`, { control, surface: `layout`, ...(value === undefined ? {} : { value }) })
}

function pickColor(value: string) {
  themeStore.primaryColor = value
  refresh()
  track(`primary_color`)
}

function followThemeColor() {
  themeStore.followThemePrimaryColor()
  refresh()
  track(`primary_color_follow_theme`)
}

function pickSize(value: string) {
  themeStore.fontSize = value
  refresh()
  track(`font_size`, value)
}

function pickLineHeight(value: typeof LINE_HEIGHTS[number]['value']) {
  themeStore.lineHeight = value
  refresh()
  track(`line_height`, value)
}

// reka-ui 的 Select 把选中值的类型放宽到 AcceptableValue，这里只接字符串，其它值忽略
function pickFont(value: unknown) {
  if (typeof value !== `string`)
    return
  themeStore.fontFamily = value
  refresh()
  track(`font_family`, value)
}

function toggleIndent() {
  themeStore.isUseIndent = !themeStore.isUseIndent
  refresh()
  track(`indent`, String(themeStore.isUseIndent))
}

function toggleJustify() {
  themeStore.isUseJustify = !themeStore.isUseJustify
  refresh()
  track(`justify`, String(themeStore.isUseJustify))
}

function pickHeading(value: typeof HEADING_CHOICES[number]['value']) {
  themeStore.setHeadingStyle(`h2`, value)
  refresh()
  track(`heading_style`, value)
}

function pickCodeTheme(value: unknown) {
  if (typeof value !== `string`)
    return
  themeStore.codeBlockTheme = value
  refresh()
  track(`code_block_theme`, value)
}

function toggleCodeLanguage() {
  themeStore.isShowCodeLanguage = !themeStore.isShowCodeLanguage
  refresh()
  track(`code_language`, String(themeStore.isShowCodeLanguage))
}

function toggleLineNumber() {
  themeStore.isShowLineNumber = !themeStore.isShowLineNumber
  refresh()
  track(`line_number`, String(themeStore.isShowLineNumber))
}

function toggleCite() {
  themeStore.isCiteStatus = !themeStore.isCiteStatus
  refresh()
  track(`cite_links`, String(themeStore.isCiteStatus))
}

function toggleCount() {
  themeStore.isCountStatus = !themeStore.isCountStatus
  refresh()
  track(`word_count`, String(themeStore.isCountStatus))
}

function openSaveAs() {
  saveAsName.value = designerStore.draft.name || ``
  saveAsError.value = ``
  isSaveAsOpen.value = true
}

function confirmSaveAs() {
  const error = myTheme.saveCurrent(saveAsName.value)
  if (error) {
    saveAsError.value = error
    return
  }
  isSaveAsOpen.value = false
}

function resetToThemeDefault() {
  uiStore.isOpenConfirmDialog = true
}

onMounted(() => myTheme.migrateLegacyPresets())
</script>

<template>
  <aside class="layout-style flex h-full min-h-0 flex-col bg-mobi-bg" aria-label="样式">
    <header class="px-5 pb-2 pt-5 max-md:pt-3">
      <h2 class="mb-3 text-mobi-title font-semibold text-mobi-text max-md:hidden">
        样式
      </h2>
      <div v-sliding-thumb class="seg grid grid-cols-2" role="group" aria-label="样式范围">
        <button type="button" class="seg-btn" :class="{ 'is-on': activePanel === 'style' }" :aria-pressed="activePanel === 'style'" @click="activePanel = 'style'">
          全局样式
        </button>
        <button type="button" class="seg-btn" :class="{ 'is-on': activePanel === 'component' }" :aria-pressed="activePanel === 'component'" @click="activePanel = 'component'">
          当前组件
        </button>
      </div>
    </header>

    <div v-show="activePanel === 'style'" ref="stylePaneRef" class="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 pb-6 pt-2">
      <section v-if="customThemes.length">
        <h3 class="mb-2 text-sm text-mobi-t2">
          我的主题
        </h3>
        <ul class="my-theme-list">
          <li v-for="item in customThemes" :key="item.id" class="my-theme-row" :class="{ 'is-on': item.id === activeMyThemeId }">
            <button type="button" class="my-theme-row__apply" :aria-pressed="item.id === activeMyThemeId" @click="myTheme.apply(item.id)">
              <MobiIcon v-if="item.id === activeMyThemeId" :icon="Check" :size="14" />
              <span class="truncate">{{ item.name }}</span>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <button type="button" class="my-theme-row__more" :aria-label="`管理主题 ${item.name}`">
                  <MobiIcon :icon="Ellipsis" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem @click="myTheme.rename(item)">
                  重命名
                </DropdownMenuItem>
                <DropdownMenuItem class="text-mobi-danger" @click="myTheme.remove(item)">
                  删除
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        </ul>
      </section>

      <section>
        <div class="mb-3 flex items-center justify-between">
          <h3 class="text-sm text-mobi-t2">
            主色
          </h3>
          <button v-if="!isPrimaryColorFollowingTheme" type="button" class="link-btn" @click="followThemeColor">
            跟随主题
          </button>
        </div>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="item in swatches"
            :key="item.value"
            type="button"
            class="swatch"
            :class="{ 'is-on': item.value === primaryColor }"
            :style="{ backgroundColor: item.value }"
            :aria-label="item.label"
            :aria-pressed="item.value === primaryColor"
            @click="pickColor(item.value)"
          />
        </div>
      </section>

      <section>
        <h3 class="mb-3 text-sm text-mobi-t2">
          正文字号
        </h3>
        <div v-sliding-thumb class="seg size-seg grid grid-cols-4" role="group" aria-label="正文字号">
          <button v-for="size in SIZES" :key="size" type="button" class="seg-btn" :class="{ 'is-on': size === fontSize }" :aria-pressed="size === fontSize" @click="pickSize(size)">
            {{ size.replace('px', '') }}
          </button>
        </div>
      </section>

      <section>
        <h3 class="mb-3 text-sm text-mobi-t2">
          行距
        </h3>
        <div v-sliding-thumb class="seg grid grid-cols-3" role="group" aria-label="行距">
          <button v-for="item in LINE_HEIGHTS" :key="item.value" type="button" class="seg-btn" :class="{ 'is-on': item.value === lineHeight }" :aria-pressed="item.value === lineHeight" @click="pickLineHeight(item.value)">
            {{ item.label }}
          </button>
        </div>
      </section>

      <section>
        <h3 class="mb-3 text-sm text-mobi-t2">
          小标题
        </h3>
        <div class="grid grid-cols-3 gap-2" role="group" aria-label="小标题样式">
          <button
            v-for="choice in HEADING_CHOICES"
            :key="choice.value"
            type="button"
            class="heading-card"
            :class="{ 'is-on': headingStyle === choice.value }"
            :aria-pressed="headingStyle === choice.value"
            @click="pickHeading(choice.value)"
          >
            <span class="heading-card__sample" :class="`is-${choice.value}`">{{ choice.label }}</span>
          </button>
        </div>
      </section>

      <section>
        <label class="flex min-h-11 items-center justify-between gap-3 text-sm">
          首行缩进两字
          <Switch :model-value="isUseIndent" aria-label="首行缩进两字" @update:model-value="toggleIndent" />
        </label>
      </section>

      <section>
        <button type="button" class="more-btn" :aria-expanded="moreOpen" @click="moreOpen = !moreOpen">
          更多样式
          <MobiIcon :icon="ChevronDown" class="transition-transform" :class="{ 'rotate-180': moreOpen }" />
        </button>
        <div v-if="moreOpen" class="mt-3 space-y-6">
          <div class="space-y-3">
            <h3 class="text-sm text-mobi-t2">
              自定义主色
            </h3>
            <div ref="pickColorsContainer">
              <PickColors
                v-if="pickColorsContainer"
                v-model:value="primaryColor"
                show-alpha
                :format="colorFormat"
                :format-options="colorFormatOptions"
                :theme="isDark ? 'dark' : 'light'"
                :popup-container="pickColorsContainer"
                @change="pickColor"
              />
            </div>
          </div>

          <div class="space-y-3">
            <h3 class="text-sm text-mobi-t2">
              正文
            </h3>
            <Select :model-value="fontFamily" @update:model-value="pickFont">
              <SelectTrigger class="h-10 w-full bg-mobi-surface-raised" aria-label="正文字体">
                <SelectValue placeholder="选择字体" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="font in allFonts" :key="font.value" :value="font.value">
                  {{ font.label }}
                </SelectItem>
              </SelectContent>
            </Select>
            <label class="flex min-h-11 items-center justify-between gap-3 text-sm">
              两端对齐
              <Switch :model-value="isUseJustify" aria-label="两端对齐" @update:model-value="toggleJustify" />
            </label>
          </div>

          <div class="space-y-3">
            <h3 class="text-sm text-mobi-t2">
              代码块
            </h3>
            <Select :model-value="codeBlockTheme" @update:model-value="pickCodeTheme">
              <SelectTrigger class="h-10 w-full bg-mobi-surface-raised" aria-label="代码块主题">
                <SelectValue placeholder="选择代码块主题" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="{ label, value } in codeBlockThemeOptions" :key="label" :value="value">
                  {{ label }}
                </SelectItem>
              </SelectContent>
            </Select>
            <CodeFramePicker />
            <label class="flex min-h-11 items-center justify-between gap-3 text-sm">
              显示语言标注
              <Switch :model-value="isShowCodeLanguage" aria-label="显示语言标注" @update:model-value="toggleCodeLanguage" />
            </label>
            <label class="flex min-h-11 items-center justify-between gap-3 text-sm">
              显示行号
              <Switch :model-value="isShowLineNumber" aria-label="显示行号" @update:model-value="toggleLineNumber" />
            </label>
          </div>

          <div class="space-y-3">
            <h3 class="text-sm text-mobi-t2">
              公众号
            </h3>
            <label class="flex min-h-11 items-center justify-between gap-3 text-sm">
              微信外链转底部引用
              <Switch :model-value="isCiteStatus" aria-label="微信外链转底部引用" @update:model-value="toggleCite" />
            </label>
            <label class="flex min-h-11 items-center justify-between gap-3 text-sm">
              字数与阅读时间
              <Switch :model-value="isCountStatus" aria-label="字数与阅读时间" @update:model-value="toggleCount" />
            </label>
          </div>
        </div>
      </section>
    </div>

    <section v-show="activePanel === 'component'" id="block-inspector-slot" ref="componentPaneRef" class="block-inspector-slot min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-2">
      <HeadingBlockWorkspace
        v-if="blockSelection && activePanel === 'component'"
        :category-id="blockSelection.category"
        mode="inspector"
      />
      <div v-else class="block-inspector-empty">
        <span>当前组件</span>
        <strong>点预览里的标题、引用或列表</strong>
        <p>选中后可以在这里改文字和字号。也可以打开「换样子」挑样式。</p>
      </div>
    </section>

    <footer v-show="activePanel === 'style'" class="border-t border-mobi-line px-5 pb-5 pt-4">
      <Button type="button" variant="outline" size="md" class="w-full" @click="openSaveAs">
        存为我的主题
      </Button>
      <button type="button" class="reset-btn" @click="resetToThemeDefault">
        恢复主题默认
      </button>
    </footer>

    <Dialog v-model:open="isSaveAsOpen">
      <DialogContent class="max-w-sm">
        <DialogHeader>
          <DialogTitle>存为我的主题</DialogTitle>
        </DialogHeader>
        <div>
          <Input
            v-model="saveAsName"
            aria-label="主题名称"
            placeholder="给这套样式起个名字"
            :aria-invalid="Boolean(saveAsError)"
            @update:model-value="saveAsError = ''"
            @keydown.enter="confirmSaveAs"
          />
          <p v-if="saveAsError" role="alert" class="mt-1.5 text-sm text-mobi-danger">
            {{ saveAsError }}
          </p>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" size="md" @click="isSaveAsOpen = false">
            取消
          </Button>
          <Button type="button" variant="ink" size="md" @click="confirmSaveAs">
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </aside>
</template>

<style scoped>
.seg {
  padding: 2px;
  border-radius: 8px;
  background: var(--mobi-fill-selected);
}

.seg-btn {
  min-width: 48px;
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard), color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

@media (prefers-reduced-motion: reduce) {
  .swatch,
  .heading-card {
    transition: none;
  }

  .swatch:hover,
  .swatch:active,
  .heading-card:active {
    transform: none;
  }
}

.seg-btn.is-on {
  background: var(--mobi-surface-raised);
  color: var(--mobi-text);
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}

.seg-btn:focus-visible,
.swatch:focus-visible,
.heading-card:focus-visible,
.more-btn:focus-visible,
.reset-btn:focus-visible,
.link-btn:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.swatch {
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  transition: transform var(--mobi-dur-fast) var(--mobi-ease-standard), box-shadow var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.swatch:hover {
  transform: scale(1.12);
}

.swatch:active {
  transform: scale(0.94);
}

.swatch.is-on {
  box-shadow: 0 0 0 2px var(--mobi-bg), 0 0 0 3.5px var(--mobi-ink-solid);
}

.heading-card {
  transition: border-color var(--mobi-dur-fast) var(--mobi-ease-standard), background-color var(--mobi-dur-fast) var(--mobi-ease-standard), transform var(--mobi-dur-instant) var(--mobi-ease-standard);
  display: flex;
  height: 56px;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--mobi-line);
  border-radius: 8px;
  background: var(--mobi-surface);
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
  cursor: pointer;
}

.heading-card:hover {
  border-color: var(--mobi-line-strong);
}

.heading-card:active {
  transform: scale(0.97);
}

.heading-card.is-on {
  border: 2px solid var(--mobi-ink-solid);
}

.heading-card__sample.is-border-bottom {
  border-bottom: 2px solid var(--mobi-primary);
  padding-bottom: 2px;
}

.heading-card__sample.is-border-left {
  border-left: 3px solid var(--mobi-primary);
  padding-left: 6px;
}

.heading-card__sample.is-default::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 6px;
  border-radius: 1px;
  background: var(--mobi-primary);
  vertical-align: 1px;
}

.link-btn {
  border: 0;
  background: transparent;
  color: var(--mobi-primary-text, var(--mobi-primary));
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

.more-btn {
  display: flex;
  width: 100%;
  min-height: 36px;
  align-items: center;
  justify-content: space-between;
  border: 0;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

.reset-btn {
  display: block;
  width: 100%;
  margin-top: 8px;
  padding: 8px 0;
  border: 0;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

.reset-btn:hover {
  color: var(--mobi-text);
}

.my-theme-list {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--mobi-line);
  border-radius: 8px;
  overflow: hidden;
}

.my-theme-row {
  display: flex;
  align-items: center;
  border-bottom: 1px solid var(--mobi-line);
  background: var(--mobi-surface);
}

.my-theme-row:last-child {
  border-bottom: 0;
}

.my-theme-row.is-on {
  background: var(--mobi-fill-selected);
}

.my-theme-row__apply {
  display: flex;
  min-width: 0;
  min-height: 40px;
  flex: 1;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  border: 0;
  background: transparent;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
  text-align: left;
  cursor: pointer;
}

.my-theme-row__more {
  display: inline-flex;
  width: 40px;
  height: 40px;
  align-items: center;
  justify-content: center;
  border: 0;
  background: transparent;
  color: var(--mobi-text-secondary);
  cursor: pointer;
}

.my-theme-row__apply:focus-visible,
.my-theme-row__more:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: -2px;
}

.block-inspector-slot {
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
}

.block-inspector-empty {
  display: grid;
  min-height: 12rem;
  place-content: center;
  padding: 1.5rem;
  border: 1px dashed var(--mobi-line);
  border-radius: 12px;
  text-align: center;
}

.block-inspector-empty span {
  margin-bottom: 0.55rem;
  font-size: var(--mobi-fs-sm);
  letter-spacing: 0.16em;
  color: var(--mobi-primary);
}

.block-inspector-empty strong {
  font-size: var(--mobi-fs-sm);
}

.block-inspector-empty p {
  max-width: 17rem;
  margin: 0.45rem auto 0;
  font-size: var(--mobi-fs-sm);
  line-height: 1.65;
  color: var(--mobi-text-secondary);
}

@media (max-width: 767px) {
  .size-seg .seg-btn {
    min-height: 44px;
  }

  .swatch {
    width: 44px;
    height: 44px;
  }
}
</style>
