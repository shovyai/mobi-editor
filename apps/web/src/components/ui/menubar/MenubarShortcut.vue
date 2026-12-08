<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'
import { useFlatMenu } from './flat-menu'

const props = defineProps<{
  class?: HTMLAttributes[`class`]
}>()
const flat = useFlatMenu()
</script>

<template>
  <!-- 快捷键只对键盘有意义，触屏的平铺菜单里不显示 -->
  <span v-if="!flat" :class="cn('ml-auto text-xs tracking-widest text-muted-foreground', props.class)">
    <slot />
  </span>
</template>
