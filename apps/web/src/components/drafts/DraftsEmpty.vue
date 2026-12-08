<script setup lang="ts">
import { EmptyIllustration } from '@/components/ui/illustration'
import { TRASH_KEEP_DAYS } from '@/stores/post'

/**
 * 稿子页（桌面）的空状态：插画 + 标题 + 一句话。除了搜索无结果用放大镜，其余三种都是稿纸和毛笔。
 * all：一篇稿子都没有；favorite：收藏为空；search：有搜索词却没结果；trash：最近删除为空。
 */
const props = defineProps<{
  kind: 'all' | 'favorite' | 'search' | 'trash'
  query?: string
}>()

const emit = defineEmits<{
  (e: 'create'): void
  (e: 'import'): void
  (e: 'clearSearch'): void
}>()

const art = computed(() => props.kind === `search` ? `search` : `paper`)

const heading = computed(() => {
  if (props.kind === `all`)
    return `还没有稿子`
  if (props.kind === `favorite`)
    return `还没有收藏`
  if (props.kind === `search`)
    return `没找到「${(props.query ?? ``).trim()}」`
  return `没有删掉的稿子`
})

const description = computed(() => {
  if (props.kind === `all`)
    return `写下第一篇，或者导入已有的 Markdown。`
  if (props.kind === `favorite`)
    return `鼠标移到稿子上，点星标就会收藏。`
  if (props.kind === `search`)
    return `换个关键词，或者清空搜索，看全部稿子。`
  return `删掉的稿子会在这里留 ${TRASH_KEEP_DAYS} 天。`
})
</script>

<template>
  <div class="drafts-empty" role="status">
    <EmptyIllustration :name="art" class="drafts-empty__art" />
    <h2 class="drafts-empty__title font-serif-cn text-xl">
      {{ heading }}
    </h2>
    <p class="drafts-empty__text">
      {{ description }}
    </p>
    <div v-if="kind === 'all'" class="drafts-empty__actions">
      <Button type="button" variant="outline" size="sm" @click="emit(`create`)">
        新建稿子
      </Button>
      <Button type="button" variant="ghost" size="sm" @click="emit(`import`)">
        导入 Markdown
      </Button>
    </div>
    <div v-else-if="kind === 'search'" class="drafts-empty__actions">
      <Button type="button" variant="outline" size="sm" @click="emit(`clearSearch`)">
        清空搜索
      </Button>
    </div>
  </div>
</template>

<style scoped>
.drafts-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 40px 0;
  text-align: center;
}

.drafts-empty__art {
  margin-bottom: 8px;
}

.drafts-empty__title {
  margin: 0;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-xl);
  font-weight: 500;
  line-height: 1.3;
}

.drafts-empty__text {
  max-width: 34ch;
  margin: 0;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-md);
  line-height: 1.6;
}

.drafts-empty__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
</style>
