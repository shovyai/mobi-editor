<script setup lang="ts">
import type { MenubarSubTriggerProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import { MenubarSubTrigger, useForwardProps } from 'reka-ui'
import { MobiIcon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import { useFlatMenu } from './flat-menu'

const props = defineProps<MenubarSubTriggerProps & { class?: HTMLAttributes[`class`], inset?: boolean }>()

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})

const forwardedProps = useForwardProps(delegatedProps)
const flat = useFlatMenu()
</script>

<template>
  <h3 v-if="flat" class="flat-menu__label">
    <slot />
  </h3>
  <MenubarSubTrigger
    v-else
    v-bind="forwardedProps"
    :class="cn(
      'flex cursor-default select-none items-center rounded-md px-2.5 py-2 text-sm outline-hidden focus:bg-mobi-press focus:text-mobi-text data-[state=open]:bg-mobi-press data-[state=open]:text-mobi-text',
      inset && 'pl-8',
      props.class,
    )"
  >
    <slot />
    <MobiIcon :icon="ChevronRight" class="ml-auto" />
  </MenubarSubTrigger>
</template>
