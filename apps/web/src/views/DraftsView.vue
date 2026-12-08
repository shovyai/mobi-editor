<script setup lang="ts">
// 手机（isMobile）分支沿用原来的横向分类条和列表，布局和行为不变；桌面分支是左导航 + 右内容两块浮起的面板
import type { Post, TrashedPost } from '@/stores/post'
import type { DraftsSection } from '@/stores/ui'
import { FolderOpen, HardDrive, Star, Trash2, Undo2, Upload } from 'lucide-vue-next'
import { vListEnter } from '@/components/ai/list-enter'
import DraftRow from '@/components/drafts/DraftRow.vue'
import DraftsEmpty from '@/components/drafts/DraftsEmpty.vue'
import DraftsNav from '@/components/drafts/DraftsNav.vue'
import BlockLibraryPage from '@/components/library/BlockLibraryPage.vue'
import ImageLibraryPage from '@/components/library/ImageLibraryPage.vue'
import MyImagesPage from '@/components/library/MyImagesPage.vue'
import ThemeLibraryPage from '@/components/library/ThemeLibraryPage.vue'
import { MobiIcon } from '@/components/ui/icon'
import { useBrowserDraftExportReminder } from '@/composables/useBrowserDraftExportReminder'
import { useCreateDraft } from '@/composables/useCreateDraft'
import { usePanelWidths } from '@/composables/usePanelWidths'
import { useWidthDrag } from '@/composables/useWidthDrag'
import { isFeatureRetired } from '@/config/retired-features'
import { useAccountProfileStore } from '@/stores/accountProfile'
import { useEditorStore } from '@/stores/editor'
import { useExportStore } from '@/stores/export'
import { TRASH_KEEP_DAYS, usePostStore } from '@/stores/post'
import { useUIStore } from '@/stores/ui'
import { addPrefix } from '@/utils'
import { draftExcerpt } from '@/utils/draft-excerpt'
import { describeFolderPickerBlocker, shouldRemindBrowserDraftExport } from '@/utils/draft-folder'
import { countDraftCharacters } from '@/utils/draft-statistics'
import { PANEL_WIDTH_LIMITS } from '@/utils/panel-widths'
import { store } from '@/utils/storage'
import { trackEvent } from '@/utils/telemetry'
import { draftsSectionProps } from '@/utils/telemetry-events'

const uiStore = useUIStore()
const postStore = usePostStore()
const profileStore = useAccountProfileStore()
const editorStore = useEditorStore()
const exportStore = useExportStore()
const { markExported } = useBrowserDraftExportReminder()
const { posts, trash, currentPostId } = storeToRefs(postStore)
const { currentProfileId } = storeToRefs(profileStore)
const { draftsQuery: query, draftsSection: section, libraryPage, isMobile } = storeToRefs(uiStore)
const isAssetsSection = computed(() => section.value === `images` || section.value === `components` || section.value === `themes`)

const createDraft = useCreateDraft()

// 左导航的宽度：拖手柄调，松手后记在本机，下次打开照这个宽度；双击手柄回到默认。
// 窄桌面（<1280）收成图标栏，不在这里调。
const DRAFTS_NAV_DEFAULT_PX = 248
const { saved: savedWidths, remember: rememberWidth, forget: forgetWidth } = usePanelWidths()
const navLimit = PANEL_WIDTH_LIMITS.draftsNav
const navDrag = useWidthDrag({
  width: () => savedWidths.value.draftsNav ?? DRAFTS_NAV_DEFAULT_PX,
  limits: () => navLimit,
  commit: px => rememberWidth(`draftsNav`, px),
  reset: () => forgetWidth(`draftsNav`),
})
const navWidth = navDrag.current
const navDragging = navDrag.dragging
const folderId = ref<string | null>(null)
const dismissed = store.reactive(addPrefix(`draft_export_banner_dismissed`), false)
const lastExportedAt = store.reactive(addPrefix(`draft_export_exported_at`), 0)
const lastRemindedAt = store.reactive(addPrefix(`draft_export_reminded_at`), 0)

function isMine(post: Post) {
  return post.profileId == null || post.profileId === currentProfileId.value
}

const mine = computed(() => posts.value.filter(isMine))
const favorites = computed(() => mine.value.filter(post => post.favorite))
const trashed = computed(() => trash.value.filter(isMine))
const folders = computed(() => {
  const parentIds = new Set(mine.value.map(post => post.parentId).filter(Boolean))
  return mine.value
    .filter(post => parentIds.has(post.id))
    .map(post => ({ id: post.id, title: post.title, count: mine.value.filter(item => item.parentId === post.id).length }))
})

const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase()
  const source = section.value === `favorite` ? favorites.value : mine.value
  return source
    .filter(post => folderId.value == null || post.parentId === folderId.value)
    .filter(post => !needle || `${post.title}\n${post.content}`.toLowerCase().includes(needle))
    .slice()
    .sort((a, b) => new Date(b.updateDatetime).getTime() - new Date(a.updateDatetime).getTime())
})

const recent = computed(() => filtered.value.filter(post => Date.now() - new Date(post.updateDatetime).getTime() < 7 * 86400000))
const older = computed(() => filtered.value.filter(post => Date.now() - new Date(post.updateDatetime).getTime() >= 7 * 86400000))

// 桌面列表分两组；组为空就不出现
const groups = computed(() => [
  { label: `最近 7 天`, items: recent.value },
  { label: `更早`, items: older.value },
].filter(group => group.items.length))

// 空状态的种类；有内容时是 null
const emptyKind = computed<'all' | 'favorite' | 'search' | 'trash' | null>(() => {
  if (section.value === `trash`)
    return trashed.value.length ? null : `trash`
  if (filtered.value.length)
    return null
  if (query.value.trim())
    return `search`
  return section.value === `favorite` ? `favorite` : `all`
})

// 切分区 / 文件夹时列表重新入场；敲搜索词不换 key，不会反复动
const listKey = computed(() => `${section.value}|${folderId.value ?? ``}`)

const showBanner = computed(() => !dismissed.value && shouldRemindBrowserDraftExport({
  canUseFolderApi: false,
  draftCount: mine.value.length,
  now: Date.now(),
  lastRemindedAt: lastRemindedAt.value || null,
  lastExportedAt: lastExportedAt.value || null,
}))

const backupDays = computed(() => {
  if (!lastExportedAt.value)
    return null
  return Math.max(0, Math.floor((Date.now() - lastExportedAt.value) / 86400000))
})

const heading = computed(() => section.value === `trash` ? `最近删除` : section.value === `favorite` ? `收藏` : `稿子`)
const headingCount = computed(() => section.value === `trash` ? trashed.value.length : filtered.value.length)

function when(value: Date | string) {
  const date = new Date(value)
  const days = Math.floor((Date.now() - date.getTime()) / 86400000)
  if (days < 1)
    return `刚刚`
  if (days === 1)
    return `昨天`
  if (days < 7)
    return `${days} 天前`
  return date.toLocaleDateString(`zh-CN`, { month: `numeric`, day: `numeric` })
}

function trashLeft(item: TrashedPost) {
  const left = TRASH_KEEP_DAYS - Math.floor((Date.now() - new Date(item.deletedAt).getTime()) / 86400000)
  return Math.max(0, left)
}

function openPost(id: string) {
  postStore.currentPostId = id
  uiStore.step = `write`
}

function backup() {
  exportStore.exportEditorContent2MD(editorStore.getContent())
  markExported()
  dismissed.value = false
}

const folderBlocker = computed(() => describeFolderPickerBlocker({
  isSecureContext: typeof window !== `undefined` && window.isSecureContext,
  hasDirectoryPicker: typeof window !== `undefined` && `showDirectoryPicker` in window,
  origin: typeof location !== `undefined` ? location.origin : ``,
}))
// 「打开文件夹」入口退场（config/retired-features.ts）
const showOpenFolder = computed(() => !isFeatureRetired(`folderPanel`))
const openFolderDisabled = computed(() => Boolean(folderBlocker.value))

// 文件夹是写稿的导入源，面板在写页左侧：打开后回到写页
function openFolder() {
  uiStore.isOpenFolderPanel = true
  uiStore.step = `write`
}

function pickSection(next: DraftsSection) {
  section.value = next
  if (next === `components` && libraryPage.value !== `block` && libraryPage.value !== `image`)
    libraryPage.value = `block`
  folderId.value = null
}

// 经顶栏切到素材（或收藏、最近删除）时，上一次选的文件夹筛选不再保留
watch(section, (next) => {
  if (next !== `all`)
    folderId.value = null
})

watch(section, next => trackEvent(`drafts_section`, draftsSectionProps(next)))

function pickFolder(id: string) {
  section.value = `all`
  folderId.value = folderId.value === id ? null : id
}

// 手机端没有固定宽度的侧栏位置，换成贴顶的横向分类条，条目和桌面侧栏一一对应
const mobileSections = computed(() => [
  { id: `all`, label: `全部稿子 ${mine.value.length}`, active: section.value === `all` && folderId.value == null, pick: () => pickSection(`all`) },
  { id: `favorite`, label: `收藏 ${favorites.value.length}`, active: section.value === `favorite`, pick: () => pickSection(`favorite`) },
  ...folders.value.map(folder => ({ id: folder.id, label: folder.title, active: folderId.value === folder.id, pick: () => pickFolder(folder.id) })),
  { id: `images`, label: `我的图片`, active: section.value === `images`, pick: () => pickSection(`images`) },
  { id: `components`, label: `组件库`, active: section.value === `components`, pick: () => pickSection(`components`) },
  { id: `themes`, label: `主题`, active: section.value === `themes`, pick: () => pickSection(`themes`) },
  { id: `trash`, label: `最近删除 ${trashed.value.length}`, active: section.value === `trash`, pick: () => pickSection(`trash`) },
])

function restore(id: string) {
  const restored = postStore.restorePost(id)
  if (restored)
    toast.success(`已恢复「${restored.title || `未命名`}」`)
}

function purge(id: string) {
  postStore.purgePost(id)
}

onUnmounted(() => {
  query.value = ``
})
</script>

<template>
  <div v-if="isMobile" class="flex min-h-0 flex-1 flex-col bg-mobi-bg md:flex-row">
    <nav class="mobile-drafts-nav flex shrink-0 gap-2 overflow-x-auto border-b border-mobi-line px-4 py-3" aria-label="稿子分类">
      <button
        v-for="entry in mobileSections"
        :key="entry.id"
        type="button"
        class="inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-3 text-sm"
        :class="entry.active ? 'border-mobi-ink bg-mobi-ink text-mobi-on-ink' : 'border-mobi-line text-mobi-t2'"
        @click="entry.pick()"
      >
        {{ entry.label }}
      </button>
    </nav>

    <section v-if="isAssetsSection" class="assets-pane min-w-0 flex-1">
      <div class="mx-auto h-full max-w-[880px] px-4 pt-8 md:px-8">
        <MyImagesPage v-if="section === 'images'" />
        <template v-else-if="section === 'components'">
          <ImageLibraryPage v-if="libraryPage === 'image'" />
          <BlockLibraryPage v-else />
        </template>
        <ThemeLibraryPage v-else />
      </div>
    </section>
    <section v-else class="min-w-0 flex-1 overflow-y-auto px-4 pb-16 pt-10 md:px-8">
      <div class="mx-auto max-w-[880px]">
        <div class="mb-6 flex flex-col gap-3 md:flex-row md:items-baseline md:justify-between">
          <h1 class="font-serif-cn text-mobi-display font-medium text-mobi-text">
            {{ heading }}
            <span class="ml-2 font-sans text-base font-normal text-mobi-t2">{{ headingCount }} 篇</span>
          </h1>
          <span v-if="section !== 'trash'" class="flex items-center gap-3 text-sm text-mobi-t2">
            <button type="button" class="drafts-action" aria-label="导入 Markdown" @click="uiStore.toggleShowImportMdDialog(true)">
              <MobiIcon :icon="Upload" /> <span class="hidden md:inline">导入 Markdown</span>
            </button>
            <button v-if="showOpenFolder" type="button" class="drafts-action" aria-label="打开文件夹" :disabled="openFolderDisabled" :title="folderBlocker || undefined" @click="openFolder">
              <MobiIcon :icon="FolderOpen" /> <span class="hidden md:inline">打开文件夹</span>
            </button>
            按最近修改
          </span>
          <button v-else-if="trashed.length" type="button" class="text-sm text-mobi-danger underline-offset-4 hover:underline" @click="postStore.emptyTrash()">
            清空
          </button>
        </div>

        <div v-if="showBanner && section === 'all'" class="mb-8 flex flex-col gap-3 rounded-xl bg-mobi-caution-soft px-4 py-3 text-base text-mobi-caution md:flex-row md:items-center md:justify-between">
          <p class="flex min-w-0 items-start gap-3 md:items-center">
            <MobiIcon :icon="HardDrive" :size="20" class="mt-0.5 shrink-0 md:mt-0" />
            <span>
              稿子只存在这个浏览器里，清缓存会丢。<template v-if="backupDays != null">上次备份是 {{ backupDays }} 天前。</template>
            </span>
          </p>
          <span class="flex shrink-0 items-center gap-2">
            <Button type="button" variant="outline" size="md" class="bg-mobi-surface" @click="backup">备份一份</Button>
            <Button type="button" variant="ghost" size="md" class="text-mobi-caution" @click="dismissed = true">不再提醒</Button>
          </span>
        </div>

        <template v-if="section === 'trash'">
          <p class="mb-3 text-sm text-mobi-t2">
            删掉的稿子在这里留 {{ TRASH_KEEP_DAYS }} 天，之后自动清掉。
          </p>
          <p v-if="!trashed.length" class="py-10 text-center text-sm text-mobi-t2">
            没有删掉的稿子
          </p>
          <div v-for="item in trashed" :key="item.id" class="draft-row">
            <span class="draft-row__mark" aria-hidden="true" />
            <span class="min-w-0 flex-1">
              <span class="draft-row__title">{{ item.title || `未命名` }}</span>
              <span class="draft-row__excerpt">{{ draftExcerpt(item.content, 80) }}</span>
              <span class="draft-row__meta">还剩 {{ trashLeft(item) }} 天 · {{ countDraftCharacters(item.content) }} 字</span>
            </span>
            <span class="draft-row__actions is-visible">
              <Button type="button" variant="outline" size="md" @click="restore(item.id)">
                <MobiIcon :icon="Undo2" class="mr-1" /> 恢复
              </Button>
              <Button type="button" variant="ghost" size="md" class="text-mobi-danger" @click="purge(item.id)">
                彻底删除
              </Button>
            </span>
          </div>
        </template>

        <template v-else>
          <p v-if="!filtered.length" class="py-10 text-center text-sm text-mobi-t2">
            {{ section === 'favorite' ? '还没有收藏的稿子，鼠标移到稿子上点星标' : '没有找到稿子' }}
          </p>
          <template v-for="group in [{ label: '最近 7 天', items: recent }, { label: '更早', items: older }]" :key="group.label">
            <template v-if="group.items.length">
              <p class="group-label">
                {{ group.label }}
              </p>
              <div v-for="post in group.items" :key="post.id" class="draft-row">
                <span class="draft-row__mark" :class="post.id === currentPostId ? 'is-current' : ''" aria-hidden="true" />
                <button type="button" class="draft-row__main" @click="openPost(post.id)">
                  <span class="draft-row__title">{{ post.title || `未命名` }}</span>
                  <span class="draft-row__excerpt">{{ draftExcerpt(post.content, 80) }}</span>
                  <span class="draft-row__meta">{{ when(post.updateDatetime) }} · {{ countDraftCharacters(post.content) }} 字</span>
                </button>
                <span class="draft-row__actions" :class="post.favorite ? 'is-visible' : ''">
                  <button
                    type="button"
                    class="icon-btn"
                    :aria-label="post.favorite ? '取消收藏' : '收藏'"
                    :aria-pressed="!!post.favorite"
                    @click="postStore.toggleFavorite(post.id)"
                  >
                    <MobiIcon :icon="Star" :size="20" :fill="post.favorite ? 'currentColor' : 'none'" />
                  </button>
                  <button type="button" class="icon-btn" aria-label="删除，进最近删除" @click="postStore.delPost(post.id)">
                    <MobiIcon :icon="Trash2" :size="20" />
                  </button>
                </span>
              </div>
            </template>
          </template>
        </template>
      </div>
    </section>
  </div>

  <div v-else class="drafts-desk" :style="{ '--drafts-nav-w': `${navWidth}px` }">
    <!-- desktop -->
    <DraftsNav
      :mode="isAssetsSection ? 'assets' : 'drafts'"
      :section="section"
      :folder-id="folderId"
      :counts="{ all: mine.length, favorite: favorites.length, trash: trashed.length }"
      :folders="folders"
      @section="pickSection"
      @folder="pickFolder"
    />
    <div
      class="drafts-resize"
      :class="{ 'is-dragging': navDragging }"
      role="separator"
      aria-orientation="vertical"
      aria-label="调整左侧导航宽度"
      :aria-valuenow="navWidth"
      :aria-valuemin="navLimit.min"
      :aria-valuemax="navLimit.max"
      tabindex="0"
      title="拖动调整宽度，双击恢复"
      @pointerdown="navDrag.onPointerDown"
      @keydown="navDrag.onKeydown"
      @dblclick="navDrag.onDblclick"
    />

    <section v-if="isAssetsSection" class="drafts-panel drafts-panel--assets">
      <MyImagesPage v-if="section === 'images'" />
      <template v-else-if="section === 'components'">
        <ImageLibraryPage v-if="libraryPage === 'image'" />
        <BlockLibraryPage v-else />
      </template>
      <ThemeLibraryPage v-else />
    </section>

    <section v-else class="drafts-panel">
      <div class="drafts-head">
        <h1 class="drafts-heading font-serif-cn text-mobi-page">
          {{ heading }}
        </h1>
        <span class="drafts-count">{{ headingCount }} 篇</span>
        <span v-if="section !== 'trash'" class="drafts-tools">
          <button type="button" class="drafts-btn" aria-label="导入 Markdown" @click="uiStore.toggleShowImportMdDialog(true)">
            <MobiIcon :icon="Upload" /> <span class="hidden xl:inline">导入 Markdown</span>
          </button>
          <button v-if="showOpenFolder" type="button" class="drafts-btn" aria-label="打开文件夹" :disabled="openFolderDisabled" :title="folderBlocker || undefined" @click="openFolder">
            <MobiIcon :icon="FolderOpen" /> <span class="hidden xl:inline">打开文件夹</span>
          </button>
          <span class="drafts-sort">按最近修改</span>
        </span>
        <span v-else-if="trashed.length" class="drafts-tools">
          <button type="button" class="drafts-btn drafts-btn--danger" @click="postStore.emptyTrash()">
            清空
          </button>
        </span>
      </div>

      <div v-if="showBanner && section === 'all'" class="drafts-note">
        <MobiIcon :icon="HardDrive" :size="20" />
        <span class="drafts-note__text">
          稿子只存在这个浏览器里，清缓存会丢。<template v-if="backupDays != null">上次备份是 {{ backupDays }} 天前。</template>
        </span>
        <button type="button" class="drafts-btn drafts-btn--surface" @click="backup">
          备份一份
        </button>
        <button type="button" class="drafts-btn drafts-btn--quiet" @click="dismissed = true">
          不再提醒
        </button>
      </div>
      <p v-else-if="section === 'trash'" class="drafts-note drafts-note--sand">
        删掉的稿子留 {{ TRASH_KEEP_DAYS }} 天，之后自动清掉。
      </p>

      <div class="drafts-scroll">
        <DraftsEmpty
          v-if="emptyKind"
          :kind="emptyKind"
          :query="query"
          @create="createDraft"
          @import="uiStore.toggleShowImportMdDialog(true)"
          @clear-search="query = ``"
        />

        <div v-if="section === 'trash'" key="trash" v-list-enter class="drafts-list">
          <DraftRow
            v-for="item in trashed"
            :id="item.id"
            :key="item.id"
            variant="trash"
            :title="item.title"
            :excerpt="draftExcerpt(item.content, 80)"
            :chars="countDraftCharacters(item.content)"
            :days-left="trashLeft(item)"
            @restore="restore(item.id)"
            @purge="purge(item.id)"
          />
        </div>

        <div v-else :key="listKey" v-list-enter class="drafts-list">
          <template v-for="group in groups" :key="group.label">
            <p class="drafts-group">
              {{ group.label }} · {{ group.items.length }}
            </p>
            <DraftRow
              v-for="post in group.items"
              :id="post.id"
              :key="post.id"
              :title="post.title"
              :excerpt="draftExcerpt(post.content, 80)"
              :chars="countDraftCharacters(post.content)"
              :updated="when(post.updateDatetime)"
              :current="post.id === currentPostId"
              :favorite="!!post.favorite"
              @open="openPost(post.id)"
              @toggle-favorite="postStore.toggleFavorite(post.id)"
              @remove="postStore.delPost(post.id)"
            />
          </template>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.drafts-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

.drafts-action:hover:not(:disabled) {
  color: var(--mobi-text);
}

.drafts-action:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.drafts-action:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

/* 手机端只剩图标，补齐点击热区 */
@media (width <= 768px) {
  .drafts-action {
    min-height: 40px;
    padding: 0 8px;
  }
}

.assets-pane {
  min-height: 0;
  overflow: hidden;
}

.group-label {
  margin-top: 28px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--mobi-line);
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
}

.draft-row {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 20px 0;
  border-bottom: 1px solid var(--mobi-line);
}

.draft-row__mark {
  flex: 0 0 6px;
  width: 6px;
  height: 6px;
  margin-top: 10px;
  margin-left: 4px;
  border-radius: 1px;
}

.draft-row__mark.is-current {
  background: var(--mobi-primary);
}

.draft-row__main {
  display: block;
  min-width: 0;
  flex: 1;
  border: 0;
  background: transparent;
  padding: 0;
  text-align: left;
  cursor: pointer;
}

.draft-row__title,
.draft-row__excerpt,
.draft-row__meta {
  display: block;
}

.draft-row__title {
  overflow: hidden;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-lg);
  font-weight: 600;
  line-height: 24px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.draft-row__excerpt {
  margin-top: 4px;
  overflow: hidden;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-md);
  line-height: 22px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.draft-row__meta {
  margin-top: 6px;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-sm);
  line-height: 20px;
}

.draft-row__actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 4px;
  opacity: 0;
  transition: opacity var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.draft-row:hover .draft-row__actions,
.draft-row__actions:focus-within,
.draft-row__actions.is-visible {
  opacity: 1;
}

.icon-btn {
  display: inline-flex;
  width: 36px;
  height: 36px;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--mobi-text-secondary);
  cursor: pointer;
}

.icon-btn:hover {
  background: var(--mobi-fill-press);
  color: var(--mobi-text);
}

/* ---- 桌面：画布上两块浮起的面板，左导航右内容 ---- */
.drafts-desk {
  position: relative;
  display: grid;
  min-height: 0;
  min-width: 0;
  flex: 1;
  grid-template-columns: var(--drafts-nav-w, 248px) 1fr;
  grid-template-rows: minmax(0, 1fr);
  gap: 16px;
  padding: 0 20px 20px;
  background: var(--mobi-desk);
}

/* 导航和内容面板之间 16px 的间隙就是手柄：平时看不见，悬停 / 拖动时画一条细线 */
.drafts-resize {
  position: absolute;
  z-index: 2;
  top: 0;
  bottom: 20px;
  left: calc(20px + var(--drafts-nav-w, 248px));
  width: 16px;
  cursor: col-resize;
  touch-action: none;
}

.drafts-resize::after {
  content: '';
  position: absolute;
  inset-block: 24px;
  left: 50%;
  width: 3px;
  transform: translateX(-50%);
  border-radius: 2px;
  background: transparent;
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.drafts-resize:hover::after,
.drafts-resize:focus-visible::after {
  background: var(--mobi-line-strong);
}

.drafts-resize.is-dragging::after {
  background: var(--mobi-primary);
}

@media (width < 1280px) {
  .drafts-desk {
    grid-template-columns: 64px 1fr;
  }

  .drafts-resize {
    display: none;
  }
}

.drafts-panel {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  gap: 18px;
  padding: 28px 36px;
  border-radius: var(--mobi-radius-panel);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-ambient);
  overflow: hidden;
}

/* 素材页：库页面内部自己滚动，面板只负责外壳 */
.drafts-panel--assets {
  gap: 0;
}

.drafts-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.drafts-heading {
  margin: 0;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-2xl);
  font-weight: 500;
  line-height: 1.3;
}

.drafts-count {
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-md);
}

.drafts-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.drafts-sort {
  padding: 0 4px;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-sm);
}

.drafts-btn {
  display: inline-flex;
  height: 32px;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-field);
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

.drafts-btn:hover:not(:disabled) {
  background: var(--mobi-fill-selected);
}

.drafts-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.drafts-btn:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.drafts-btn--danger,
.drafts-btn--quiet {
  background: transparent;
}

.drafts-btn--danger {
  color: var(--mobi-danger);
}

.drafts-btn--quiet {
  color: var(--mobi-tint-butter-ink);
}

.drafts-btn--surface {
  background: var(--mobi-surface);
  color: var(--mobi-tint-butter-ink);
}

.drafts-note {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0;
  padding: 10px 16px;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-tint-butter);
  color: var(--mobi-tint-butter-ink);
  font-size: var(--mobi-fs-md);
}

.drafts-note__text {
  min-width: 0;
  flex: 1;
}

.drafts-note--sand {
  background: var(--mobi-tint-sand);
  color: var(--mobi-tint-sand-ink);
}

.drafts-scroll {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow-y: auto;
}

.drafts-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.drafts-group {
  margin: 0;
  padding: 6px 4px 0;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
}

.drafts-list > .drafts-group:not(:first-child) {
  padding-top: 16px;
}
</style>
