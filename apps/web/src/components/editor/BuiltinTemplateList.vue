<script setup lang="ts">
import type { BuiltinTemplate, TemplateGroup } from '@/utils/templates/types'
import { Search } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { useBuiltinTemplate } from '@/composables/useBuiltinTemplate'
import { useUIStore } from '@/stores/ui'
import { filterTemplates, templatesByGroup } from '@/utils/templates'

const uiStore = useUIStore()
const { applyTemplate, insertTemplate, themeLabel } = useBuiltinTemplate()

const groups: { id: TemplateGroup, label: string }[] = [
  { id: `industry`, label: `行业` },
  { id: `festival`, label: `节日` },
]

const group = ref<TemplateGroup>(`industry`)
const searchKeyword = ref(``)

const visible = computed(() => filterTemplates(group.value, searchKeyword.value))

async function onApply(item: BuiltinTemplate) {
  const applied = await applyTemplate(item)
  if (applied)
    uiStore.toggleShowTemplateDialog(false)
}

function onInsert(item: BuiltinTemplate) {
  if (insertTemplate(item))
    uiStore.toggleShowTemplateDialog(false)
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex gap-2">
      <div class="flex shrink-0 gap-1">
        <Button
          v-for="item in groups"
          :key="item.id"
          size="sm"
          :variant="group === item.id ? 'default' : 'outline'"
          :data-template-group="item.id"
          @click="group = item.id"
        >
          {{ item.label }} {{ templatesByGroup(item.id).length }}
        </Button>
      </div>
      <div class="relative flex-1">
        <MobiIcon :icon="Search" :size="14" class="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          v-model="searchKeyword"
          placeholder="搜行业、节日或用途"
          class="pl-9"
        />
      </div>
    </div>

    <div v-if="visible.length === 0" class="py-12 text-center">
      <p class="text-muted-foreground">
        没有匹配的模板
      </p>
    </div>

    <div v-else class="space-y-3">
      <div
        v-for="item in visible"
        :key="item.id"
        class="border rounded-lg p-4 hover:bg-muted/50 transition-colors"
        :data-library-template="item.id"
      >
        <div class="flex items-start justify-between gap-4">
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 mb-2">
              <h4 class="font-medium truncate">
                {{ item.name }}
              </h4>
              <span class="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                {{ themeLabel(item) }}
              </span>
            </div>
            <p class="text-sm text-muted-foreground line-clamp-2">
              {{ item.summary }}
            </p>
          </div>
          <div class="flex gap-2 flex-shrink-0">
            <Button size="sm" data-template-action="apply" @click="onApply(item)">
              使用
            </Button>
            <Button size="sm" variant="outline" data-template-action="insert" @click="onInsert(item)">
              插入到光标处
            </Button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
