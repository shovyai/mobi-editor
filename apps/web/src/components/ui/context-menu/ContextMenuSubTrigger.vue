<script setup lang="ts">
import type { ContextMenuSubTriggerProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import {
  ContextMenuSubTrigger,

  useForwardProps,
} from 'reka-ui'
import { MobiIcon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'

const props = defineProps<ContextMenuSubTriggerProps & { class?: HTMLAttributes[`class`], inset?: boolean }>()

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <ContextMenuSubTrigger
    v-bind="forwardedProps"
    :class="cn(
      'flex cursor-default select-none items-center rounded-md px-2.5 py-2 text-sm outline-hidden focus:bg-mobi-press focus:text-mobi-text data-[state=open]:bg-mobi-press data-[state=open]:text-mobi-text',
      inset && 'pl-8',
      props.class,
    )"
  >
    <slot />
    <MobiIcon :icon="ChevronRight" class="ml-auto" />
  </ContextMenuSubTrigger>
</template>
