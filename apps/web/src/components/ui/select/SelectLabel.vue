<script setup lang="ts">
import type { SelectLabelProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { SelectLabel } from 'reka-ui'
import { cn } from '@/lib/utils'

const props = defineProps<SelectLabelProps & { class?: HTMLAttributes[`class`] }>()
</script>

<template>
  <SelectLabel :class="cn('py-2 pl-8 pr-2.5 text-sm font-semibold', props.class)">
    <slot />
  </SelectLabel>
</template>
