<script setup lang="ts">
import type { MenubarItemEmits, MenubarItemProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import {
  MenubarItem,

  useForwardPropsEmits,
} from 'reka-ui'
import { cn } from '@/lib/utils'
import { useFlatMenu } from './flat-menu'
import './flat-menu.css'

const props = defineProps<MenubarItemProps & { class?: HTMLAttributes[`class`], inset?: boolean }>()

const emits = defineEmits<MenubarItemEmits>()

const delegatedProps = computed(() => {
  const { class: _, ...delegated } = props

  return delegated
})

const forwarded = useForwardPropsEmits(delegatedProps, emits)
const flat = useFlatMenu()
</script>

<template>
  <button
    v-if="flat"
    type="button"
    class="flat-menu__item"
    :disabled="props.disabled"
    @click="flat.close()"
  >
    <slot />
  </button>
  <MenubarItem
    v-else
    v-bind="forwarded"
    :class="cn(
      'relative flex cursor-default select-none items-center rounded-md px-2.5 py-2 text-sm text-mobi-text outline-hidden focus:bg-mobi-press focus:text-mobi-text data-disabled:pointer-events-none data-disabled:opacity-50',
      inset && 'pl-8',
      props.class,
    )"
  >
    <slot />
  </MenubarItem>
</template>
