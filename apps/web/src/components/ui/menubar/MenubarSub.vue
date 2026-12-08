<script setup lang="ts">
import type { MenubarSubEmits } from 'reka-ui'
import { MenubarSub, useForwardPropsEmits } from 'reka-ui'
import { useFlatMenu } from './flat-menu'

interface MenubarSubRootProps {
  defaultOpen?: boolean
  open?: boolean
}

const props = defineProps<MenubarSubRootProps>()
const emits = defineEmits<MenubarSubEmits>()

const forwarded = useForwardPropsEmits(props, emits)
const flat = useFlatMenu()
</script>

<template>
  <div v-if="flat" class="flat-menu__group">
    <slot />
  </div>
  <MenubarSub v-else v-bind="forwarded">
    <slot />
  </MenubarSub>
</template>
