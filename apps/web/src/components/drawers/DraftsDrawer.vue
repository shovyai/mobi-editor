<script setup lang="ts">
import type { Post } from '@/stores/post'
import { Search } from 'lucide-vue-next'
import LibraryKindSwitch from '@/components/drawers/LibraryKindSwitch.vue'
import SideDrawer from '@/components/drawers/SideDrawer.vue'
import { MobiIcon } from '@/components/ui/icon'
import { useAccountProfileStore } from '@/stores/accountProfile'
import { usePostStore } from '@/stores/post'
import { useUIStore } from '@/stores/ui'
import { draftExcerpt } from '@/utils/draft-excerpt'
import { paperChar, paperTint } from '@/utils/draft-paper'
import { countDraftCharacters } from '@/utils/draft-statistics'

const uiStore = useUIStore()
const postStore = usePostStore()
const profileStore = useAccountProfileStore()
const { draftsDrawerOpen } = storeToRefs(uiStore)
const { posts, trash, currentPostId } = storeToRefs(postStore)
const { currentProfileId } = storeToRefs(profileStore)

const query = ref(``)
const folderId = ref<string | null>(null)
const searchRef = ref<HTMLInputElement | null>(null)

const trashedCount = computed(() => trash.value.filter(post => post.profileId == null || post.profileId === currentProfileId.value).length)

const folders = computed(() => {
  const parentIds = new Set(posts.value.map(post => post.parentId).filter(Boolean))
  return posts.value.filter(post => parentIds.has(post.id))
})

const visiblePosts = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return posts.value
    .filter(post => post.profileId == null || post.profileId === currentProfileId.value)
    .filter(post => folderId.value == null || post.parentId === folderId.value || post.id === folderId.value)
    .filter(post => !needle || `${post.title}\n${post.content}`.toLowerCase().includes(needle))
    .slice()
    .sort((a, b) => new Date(b.updateDatetime).getTime() - new Date(a.updateDatetime).getTime())
})

const visibleCount = computed(() => visiblePosts.value.length)

const DAY_MS = 86400000
// 和稿子页一样分两组；组为空就不出现
const groups = computed(() => {
  const now = Date.now()
  const recent = visiblePosts.value.filter(post => now - new Date(post.updateDatetime).getTime() < 7 * DAY_MS)
  const older = visiblePosts.value.filter(post => now - new Date(post.updateDatetime).getTime() >= 7 * DAY_MS)
  return [{ label: `最近 7 天`, items: recent }, { label: `更早`, items: older }].filter(group => group.items.length)
})

function excerpt(post: Post) {
  return draftExcerpt(post.content, 42)
}

function when(value: Date | string) {
  const date = new Date(value)
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000)
  if (minutes < 1)
    return `刚刚`
  if (minutes < 60)
    return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24)
    return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days < 7)
    return `${days} 天前`
  return date.toLocaleDateString(`zh-CN`)
}

function openPost(id: string) {
  postStore.currentPostId = id
  draftsDrawerOpen.value = false
}

function createPost() {
  const created = postStore.addPost(`未命名`, null, currentProfileId.value)
  postStore.currentPostId = created.id
  draftsDrawerOpen.value = false
  uiStore.step = `write`
}

function openLibrary() {
  draftsDrawerOpen.value = false
  uiStore.draftsSection = `all`
  uiStore.step = `drafts`
}

function openTrash() {
  draftsDrawerOpen.value = false
  uiStore.draftsSection = `trash`
  uiStore.step = `drafts`
}

function onKey(event: KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== `k` || !draftsDrawerOpen.value)
    return
  event.preventDefault()
  searchRef.value?.focus()
}

onMounted(() => window.addEventListener(`keydown`, onKey))
onUnmounted(() => window.removeEventListener(`keydown`, onKey))
</script>

<template>
  <SideDrawer v-model:open="draftsDrawerOpen" title="稿子" :description="`${visibleCount} 篇`">
    <template #actions>
      <Button type="button" variant="ink" size="sm" @click="createPost">
        新建
      </Button>
    </template>
    <div class="dd-top">
      <LibraryKindSwitch class="mb-3" />
      <label class="dd-search">
        <MobiIcon :icon="Search" />
        <input
          ref="searchRef"
          v-model="query"
          type="search"
          placeholder="搜标题和正文"
          aria-label="搜标题和正文"
        >
        <kbd>⌘K</kbd>
      </label>
      <div v-if="folders.length" class="dd-chips" role="group" aria-label="按文件夹筛选">
        <button type="button" class="dd-chip" :class="{ 'is-on': folderId == null }" :aria-pressed="folderId == null" @click="folderId = null">
          全部
        </button>
        <button
          v-for="folder in folders"
          :key="folder.id"
          type="button"
          class="dd-chip"
          :class="{ 'is-on': folderId === folder.id }"
          :aria-pressed="folderId === folder.id"
          @click="folderId = folder.id"
        >
          {{ folder.title }}
        </button>
      </div>
    </div>
    <div class="dd-list">
      <template v-for="group in groups" :key="group.label">
        <p class="dd-label">
          {{ group.label }}
        </p>
        <button
          v-for="post in group.items"
          :key="post.id"
          type="button"
          class="dd-row"
          :class="{ 'is-current': post.id === currentPostId }"
          @click="openPost(post.id)"
        >
          <span class="dd-paper" :class="`dd-paper--${paperTint(post.id)}`" aria-hidden="true">{{ paperChar(post.title) }}</span>
          <span class="dd-row__text">
            <span class="dd-row__title">
              <span class="dd-row__name">{{ post.title || `未命名` }}</span>
              <span v-if="post.id === currentPostId" class="dd-pill">正在写</span>
            </span>
            <span class="dd-row__excerpt">{{ excerpt(post) }}</span>
            <span class="dd-row__meta">{{ when(post.updateDatetime) }} · {{ countDraftCharacters(post.content) }} 字</span>
          </span>
        </button>
      </template>
      <p v-if="!groups.length" class="dd-empty">
        {{ query.trim() ? `没有找到相关稿子` : `还没有稿子` }}
      </p>
    </div>
    <footer class="dd-foot">
      <button type="button" class="dd-foot__btn dd-foot__btn--quiet" @click="openTrash">
        最近删除 <span>{{ trashedCount }}</span>
      </button>
      <button type="button" class="dd-foot__btn" @click="openLibrary">
        全部 {{ posts.length }} 篇 →
      </button>
    </footer>
  </SideDrawer>
</template>

<style scoped>
/* 稿子抽屉：用稿子页同一套令牌（字号、圆角、色块、选中描边）。手机整屏，触控目标保持 44；电脑上收紧到 32 – 40 */
.dd-top {
  padding: 0 20px;
}

.dd-search {
  display: flex;
  height: 44px;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-field);
  color: var(--mobi-text-tertiary);
  transition: box-shadow var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.dd-search:focus-within {
  box-shadow: 0 0 0 2px var(--mobi-primary);
}

.dd-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-md);
  outline: none;
}

.dd-search input::placeholder {
  color: var(--mobi-text-tertiary);
}

.dd-search kbd {
  flex-shrink: 0;
  color: var(--mobi-text-tertiary);
  font-family: inherit;
  font-size: var(--mobi-fs-xs);
}

.dd-chips {
  display: flex;
  gap: 8px;
  padding: 12px 0 4px;
  overflow-x: auto;
}

.dd-chip {
  display: inline-flex;
  min-height: 44px;
  flex-shrink: 0;
  align-items: center;
  padding: 0 14px;
  border: 0;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-fill-selected);
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard), color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.dd-chip.is-on {
  background: var(--mobi-ink-solid);
  color: var(--mobi-text-on-ink);
}

.dd-chip:focus-visible,
.dd-row:focus-visible,
.dd-foot__btn:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.dd-list {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 12px 8px;
}

.dd-label {
  margin: 0;
  padding: 16px 8px 4px;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
}

.dd-row {
  display: grid;
  width: 100%;
  grid-template-columns: 36px 1fr;
  align-items: start;
  gap: 12px;
  padding: 10px 8px;
  border: 0;
  border-radius: var(--mobi-radius-card);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.dd-row:hover {
  background: var(--mobi-surface-sunken);
}

/* 当前稿子：朱砂选中描边，和稿子页一样 */
.dd-row.is-current {
  box-shadow: 0 0 0 1.5px var(--mobi-primary);
}

/* 纸张缩略块：底色按稿子 id 在五个色块里稳定挑一个，首字用宋体，底部两条短横线表示文字行 */
.dd-paper {
  position: relative;
  display: grid;
  width: 36px;
  height: 46px;
  place-items: center;
  border-radius: 6px;
  font-family: var(--mobi-font-title);
  font-size: var(--mobi-fs-md);
  font-weight: 500;
}

.dd-paper::after {
  content: '';
  position: absolute;
  right: 7px;
  bottom: 7px;
  left: 7px;
  height: 2px;
  border-radius: 1px;
  background: currentcolor;
  box-shadow: 0 -4px 0 currentcolor;
  opacity: 0.35;
}

.dd-paper--sand {
  background: var(--mobi-tint-sand);
  color: var(--mobi-tint-sand-ink);
}

.dd-paper--peri {
  background: var(--mobi-tint-peri);
  color: var(--mobi-tint-peri-ink);
}

.dd-paper--mint {
  background: var(--mobi-tint-mint);
  color: var(--mobi-tint-mint-ink);
}

.dd-paper--butter {
  background: var(--mobi-tint-butter);
  color: var(--mobi-tint-butter-ink);
}

.dd-paper--blush {
  background: var(--mobi-tint-blush);
  color: var(--mobi-tint-blush-ink);
}

.dd-row__text {
  display: block;
  min-width: 0;
}

.dd-row__title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-md);
  font-weight: 600;
  line-height: 1.4;
}

.dd-row__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dd-pill {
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

.dd-row__excerpt {
  display: block;
  overflow: hidden;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dd-row__meta {
  display: block;
  margin-top: 2px;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
}

.dd-empty {
  margin: 0;
  padding: 32px 8px;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-sm);
  text-align: center;
}

.dd-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 20px 12px;
  border-top: 1px solid var(--mobi-line);
}

.dd-foot__btn {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

.dd-foot__btn--quiet {
  color: var(--mobi-text-secondary);
}

.dd-foot__btn--quiet span {
  font-size: var(--mobi-fs-xs);
  font-variant-numeric: tabular-nums;
}

@media (min-width: 768px) {
  .dd-search {
    height: 40px;
  }

  .dd-chip {
    min-height: 32px;
  }

  .dd-foot__btn {
    min-height: 36px;
  }
}

@media (max-width: 767px) {
  .dd-search kbd {
    display: none;
  }
}
</style>
