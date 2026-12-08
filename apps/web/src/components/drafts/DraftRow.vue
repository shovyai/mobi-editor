<script setup lang="ts">
import { Star, Trash2, Undo2 } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { paperChar, paperTint, trashUrgency } from '@/utils/draft-paper'

/**
 * 稿子页（桌面）的一行：纸张缩略块 + 标题与摘要 + 元信息 + 操作。
 * variant="trash" 是「最近删除」里的变体：元信息是「还剩 N 天」，操作是恢复 / 彻底删除，常显。
 */
const props = withDefaults(defineProps<{
  variant?: 'draft' | 'trash'
  id: string
  title: string
  excerpt: string
  chars: number
  /** 稿子：最近修改（刚刚 / 昨天 / 3 天前） */
  updated?: string
  /** 最近删除：还剩几天 */
  daysLeft?: number
  current?: boolean
  favorite?: boolean
}>(), {
  variant: `draft`,
  updated: ``,
  daysLeft: 0,
  current: false,
  favorite: false,
})

const emit = defineEmits<{
  (e: 'open'): void
  (e: 'toggleFavorite'): void
  (e: 'remove'): void
  (e: 'restore'): void
  (e: 'purge'): void
}>()

const isTrash = computed(() => props.variant === `trash`)
const tint = computed(() => paperTint(props.id))
const urgent = computed(() => trashUrgency(props.daysLeft) === `urgent`)
</script>

<template>
  <div class="d-row" :class="{ 'is-current': current, 'is-trash': isTrash }" :data-draft-id="id">
    <span class="d-paper" :class="`d-paper--${tint}`" aria-hidden="true">{{ paperChar(title) }}</span>

    <template v-if="!isTrash">
      <button type="button" class="d-row__main" @click="emit(`open`)">
        <span class="d-row__title">
          <span class="d-row__name">{{ title || `未命名` }}</span>
          <span v-if="current" class="d-pill">正在写</span>
        </span>
        <span class="d-row__excerpt">{{ excerpt }}</span>
      </button>
      <span class="d-row__meta">{{ updated }} · {{ chars }} 字</span>
      <span class="d-row__actions" :class="favorite ? 'is-visible' : ''">
        <button
          type="button"
          class="d-row__icon"
          :class="favorite ? 'is-on' : ''"
          :aria-label="favorite ? '取消收藏' : '收藏'"
          :aria-pressed="favorite"
          @click="emit(`toggleFavorite`)"
        >
          <MobiIcon :icon="Star" :size="20" :fill="favorite ? 'currentColor' : 'none'" />
        </button>
        <button type="button" class="d-row__icon" aria-label="删除，进最近删除" @click="emit(`remove`)">
          <MobiIcon :icon="Trash2" :size="20" />
        </button>
      </span>
    </template>

    <template v-else>
      <span class="d-row__main d-row__main--static">
        <span class="d-row__title"><span class="d-row__name">{{ title || `未命名` }}</span></span>
        <span class="d-row__excerpt">{{ excerpt }}</span>
      </span>
      <span class="d-row__meta">
        <span class="d-pill" :class="urgent ? 'd-pill--urgent' : 'd-pill--plain'">还剩 {{ daysLeft }} 天</span> · {{ chars }} 字
      </span>
      <span class="d-row__actions is-visible">
        <Button type="button" variant="outline" size="sm" @click="emit(`restore`)">
          <MobiIcon :icon="Undo2" class="mr-1" /> 恢复
        </Button>
        <Button type="button" variant="ghost" size="sm" class="text-mobi-danger" @click="emit(`purge`)">
          彻底删除
        </Button>
      </span>
    </template>
  </div>
</template>

<style scoped>
.d-row {
  position: relative;
  display: grid;
  grid-template-columns: 44px 1fr auto 76px;
  align-items: center;
  gap: 16px;
  padding: 12px 16px;
  border-radius: var(--mobi-radius-card);
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.d-row.is-trash {
  grid-template-columns: 44px 1fr auto auto;
}

.d-row:hover {
  background: var(--mobi-surface-sunken);
}

/* 当前稿子：选中描边（朱砂） */
.d-row.is-current {
  box-shadow: 0 0 0 1.5px var(--mobi-primary);
}

/* 纸张缩略块：底色按稿子 id 在五个色块里稳定挑一个，首字用宋体，底部两条短横线表示文字行 */
.d-paper {
  position: relative;
  display: grid;
  width: 44px;
  height: 56px;
  place-items: center;
  border-radius: 6px;
  font-family: var(--mobi-font-title);
  font-size: var(--mobi-fs-lg);
  font-weight: 500;
}

.d-paper::after {
  content: '';
  position: absolute;
  right: 8px;
  bottom: 8px;
  left: 8px;
  height: 2px;
  border-radius: 1px;
  background: currentcolor;
  box-shadow: 0 -5px 0 currentcolor;
  opacity: 0.35;
}

.d-paper--sand {
  background: var(--mobi-tint-sand);
  color: var(--mobi-tint-sand-ink);
}

.d-paper--peri {
  background: var(--mobi-tint-peri);
  color: var(--mobi-tint-peri-ink);
}

.d-paper--mint {
  background: var(--mobi-tint-mint);
  color: var(--mobi-tint-mint-ink);
}

.d-paper--butter {
  background: var(--mobi-tint-butter);
  color: var(--mobi-tint-butter-ink);
}

.d-paper--blush {
  background: var(--mobi-tint-blush);
  color: var(--mobi-tint-blush-ink);
}

.is-trash .d-paper {
  opacity: 0.7;
}

.d-row__main {
  display: block;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
}

button.d-row__main {
  cursor: pointer;
}

/* 整行可点：标题按钮的伪元素铺满整行，操作区单独抬到它上面 */
.d-row__main::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--mobi-radius-card);
}

.d-row__main--static::after {
  content: none;
}

.d-row__main:focus-visible {
  outline: none;
}

.d-row__main:focus-visible::after {
  outline: 2px solid var(--mobi-primary);
  outline-offset: -2px;
}

.d-row__title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-lg);
  font-weight: 600;
  line-height: 1.4;
}

.d-row__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.d-row__excerpt {
  display: block;
  overflow: hidden;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-md);
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.d-row__meta {
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-sm);
  text-align: right;
  white-space: nowrap;
}

.d-pill {
  display: inline-flex;
  height: 20px;
  flex-shrink: 0;
  align-items: center;
  padding: 0 8px;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-tint-sand);
  color: var(--mobi-tint-sand-ink);
  font-size: var(--mobi-fs-xs);
  font-weight: 500;
  line-height: 1;
}

.d-pill--urgent {
  background: var(--mobi-tint-blush);
  color: var(--mobi-tint-blush-ink);
}

/* 还剩天数充足时不上色，只当文字用 */
.d-pill--plain {
  height: auto;
  padding: 0;
  background: transparent;
  color: inherit;
  font-size: inherit;
  font-weight: 400;
}

.d-row__actions {
  position: relative;
  display: flex;
  min-width: 76px;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  opacity: 0;
  transition: opacity var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.d-row:hover .d-row__actions,
.d-row__actions:focus-within,
.d-row__actions.is-visible {
  opacity: 1;
}

.d-row__icon {
  display: inline-flex;
  width: 36px;
  height: 36px;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: transparent;
  color: var(--mobi-text-secondary);
  cursor: pointer;
}

.d-row__icon:hover {
  background: var(--mobi-fill-press);
  color: var(--mobi-text);
}

.d-row__icon.is-on {
  color: var(--mobi-tint-butter-ink);
}

.d-row__icon:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .d-row,
  .d-row__actions {
    transition-duration: 1ms;
  }
}
</style>
