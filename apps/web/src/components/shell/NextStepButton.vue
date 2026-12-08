<script setup lang="ts">
import { ArrowRight } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { useUIStore } from '@/stores/ui'

const uiStore = useUIStore()
const { step } = storeToRefs(uiStore)

const label = computed(() => {
  if (step.value === `write`)
    return `下一步 · 排版`
  if (step.value === `layout`)
    return `下一步 · 发布`
  return ``
})

function goNext() {
  if (step.value === `write`)
    step.value = `layout`
  else if (step.value === `layout`)
    step.value = `publish`
}
</script>

<template>
  <Button
    v-if="label"
    type="button"
    size="md"
    class="group next-step-btn rounded-full"
    @click="goNext"
  >
    {{ label }}
    <MobiIcon :icon="ArrowRight" class="ml-1 transition-transform duration-fast group-hover:translate-x-0.5 motion-reduce:transform-none" />
  </Button>
</template>

<style scoped>
/* 主按钮：朱砂胶囊自带的色投影，不是普通按钮的中性阴影 */
.next-step-btn {
  box-shadow: var(--mobi-elev-fab);
}
</style>
