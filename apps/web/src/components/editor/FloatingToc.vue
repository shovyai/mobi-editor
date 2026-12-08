<script setup lang='ts'>
import { GripVertical, ListTree, Pin, PinOff } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { useRenderStore } from '@/stores/render'
import { useUIStore } from '@/stores/ui'

// 组件有两个根节点，外层 v-show 不会生效，所以由父级传入 active
const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })

const renderStore = useRenderStore()
const uiStore = useUIStore()
const { isPinFloatingToc, isFloatingTocOpen, isMobile } = storeToRefs(uiStore)

const panelRef = ref<HTMLElement>()
const triggerRef = ref<HTMLElement>()
const containerRef = ref<HTMLElement | null>(null)
const dragHandleRef = ref<HTMLElement | null>(null)

// 目录浮层展开用 isFloatingTocOpen 一个状态（不落盘）：手机端由下面这颗悬浮圆按钮开合；
// 窄桌面（编辑栏摆不下左侧目录面板）由正文卡片工具栏的「目录」按钮（EditorTools.vue）开合同一个状态，
// 所以桌面端不需要再画一颗悬浮按钮出来重复一次。编辑栏够宽时走的是左侧目录面板，不经过这个状态
const isPanelVisible = computed(() => props.active && (isFloatingTocOpen.value || isPinFloatingToc.value))

// 拖拽支持
const isDragging = ref(false)
const position = ref({ x: 0, y: 0 })
const hasCustomPosition = ref(false)

function initDrag(dragContainer: HTMLElement) {
  let startX = 0
  let startY = 0
  let startPosX = 0
  let startPosY = 0

  function onPointerDown(e: PointerEvent) {
    // 只响应拖拽手柄区域
    if (!dragHandleRef.value?.contains(e.target as Node))
      return

    e.preventDefault()
    isDragging.value = true
    startX = e.clientX
    startY = e.clientY

    const parent = dragContainer.offsetParent as HTMLElement
    if (!hasCustomPosition.value && parent) {
      // 首次拖拽：从右上角绝对定位切换到 left/top 定位
      const rect = dragContainer.getBoundingClientRect()
      const parentRect = parent.getBoundingClientRect()
      position.value = {
        x: rect.left - parentRect.left,
        y: rect.top - parentRect.top,
      }
      hasCustomPosition.value = true
    }

    startPosX = position.value.x
    startPosY = position.value.y

    document.addEventListener(`pointermove`, onPointerMove)
    document.addEventListener(`pointerup`, onPointerUp)
    document.addEventListener(`pointercancel`, onPointerUp)
  }

  function onPointerMove(e: PointerEvent) {
    if (!isDragging.value)
      return

    const parent = dragContainer.offsetParent as HTMLElement
    if (!parent)
      return

    const dx = e.clientX - startX
    const dy = e.clientY - startY

    const parentRect = parent.getBoundingClientRect()
    const elRect = dragContainer.getBoundingClientRect()

    let newX = startPosX + dx
    let newY = startPosY + dy

    // 限制在父容器内
    newX = Math.max(0, Math.min(newX, parentRect.width - elRect.width))
    newY = Math.max(0, Math.min(newY, parentRect.height - elRect.height))

    position.value = { x: newX, y: newY }
  }

  function onPointerUp() {
    isDragging.value = false
    document.removeEventListener(`pointermove`, onPointerMove)
    document.removeEventListener(`pointerup`, onPointerUp)
    document.removeEventListener(`pointercancel`, onPointerUp)
  }

  dragContainer.addEventListener(`pointerdown`, onPointerDown)

  return () => {
    dragContainer.removeEventListener(`pointerdown`, onPointerDown)
    onPointerUp()
  }
}

let cleanupDrag: (() => void) | undefined

watch(containerRef, (el) => {
  cleanupDrag?.()
  if (el) {
    cleanupDrag = initDrag(el)
  }
})

onUnmounted(() => {
  cleanupDrag?.()
})

// 面板关闭时重置位置
watch(isPanelVisible, (visible) => {
  if (!visible) {
    hasCustomPosition.value = false
  }
})

// 点击外部关闭（非固定模式）。忽略列表里要带上桌面工具栏的目录按钮（.toc-toggle-btn）：
// 不然点那颗按钮打开面板的同一下点击，会被判定成「点在面板外」，开了又立刻被关掉
onClickOutside(panelRef, () => {
  if (!isPinFloatingToc.value && !isDragging.value) {
    isFloatingTocOpen.value = false
  }
}, { ignore: [triggerRef, `.toc-toggle-btn`] })

function handleToggle() {
  if (isPinFloatingToc.value) {
    isPinFloatingToc.value = false
    isFloatingTocOpen.value = false
  }
  else {
    isFloatingTocOpen.value = !isFloatingTocOpen.value
  }
}

function handlePin() {
  isPinFloatingToc.value = !isPinFloatingToc.value
  if (isPinFloatingToc.value) {
    isFloatingTocOpen.value = false
  }
}

function handleItemClick(url: string, title: string, level: number) {
  if (isDragging.value)
    return
  const id = url.replace(`#`, ``)
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: `smooth`, block: `start` })
  }

  window.dispatchEvent(new CustomEvent(`floating-toc:select`, {
    detail: { url, title, level },
  }))

  if (!isPinFloatingToc.value) {
    isFloatingTocOpen.value = false
  }
}

// 标题级别对应的样式
function getLevelStyle(level: number) {
  const indent = (level - 1) * 12
  return { paddingLeft: `${indent}px` }
}

function getLevelClass(level: number) {
  if (level === 1)
    return `font-semibold text-foreground`
  if (level === 2)
    return `font-medium text-foreground/90`
  return `text-muted-foreground`
}

const containerStyle = computed(() => {
  if (!hasCustomPosition.value)
    return {}
  return {
    left: `${position.value.x}px`,
    top: `${position.value.y}px`,
    right: `auto`,
  }
})
</script>

<template>
  <!-- 触发按钮：只在手机端画。桌面端正文卡片工具栏里已经有一颗同样开合这个面板的「目录」按钮
       （EditorTools.vue 的 .toc-toggle-btn），再画一颗悬浮按钮纯属重复，窄桌面下还会压住稿名和标签行 -->
  <Button
    v-show="active && isMobile"
    ref="triggerRef"
    variant="outline"
    size="icon"
    class="absolute z-50 rounded-full border-border/40 bg-background/60 text-muted-foreground/70 backdrop-blur-sm hover:bg-background/80 hover:text-foreground"
    :class="{ '!bg-accent/80 !text-accent-foreground': isPanelVisible }"
    :style="{ right: '16px', bottom: 'calc(var(--mobi-mobile-cta-zone) + 76px)' }"
    title="目录大纲"
    @click="handleToggle"
  >
    <MobiIcon :icon="ListTree" :size="20" />
  </Button>

  <!-- 可拖拽目录面板 -->
  <Transition
    enter-active-class="transition duration-base ease-standard"
    enter-from-class="opacity-0 translate-y-[-8px] scale-95"
    enter-to-class="opacity-100 translate-y-0 scale-100"
    leave-active-class="transition duration-fast ease-exit"
    leave-from-class="opacity-100 translate-y-0 scale-100"
    leave-to-class="opacity-0 translate-y-[-8px] scale-95"
  >
    <div
      v-if="isPanelVisible"
      ref="containerRef"
      class="absolute z-50 w-64 origin-top-left rounded-lg border bg-popover text-popover-foreground shadow-lg"
      :class="{ 'shadow-xl': isDragging }"
      :style="[
        isMobile ? { right: '24px', top: '64px' } : { left: '20px', top: '164px' },
        containerStyle,
      ]"
    >
      <div ref="panelRef">
        <!-- 面板头部（可拖拽） -->
        <div
          ref="dragHandleRef"
          class="flex items-center justify-between border-b px-3 py-2 select-none"
          :class="isDragging ? 'cursor-grabbing' : 'cursor-grab'"
        >
          <div class="flex items-center gap-1.5">
            <MobiIcon :icon="GripVertical" :size="14" class="text-muted-foreground/50" />
            <span class="text-sm font-medium tracking-wide text-muted-foreground uppercase">目录</span>
          </div>
          <button
            class="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            :title="isPinFloatingToc ? '取消固定' : '固定显示'"
            @click="handlePin"
          >
            <MobiIcon v-if="isPinFloatingToc" :icon="Pin" :size="14" />
            <MobiIcon v-else :icon="PinOff" :size="14" />
          </button>
        </div>

        <!-- 目录列表 -->
        <div class="custom-scroll max-h-80 overflow-y-auto overflow-x-hidden p-1.5">
          <template v-if="renderStore.titleList.length > 0">
            <button
              v-for="(item, index) in renderStore.titleList"
              :key="index"
              class="group flex w-full items-start rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent"
              :style="getLevelStyle(item.level)"
              @click="handleItemClick(item.url, item.title, item.level)"
            >
              <span
                class="mr-2 mt-1.5 inline-block size-1.5 shrink-0 rounded-full bg-current opacity-30 transition-opacity group-hover:opacity-70"
                :class="item.level <= 2 ? 'opacity-50' : ''"
              />
              <span
                class="line-clamp-2 leading-snug"
                :class="getLevelClass(item.level)"
              >
                {{ item.title }}
              </span>
            </button>
          </template>
          <div v-else class="px-3 py-6 text-center text-sm text-muted-foreground">
            暂无标题
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>
