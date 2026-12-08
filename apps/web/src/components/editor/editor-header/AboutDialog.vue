<script setup lang="ts">
import type { ChangelogRelease } from '@/utils/app-update'
import { ref } from 'vue'
import UpdateNoticeDialog from '@/components/shell/UpdateNoticeDialog.vue'
import { loadReleases } from '@/utils/changelog-source'

const props = defineProps({
  visible: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits([`close`])

function onUpdate(val: boolean) {
  if (!val) {
    emit(`close`)
  }
}

const appVersion = typeof __APP_VERSION__ !== `undefined` ? __APP_VERSION__ : `dev`
const sourceUrl = `https://github.com/shovyai/mobi-editor`

const historyVisible = ref(false)
const historyReleases = ref<ChangelogRelease[]>([])

async function openHistory() {
  try {
    historyReleases.value = await loadReleases()
    historyVisible.value = true
  }
  catch {
    toast.error(`更新记录加载失败，请检查网络后重试`)
  }
}

function onRedirect(url: string) {
  window.open(url, `_blank`)
}
</script>

<template>
  <Dialog :open="props.visible" @update:open="onUpdate">
    <DialogContent>
      <DialogHeader>
        <DialogTitle>关于墨笔</DialogTitle>
      </DialogHeader>
      <div class="space-y-3 py-2 text-center">
        <svg class="mx-auto" width="56" height="56" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="64" height="64" rx="15" fill="#BD3F28" />
          <path d="M46 11C46 30.5 37 44 17.5 52.5L13.5 44.5C28 37 34.5 26.5 34.5 11Z" fill="#FAF8F5" />
        </svg>
        <h3 class="text-base font-semibold">
          墨笔
        </h3>
        <p class="text-sm text-muted-foreground">
          写完就能贴进公众号的 Markdown 排版编辑器
        </p>
        <p class="text-sm text-muted-foreground">
          v{{ appVersion }}
        </p>
      </div>

      <DialogFooter class="sm:justify-center">
        <Button variant="outline" @click="openHistory">
          更新记录
        </Button>
        <Button variant="outline" @click="onRedirect(sourceUrl)">
          开源仓库
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <UpdateNoticeDialog
    :visible="historyVisible"
    :releases="historyReleases"
    title="更新记录"
    @close="historyVisible = false"
  />
</template>
