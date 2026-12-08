<script setup lang="ts">
import type { DropdownMenuSubTriggerProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import {
  DropdownMenuSubTrigger,

  useForwardProps,
} from 'reka-ui'
import { MobiIcon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'

const props = defineProps<DropdownMenuSubTriggerProps & { class?: HTMLAttributes[`class`] }>()

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <DropdownMenuSubTrigger
    v-bind="forwardedProps"
    :class="cn(
      'flex cursor-default select-none items-center rounded-md px-2.5 py-2 text-sm outline-hidden focus:bg-accent data-[state=open]:bg-accent',
      props.class,
    )"
  >
    <slot />
    <MobiIcon :icon="ChevronRight" class="ml-auto" />
  </DropdownMenuSubTrigger>
</template>
