<script setup lang="ts">
import { Copy, Plus, Trash2 } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { EmptyIllustration } from '@/components/ui/illustration'
import { thumbUrl } from '@/services/api/feature'
import { useAssetsStore } from '@/stores/assets'
import { useEditorStore } from '@/stores/editor'
import { useUIStore } from '@/stores/ui'
import { filterAssets } from '@/utils/asset-grid'
import { copyPlain } from '@/utils/clipboard'
import { rememberRecentImages } from '@/utils/image-library'

// panel：侧栏 / 对话框 / 编辑器里的窄列表（原样）；page：桌面稿子页「我的图片」里的方块网格
const props = withDefaults(defineProps<{
  variant?: `panel` | `page`
  query?: string
}>(), {
  variant: `panel`,
  query: ``,
})

const assets = useAssetsStore()
const editor = useEditorStore()
const ui = useUIStore()
// 素材管理页里没有编辑器可插，只管理（复制地址、删除）；插图在写页的插图对话框里选
const canInsert = computed(() => ui.step !== `drafts`)
const pendingDeleteId = ref(``)
// 搜索只在页面变体里用；已加载的图片里筛，没加载完时末尾仍有「加载更多」
const shown = computed(() => filterAssets(assets.items, props.query))

onMounted(() => {
  void assets.refresh()
})

function formatBytes(size: number) {
  if (size < 1024)
    return `${size} B`
  if (size < 1024 * 1024)
    return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(`zh-CN`)
}

async function insert(id: string, url: string, name: string) {
  editor.insertAtCursor(`\n![](${url})\n`)
  rememberRecentImages([{ url, alt: name }])
  await assets.markUsed(id).catch(() => undefined)
  toast.success(`已插入`)
}

async function copyUrl(url: string) {
  try {
    await copyPlain(url)
    toast.success(`已复制图片地址`)
  }
  catch {
    toast.error(`复制图片地址失败`)
  }
}

async function remove(id: string) {
  await assets.remove(id)
  pendingDeleteId.value = ``
  toast.success(`已删除，删除后 30 天内从存储清除；已被缓存的副本可能稍晚失效`)
}
</script>

<template>
  <section v-if="variant === 'page'" class="asset-tiles-wrap">
    <ul class="asset-tiles">
      <li
        v-for="task in assets.queue"
        :key="task.id"
        class="asset-tile asset-tile--task"
        :class="`asset-tile--${task.status}`"
      >
        <template v-if="task.status === `uploading`">
          <span class="asset-tile__pct">{{ Math.round(task.progress * 100) }}%</span>
          <span class="asset-tile__task-name">{{ task.name }}</span>
          <Button type="button" size="sm" variant="ghost" @click="assets.cancel(task.id)">
            取消
          </Button>
          <span class="asset-tile__bar" aria-hidden="true">
            <span class="asset-tile__bar-fill" :style="{ width: `${Math.round(task.progress * 100)}%` }" />
          </span>
        </template>
        <template v-else-if="task.status === `error`">
          <span class="asset-tile__task-name">{{ task.name }}</span>
          <span class="asset-tile__error">{{ task.error }}</span>
          <span class="asset-tile__task-actions">
            <Button type="button" size="sm" variant="ghost" @click="assets.retry(task.id)">
              重试
            </Button>
            <Button type="button" size="sm" variant="ghost" @click="assets.dismiss(task.id)">
              关闭
            </Button>
          </span>
        </template>
        <template v-else-if="task.status === `done`">
          <span class="asset-tile__task-name">{{ task.name }}</span>
          <span class="asset-tile__task-state">完成</span>
          <Button type="button" size="sm" variant="ghost" @click="assets.dismiss(task.id)">
            关闭
          </Button>
        </template>
        <template v-else-if="task.status === `canceled`">
          <span class="asset-tile__task-name">{{ task.name }}</span>
          <span class="asset-tile__task-state">已取消</span>
          <Button type="button" size="sm" variant="ghost" @click="assets.dismiss(task.id)">
            关闭
          </Button>
        </template>
        <template v-else>
          <span class="asset-tile__task-name">{{ task.name }}</span>
          <span class="asset-tile__task-state">等待上传</span>
        </template>
      </li>

      <li v-for="asset in shown" :key="asset.id" class="asset-tile">
        <img :src="thumbUrl(asset.url)" :alt="asset.fileName" class="asset-tile__img" loading="lazy">
        <div class="asset-tile__shade">
          <p class="asset-tile__name">
            {{ asset.fileName }}
          </p>
          <p class="asset-tile__meta">
            {{ formatBytes(asset.sizeBytes) }} · {{ formatDate(asset.createdAt) }}
          </p>
        </div>
        <div class="asset-tile__actions">
          <button
            v-if="canInsert"
            type="button"
            class="asset-tile__btn"
            aria-label="插入图片"
            title="插入"
            @click="insert(asset.id, asset.url, asset.fileName)"
          >
            <MobiIcon :icon="Plus" :size="14" />
          </button>
          <button type="button" class="asset-tile__btn" aria-label="复制图片地址" title="复制地址" @click="copyUrl(asset.url)">
            <MobiIcon :icon="Copy" :size="14" />
          </button>
          <button type="button" class="asset-tile__btn" aria-label="删除图片" title="删除" @click="pendingDeleteId = asset.id">
            <MobiIcon :icon="Trash2" :size="14" />
          </button>
        </div>
        <div v-if="pendingDeleteId === asset.id" class="asset-tile__confirm" role="alertdialog" aria-label="确认删除这张图片">
          <p>已经贴进公众号的文章，如果公众号没有转存这张图，会显示不出来</p>
          <div class="asset-tile__confirm-actions">
            <Button type="button" size="sm" variant="outline" class="text-mobi-danger" @click="remove(asset.id)">
              确认删除
            </Button>
            <Button type="button" size="sm" variant="outline" @click="pendingDeleteId = ``">
              取消
            </Button>
          </div>
        </div>
      </li>
    </ul>

    <div v-if="query.trim() && assets.items.length > 0 && shown.length === 0" class="asset-tiles__none" role="status">
      <EmptyIllustration name="search" />
      <h3 class="asset-tiles__none-title font-serif-cn">
        没找到「{{ query.trim() }}」
      </h3>
      <p class="asset-tiles__none-text">
        {{ assets.done ? '换个关键词，或者清空搜索，看全部图片。' : '已加载的图片里没有匹配，试试加载更多' }}
      </p>
    </div>
    <div v-if="!assets.done" class="asset-tiles__more">
      <Button type="button" size="sm" variant="outline" :disabled="assets.loading" @click="assets.loadMore()">
        加载更多
      </Button>
    </div>
  </section>

  <section v-else class="mb-4 space-y-3">
    <header class="flex items-center justify-between">
      <h3 class="text-sm font-medium">
        我的图片
      </h3>
      <button v-if="!assets.done" type="button" class="text-sm text-muted-foreground" @click="assets.loadMore()">
        加载更多
      </button>
    </header>

    <div v-if="assets.queue.length" class="space-y-1">
      <div v-for="task in assets.queue" :key="task.id" class="flex items-center justify-between gap-2 text-sm">
        <span class="truncate">{{ task.name }}</span>
        <span v-if="task.status === `uploading`">{{ Math.round(task.progress * 100) }}%</span>
        <span v-else-if="task.status === `error`" class="text-mobi-danger">{{ task.error }}</span>
        <span v-else-if="task.status === `done`">完成</span>
        <span v-else-if="task.status === `canceled`">已取消</span>
        <button v-if="task.status === `error`" type="button" @click="assets.retry(task.id)">
          重试
        </button>
        <button v-if="task.status === `error` || task.status === `canceled` || task.status === `done`" type="button" @click="assets.dismiss(task.id)">
          关闭
        </button>
        <button v-if="task.status === `uploading`" type="button" @click="assets.cancel(task.id)">
          取消
        </button>
      </div>
    </div>

    <p v-if="!assets.loading && assets.items.length === 0" class="text-sm text-muted-foreground">
      还没有图片。在正文里粘贴、拖入或插入图片，会自动存到这里。
    </p>
    <ul class="grid grid-cols-2 gap-2">
      <li v-for="asset in assets.items" :key="asset.id" class="overflow-hidden rounded-md border">
        <img :src="thumbUrl(asset.url)" :alt="asset.fileName" class="aspect-square w-full object-cover">
        <div class="space-y-1 p-2">
          <p class="truncate text-sm">
            {{ asset.fileName }}
          </p>
          <p class="text-sm text-muted-foreground">
            {{ formatBytes(asset.sizeBytes) }} · {{ formatDate(asset.createdAt) }}
          </p>
          <div class="flex flex-wrap gap-1">
            <button v-if="canInsert" type="button" class="text-sm underline" @click="insert(asset.id, asset.url, asset.fileName)">
              插入
            </button>
            <button type="button" class="text-sm underline" @click="copyUrl(asset.url)">
              复制 URL
            </button>
            <button
              v-if="pendingDeleteId !== asset.id"
              type="button"
              class="text-sm underline"
              @click="pendingDeleteId = asset.id"
            >
              删除
            </button>
            <template v-else>
              <p class="text-sm text-muted-foreground">
                已经贴进公众号的文章，如果公众号没有转存这张图，会显示不出来
              </p>
              <button type="button" class="text-sm text-mobi-danger underline" @click="remove(asset.id)">
                确认删除
              </button>
            </template>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* 页面变体（桌面稿子页的「我的图片」）：方块网格，类名都带 asset-tile 前缀，不碰面板变体 */
.asset-tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.asset-tile {
  position: relative;
  aspect-ratio: 1;
  border-radius: var(--mobi-radius-card);
  overflow: hidden;
  background: var(--mobi-surface-sunken);
  transition: box-shadow var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.asset-tile:hover,
.asset-tile:focus-within {
  box-shadow: 0 0 0 1.5px var(--mobi-primary);
}

.asset-tile__img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* 底部渐隐遮罩盖在照片上，照片颜色不可控，所以这里用字面的黑底白字，不跟主题走 */
.asset-tile__shade {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  padding: 18px 10px 8px;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.5));
  color: #fff;
  font-size: var(--mobi-fs-xs);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.asset-tile__name,
.asset-tile__meta {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.asset-tile__meta {
  opacity: 0.8;
  font-variant-numeric: tabular-nums;
}

.asset-tile__actions {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  gap: 4px;
  opacity: 0;
  transition: opacity var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.asset-tile:hover .asset-tile__shade,
.asset-tile:focus-within .asset-tile__shade,
.asset-tile:hover .asset-tile__actions,
.asset-tile:focus-within .asset-tile__actions {
  opacity: 1;
}

.asset-tile__btn {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-surface);
  color: var(--mobi-text);
  box-shadow: var(--mobi-elev-soft);
  cursor: pointer;
}

.asset-tile__btn:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 1px;
}

.asset-tile__confirm {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 12px;
  background: color-mix(in srgb, var(--mobi-surface) 85%, transparent);
  color: var(--mobi-text);
  font-size: var(--mobi-fs-xs);
  text-align: center;
}

.asset-tile__confirm p {
  margin: 0;
}

.asset-tile__confirm-actions {
  display: flex;
  gap: 6px;
}

/* 上传队列占位块：排在已有图片前面 */
.asset-tile--task {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 12px 14px 22px;
  background: var(--mobi-field);
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-xs);
  text-align: center;
}

.asset-tile--uploading {
  background: var(--mobi-tint-peri);
  color: var(--mobi-tint-peri-ink);
}

.asset-tile--error {
  background: var(--mobi-tint-blush);
  color: var(--mobi-tint-blush-ink);
}

.asset-tile__pct {
  font-size: var(--mobi-fs-xl);
  font-variant-numeric: tabular-nums;
}

.asset-tile__task-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.asset-tile__error {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.asset-tile__task-actions {
  display: flex;
  gap: 4px;
}

.asset-tile__bar {
  position: absolute;
  right: 14px;
  bottom: 14px;
  left: 14px;
  height: 6px;
  border-radius: var(--mobi-radius-full);
  background: color-mix(in srgb, var(--mobi-tint-peri-ink) 18%, transparent);
  overflow: hidden;
}

.asset-tile__bar-fill {
  display: block;
  height: 100%;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-tint-peri-ink);
  transition: width var(--mobi-dur-base) var(--mobi-ease-standard);
}

.asset-tiles__none {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 40px 16px 24px;
  text-align: center;
}

.asset-tiles__none-title {
  margin: 8px 0 0;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-xl);
  font-weight: 500;
  line-height: 1.3;
}

.asset-tiles__none-text {
  max-width: 34ch;
  margin: 0;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-md);
  line-height: 1.6;
}

.asset-tiles__more {
  display: flex;
  justify-content: center;
  margin-top: 20px;
}

@media (prefers-reduced-motion: reduce) {
  .asset-tile,
  .asset-tile__shade,
  .asset-tile__actions,
  .asset-tile__bar-fill {
    transition: none;
  }
}
</style>
