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

withDefaults(defineProps<{
  title: string
  contentClass?: string
  /** tall：固定 70dvh（样式）；half：50dvh（「全部主题」，露出上面的预览）；auto：随内容，最高 80dvh（「⋯」菜单） */
  size?: `tall` | `auto` | `half`
}>(), { size: `tall` })

const open = defineModel<boolean>(`open`, { default: false })
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40 bg-mobi-scrim" />
      <DialogContent class="bottom-sheet fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl border border-mobi-line bg-mobi-surface outline-none" :aria-describedby="undefined" :class="[contentClass, { 'max-h-[80dvh]': size === 'auto', 'h-[50dvh]': size === 'half', 'h-[70dvh]': size === 'tall' }]">
        <header class="bottom-sheet-header flex items-center justify-between px-4">
          <DialogTitle class="bottom-sheet-title text-base text-mobi-text">
            <slot name="title">
              {{ title }}
            </slot>
          </DialogTitle>
          <DialogClose class="bottom-sheet-close inline-flex size-11 items-center justify-center rounded-md text-mobi-text" aria-label="关闭">
            <MobiIcon :icon="X" :size="20" />
          </DialogClose>
        </header>
        <div class="min-h-0 flex-1 overflow-y-auto">
          <slot />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.bottom-sheet {
  animation: mobi-sheet-in var(--mobi-dur-base) var(--mobi-ease-standard);
}

@keyframes mobi-sheet-in {
  from { transform: translateY(16px); }
  to { transform: translateY(0); }
}

@media (prefers-reduced-motion: reduce) {
  .bottom-sheet {
    animation: none;
  }
}
</style>
