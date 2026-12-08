<script setup lang="ts">
import { throttle } from 'es-toolkit'
import { ArrowUpFromLine } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'

type Target = HTMLElement | Window | null

const props = defineProps<{
  left?: number
  top?: number
  right?: number
  bottom?: number
  visibilityHeight?: number
  target?: string
  onClick?: (e: MouseEvent) => void
}>()

const visibilityHeight = ref(props.visibilityHeight ?? 400)
const visible = ref(false)

const target = ref<Target>(null)
let removeScrollListener: (() => void) | null = null

function scrollToTop(e: MouseEvent) {
  target.value?.scrollTo({ top: 0, left: 0, behavior: `smooth` })
  props.onClick?.(e)
}

const throttledScroll = throttle((el: Target) => {
  if (el instanceof HTMLElement) {
    visible.value = el.scrollTop > visibilityHeight.value
  }
  else {
    visible.value = window.scrollY > visibilityHeight.value
  }
}, 200, { edges: [`leading`, `trailing`] })

onMounted(() => {
  if (props.target) {
    target.value = document.getElementById(props.target)
  }
  else {
    target.value = window
  }

  if (!target.value) {
    return
  }

  const handleScroll = () => throttledScroll(target.value)
  target.value.addEventListener(`scroll`, handleScroll)
  removeScrollListener = () => target.value?.removeEventListener(`scroll`, handleScroll)
})

onUnmounted(() => {
  removeScrollListener?.()
  removeScrollListener = null
})
</script>

<template>
  <Button v-if="visible" variant="outline" size="icon" class="absolute z-50 rounded-full border-border/40 bg-background/60 text-muted-foreground/70 backdrop-blur-sm hover:bg-background/80 hover:text-foreground" :style="{ left: `${left}px`, top: `${top}px`, right: `${right}px`, bottom: `${bottom}px` }" @click="scrollToTop">
    <MobiIcon :icon="ArrowUpFromLine" :size="20" />
  </Button>
</template>
