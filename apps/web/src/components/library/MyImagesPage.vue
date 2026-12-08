<script setup lang="ts">
import { Image as ImageIcon, Loader2, Upload } from 'lucide-vue-next'
import ImageSpaceLibrary from '@/components/assets/ImageSpaceLibrary.vue'
import { MobiIcon } from '@/components/ui/icon'
import { useImageUploader } from '@/composables/useImageUploader'
import { useLibraryPageMode } from '@/composables/useLibraryPageMode'
import { checkImageForSpace } from '@/services/api/image-space-rules'
import { useAssetsStore } from '@/stores/assets'
import LibraryColumn from './LibraryColumn.vue'

// 我的图片：自己上传过的图，封面图也在这里。版式类的图排版在组件库里。
const search = ref(``)
const category = ref(`all`)
const sub = ref(`all`)
const { upload } = useImageUploader()
const fileInput = ref<HTMLInputElement | null>(null)
const busy = ref(false)
const progress = ref({ done: 0, total: 0 })
const dragging = ref(false)
const root = ref<HTMLElement | null>(null)
const assets = useAssetsStore()
// 页面模式（桌面稿子页）：标题行 + 搜索 + 方块网格；手机上仍是原来的窄列表
const { pageMode } = useLibraryPageMode()
const meta = computed(() => {
  if (!pageMode.value || assets.items.length === 0)
    return undefined
  return assets.done ? `${assets.items.length} 张` : `${assets.items.length} 张已加载`
})

async function uploadFiles(files: File[]) {
  const valid = files.filter((file) => {
    const result = checkImageForSpace(file)
    if (!result.ok)
      toast.warning(`${file.name}：${result.msg}`)
    return result.ok
  })
  if (!valid.length || busy.value)
    return
  busy.value = true
  progress.value = { done: 0, total: valid.length }
  let ok = 0
  try {
    for (const file of valid) {
      try {
        await upload(file)
        ok += 1
      }
      catch (error) {
        toast.error(`${file.name}：${(error as Error).message || `上传失败`}`)
      }
      progress.value = { ...progress.value, done: progress.value.done + 1 }
    }
  }
  finally {
    busy.value = false
  }
  if (ok)
    toast.success(`已上传 ${ok} 张图片`)
}

async function onPick(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ``
  await uploadFiles(files)
}

async function onDrop(event: DragEvent) {
  dragging.value = false
  await uploadFiles(Array.from(event.dataTransfer?.files ?? []).filter(file => file.type.startsWith(`image/`)))
}

// 页面模式下整个内容区都是拖放区：覆盖层盖住内容，但不拦截 drop（pointer-events: none），事件挂在根容器上
function hasFiles(event: DragEvent) {
  return Array.from(event.dataTransfer?.types ?? []).includes(`Files`)
}

function onPageDragOver(event: DragEvent) {
  if (!pageMode.value || !hasFiles(event))
    return
  event.preventDefault()
  dragging.value = true
}

function onPageDragLeave(event: DragEvent) {
  if (!pageMode.value)
    return
  // 在内容区里从一个子元素移到另一个不算离开
  if (event.relatedTarget instanceof Node && root.value?.contains(event.relatedTarget))
    return
  dragging.value = false
}

async function onPageDrop(event: DragEvent) {
  if (!pageMode.value || !hasFiles(event))
    return
  event.preventDefault()
  await onDrop(event)
}
</script>

<template>
  <div
    ref="root"
    class="my-images"
    @dragover="onPageDragOver"
    @dragleave="onPageDragLeave"
    @drop="onPageDrop"
  >
    <LibraryColumn
      v-model:search="search"
      v-model:category="category"
      v-model:sub="sub"
      title="我的图片"
      :meta="meta"
      :search-placeholder="pageMode ? '搜文件名' : ''"
      :categories="[]"
      :sub-filters="[]"
    >
      <template v-if="pageMode" #actions>
        <Button type="button" variant="ink" size="md" :disabled="busy" @click="fileInput?.click()">
          <MobiIcon v-if="busy" :icon="Loader2" :size="20" class="mr-2 animate-spin" />
          <MobiIcon v-else :icon="Upload" :size="20" class="mr-2" />
          {{ busy ? `正在上传 ${progress.done}/${progress.total}…` : '上传图片' }}
        </Button>
      </template>
      <div v-if="pageMode" class="my-images__tip">
        <MobiIcon :icon="ImageIcon" :size="16" />
        <span>把图片拖到这里，JPG / PNG / GIF。在正文里粘贴或插入的图片，也会自动存到这里。</span>
      </div>
      <div
        v-else
        class="my-images__drop"
        :class="{ 'is-dragging': dragging }"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
      >
        <div class="flex flex-wrap items-center gap-3">
          <Button type="button" variant="ink" size="md" :disabled="busy" @click="fileInput?.click()">
            <MobiIcon v-if="busy" :icon="Loader2" :size="20" class="mr-2 animate-spin" />
            <MobiIcon v-else :icon="Upload" :size="20" class="mr-2" />
            {{ busy ? `正在上传 ${progress.done}/${progress.total}…` : '上传图片' }}
          </Button>
          <p class="text-sm text-muted-foreground">
            JPG / PNG / GIF，也可以把图片拖到这里。上传过的图和封面图都在下面，可以复制地址或删除。
          </p>
        </div>
      </div>
      <ImageSpaceLibrary
        :variant="pageMode ? 'page' : 'panel'"
        :query="search"
        :uploading="busy"
        @upload="fileInput?.click()"
      />
    </LibraryColumn>
    <input ref="fileInput" type="file" multiple accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml" class="sr-only" @change="onPick">
    <div v-if="pageMode && dragging" class="my-images__overlay" aria-hidden="true">
      松开，上传图片
    </div>
  </div>
</template>

<style scoped>
.my-images {
  position: relative;
  height: 100%;
  min-height: 0;
}

/* 页面模式的拖放提示条：细虚线，常驻在网格上方 */
.my-images__tip {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
  padding: 10px 16px;
  border: 1.5px dashed var(--mobi-line-strong);
  border-radius: var(--mobi-radius-card);
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-sm);
}

/* 拖入文件时盖住整个内容区；不拦截鼠标，drop 事件落到下面的根容器上 */
.my-images__overlay {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: grid;
  place-items: center;
  border: 2px dashed var(--mobi-primary);
  border-radius: var(--mobi-radius-card);
  background: color-mix(in srgb, var(--mobi-tint-peri) 80%, transparent);
  color: var(--mobi-text);
  font-size: var(--mobi-fs-lg);
  pointer-events: none;
}

.my-images__drop {
  margin-bottom: 16px;
  padding: 16px;
  border: 1px dashed var(--mobi-line-strong);
  border-radius: 12px;
  background: var(--mobi-bg);
}

.my-images__drop.is-dragging {
  border-color: var(--mobi-primary);
  background: var(--mobi-primary-soft);
}

/* 手机上的窄列表（面板变体）：图片按宽度自动多列；页面变体自己有 .asset-tiles，不受影响 */
:deep(ul.grid) {
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
}
</style>
