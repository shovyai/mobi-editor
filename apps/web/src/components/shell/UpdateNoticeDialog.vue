<script setup lang="ts">
import type { ChangelogRelease } from '@/utils/app-update'
import { splitInlineCode } from '@/utils/app-update'

defineProps<{
  visible: boolean
  releases: ChangelogRelease[]
  title: string
  description?: string
}>()

const emit = defineEmits<{ close: [] }>()

function onUpdate(open: boolean) {
  if (!open)
    emit(`close`)
}
</script>

<template>
  <Dialog :open="visible" @update:open="onUpdate">
    <DialogContent class="sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription v-if="description">
          {{ description }}
        </DialogDescription>
      </DialogHeader>

      <div class="max-h-[60vh] space-y-6 overflow-y-auto pr-1">
        <section v-for="release in releases" :key="release.version" class="space-y-3">
          <h3 class="flex items-baseline gap-2 text-sm font-semibold">
            v{{ release.version }}
            <span class="text-xs font-normal text-mobi-t2">{{ release.date }}</span>
          </h3>
          <div v-for="section in release.sections" :key="section.title" class="space-y-1.5">
            <h4 class="text-sm font-medium text-mobi-t2">
              {{ section.title }}
            </h4>
            <ul class="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-mobi-text">
              <li v-for="(item, index) in section.items" :key="index">
                <template v-for="(segment, i) in splitInlineCode(item)" :key="i">
                  <code v-if="segment.code" class="rounded bg-mobi-surface-sunken px-1 py-0.5 text-xs">{{ segment.text }}</code>
                  <template v-else>
                    {{ segment.text }}
                  </template>
                </template>
              </li>
            </ul>
          </div>
        </section>
      </div>

      <DialogFooter>
        <Button @click="emit('close')">
          知道了
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
