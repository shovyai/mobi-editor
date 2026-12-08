<script setup lang="ts">
import type { Component } from 'vue'
import type { DraftsSection } from '@/stores/ui'
import { Folder, Star, Trash2 } from 'lucide-vue-next'
import { AssetsIcon, ComponentIcon, DraftIcon, MobiIcon, ThemeIcon } from '@/components/ui/icon'
import { isAssetLibraryEnabled } from '@/services/api/feature'

/**
 * 稿子页左侧的导航面板（桌面）。
 * 稿子模式：全部稿子 / 收藏 / 文件夹 / 最近删除；素材模式：我的图片 / 组件库 / 主题。
 * 窄桌面（<1280）收成 64 宽的图标栏，文字靠每行的 title / aria-label 兜底。
 */
const props = defineProps<{
  mode: 'drafts' | 'assets'
  section: DraftsSection
  folderId: string | null
  counts: { all: number, favorite: number, trash: number }
  folders: Array<{ id: string, title: string, count: number }>
}>()

const emit = defineEmits<{
  (e: 'section', value: DraftsSection): void
  (e: 'folder', id: string): void
}>()

interface NavItem {
  key: string
  label: string
  icon: Component
  count?: number
  active: boolean
  pick: () => void
}

const assetLibraryEnabled = isAssetLibraryEnabled()

function sectionItem(section: DraftsSection, label: string, icon: Component, count?: number): NavItem {
  return {
    key: section,
    label,
    icon,
    count,
    active: props.section === section && (section !== `all` || props.folderId == null),
    pick: () => emit(`section`, section),
  }
}

const topItems = computed<NavItem[]>(() => props.mode === `assets`
  ? [
      sectionItem(`images`, `我的图片`, AssetsIcon),
      sectionItem(`components`, `组件库`, ComponentIcon),
      sectionItem(`themes`, `主题`, ThemeIcon),
    ]
  : [
      sectionItem(`all`, `全部稿子`, DraftIcon, props.counts.all),
      sectionItem(`favorite`, `收藏`, Star, props.counts.favorite),
    ])

const folderItems = computed<NavItem[]>(() => props.folders.map(folder => ({
  key: folder.id,
  label: folder.title || `未命名`,
  icon: Folder,
  count: folder.count,
  active: props.folderId === folder.id,
  pick: () => emit(`folder`, folder.id),
})))

const trashItem = computed(() => sectionItem(`trash`, `最近删除`, Trash2, props.counts.trash))

function titleOf(item: NavItem) {
  return item.count == null ? item.label : `${item.label} · ${item.count}`
}
</script>

<template>
  <nav class="drafts-nav" :aria-label="mode === 'assets' ? '素材分类' : '稿子分类'">
    <button
      v-for="item in topItems"
      :key="item.key"
      type="button"
      class="nav-row"
      :class="item.active ? 'is-on' : ''"
      :title="titleOf(item)"
      :aria-label="item.label"
      :aria-current="item.active ? 'page' : undefined"
      @click="item.pick()"
    >
      <span class="nav-row__lead"><MobiIcon :icon="item.icon" :size="20" /><span class="nav-row__text">{{ item.label }}</span></span>
      <span v-if="item.count != null" class="nav-count">{{ item.count }}</span>
    </button>

    <template v-if="mode === 'drafts'">
      <p class="nav-label">
        文件夹
      </p>
      <button
        v-for="item in folderItems"
        :key="item.key"
        type="button"
        class="nav-row"
        :class="item.active ? 'is-on' : ''"
        :title="titleOf(item)"
        :aria-label="item.label"
        :aria-current="item.active ? 'page' : undefined"
        @click="item.pick()"
      >
        <span class="nav-row__lead"><MobiIcon :icon="item.icon" :size="20" /><span class="nav-row__text truncate">{{ item.label }}</span></span>
        <span class="nav-count">{{ item.count }}</span>
      </button>
    </template>

    <div class="drafts-nav__bottom">
      <button
        v-if="mode === 'drafts'"
        type="button"
        class="nav-row"
        :class="trashItem.active ? 'is-on' : ''"
        :title="titleOf(trashItem)"
        :aria-label="trashItem.label"
        :aria-current="trashItem.active ? 'page' : undefined"
        @click="trashItem.pick()"
      >
        <span class="nav-row__lead"><MobiIcon :icon="trashItem.icon" :size="20" /><span class="nav-row__text">{{ trashItem.label }}</span></span>
        <span class="nav-count">{{ trashItem.count }}</span>
      </button>
      <p v-else-if="assetLibraryEnabled" class="drafts-nav__hint">
        图片存在墨笔的图片空间。换电脑或清了缓存，用恢复码找回。
      </p>
    </div>
  </nav>
</template>

<style scoped>
.drafts-nav {
  display: flex;
  min-height: 0;
  flex-direction: column;
  gap: 2px;
  padding: 16px 12px;
  border-radius: var(--mobi-radius-panel);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-ambient);
  overflow-y: auto;
}

.nav-row {
  display: flex;
  width: 100%;
  height: 40px;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: transparent;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-md);
  text-align: left;
  cursor: pointer;
}

.nav-row__lead {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 12px;
}

.nav-row:hover {
  background: var(--mobi-fill-press);
}

.nav-row.is-on {
  background: var(--mobi-fill-selected);
  font-weight: 600;
}

.nav-row:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.nav-count {
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-sm);
  font-weight: 400;
}

.nav-label {
  padding: 16px 12px 4px;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
}

.drafts-nav__bottom {
  margin-top: auto;
}

.drafts-nav__hint {
  margin: 0;
  padding: 12px 14px;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-tint-sand);
  color: var(--mobi-tint-sand-ink);
  font-size: var(--mobi-fs-sm);
  line-height: 1.6;
}

/* 窄桌面：整列收成图标栏，名称和计数靠 title / aria-label */
@media (width < 1280px) {
  .nav-row {
    justify-content: center;
    padding: 0;
  }

  .nav-row__text,
  .nav-count,
  .nav-label,
  .drafts-nav__hint {
    display: none;
  }
}
</style>
