<script setup lang="ts">
import { X } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { MobiIcon } from '@/components/ui/icon'

defineProps<{
  title: string
  description?: string
}>()

const open = defineModel<boolean>(`open`, { default: false })

// 电脑上抽屉和工作区的面板（写页的目录、排版页的主题栏）同高同位：上下取工作区画布的范围，扣掉画布的内边距（上 8、下 16）。
// 稿子页、发布页没有这块画布（高度为 0），退回 CSS 里的默认位置
const { height: windowHeight } = useWindowSize()
const frame = ref<{ top: number, height: number } | null>(null)

function measureFrame() {
  const canvas = document.querySelector<HTMLElement>(`.container-main-section`)
  const rect = canvas?.getBoundingClientRect()
  frame.value = rect && rect.height > 0 ? { top: rect.top + 8, height: rect.height - 8 - 16 } : null
}

watch([open, windowHeight], () => {
  if (open.value)
    nextTick(measureFrame)
}, { immediate: true })
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="side-drawer__scrim fixed inset-0 top-0 z-40 bg-mobi-scrim md:top-14" />
      <DialogContent
        :style="frame ? { '--drawer-top': `${frame.top}px`, '--drawer-h': `${frame.height}px` } : undefined"
        class="side-drawer fixed inset-0 z-50 flex h-full w-full max-w-none flex-col bg-mobi-surface outline-none md:inset-auto md:max-w-[380px]"
      >
        <header class="flex items-start justify-between gap-3 px-5 pb-2 pt-5">
          <div>
            <DialogTitle class="font-serif-cn text-mobi-page text-mobi-text">
              {{ title }}
            </DialogTitle>
            <p v-if="description" class="mt-1 text-sm text-mobi-t2">
              {{ description }}
            </p>
          </div>
          <div class="flex items-center gap-2">
            <slot name="actions" />
            <DialogClose
              class="inline-flex size-11 items-center justify-center rounded-md text-mobi-text hover:bg-mobi-press md:size-8"
              aria-label="关闭"
            >
              <MobiIcon :icon="X" :size="20" />
            </DialogClose>
          </div>
        </header>
        <div class="flex min-h-0 flex-1 flex-col">
          <slot />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.side-drawer {
  animation: mobi-drawer-in var(--mobi-dur-base) var(--mobi-ease-standard);
}

/* 电脑上抽屉是一张浮起的圆角面板，和主工作区的面板同一套圆角、阴影，四周留出间隙，不再贴边的整条平板；手机仍是整屏 */
@media (min-width: 768px) {
  .side-drawer {
    top: var(--drawer-top, calc(3.5rem + 4px));
    left: 16px;
    height: var(--drawer-h, calc(100% - 3.5rem - 16px));
    overflow: hidden;
    border-radius: var(--mobi-radius-panel);
    box-shadow: var(--mobi-elev-2);
  }
}

@keyframes mobi-drawer-in {
  from { transform: translateX(-16px); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .side-drawer {
    animation: none;
  }
}
</style>
