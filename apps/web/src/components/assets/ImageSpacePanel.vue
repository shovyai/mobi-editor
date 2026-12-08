<script setup lang="ts">
import { recoveryDialogOpen } from '@/services/api/image-space'
import { useOwnerStore } from '@/stores/owner'
import { useUIStore } from '@/stores/ui'
import ImageSpaceLibrary from './ImageSpaceLibrary.vue'

const owner = useOwnerStore()
const ui = useUIStore()
const isMobile = computed(() => ui.isMobile)
const confirmText = ref(``)

function formatMb(bytes: number) {
  return `${Math.round(bytes / (1024 * 1024))} MB`
}

async function removeAll() {
  if (confirmText.value !== `删除`) {
    toast.error(`请输入「删除」`)
    return
  }
  await owner.deleteAll()
  confirmText.value = ``
  toast.success(`图片会在 30 天内从存储里清除`)
}

onMounted(() => {
  void owner.refresh()
})
</script>

<template>
  <DialogContent class="max-w-lg">
    <DialogHeader>
      <DialogTitle>图片</DialogTitle>
      <DialogDescription>
        图片存在墨笔的图片空间，地址公开但随机。单张不超过 10MB，只接受 JPG、PNG 和 GIF。
      </DialogDescription>
    </DialogHeader>
    <ImageSpaceLibrary v-if="isMobile" />
    <template v-else>
      <p v-if="owner.owner" class="text-sm">
        已用 {{ formatMb(owner.owner.storageBytes) }} / {{ formatMb(owner.owner.quotaBytes) }}
      </p>
      <p v-else class="text-sm text-muted-foreground">
        还没有图片。在正文里粘贴、拖入或插入图片，会自动存到这里。
      </p>
      <div class="flex flex-wrap gap-2">
        <Button type="button" variant="outline" @click="recoveryDialogOpen = true">
          查看恢复码
        </Button>
      </div>
      <div class="space-y-2 border-t pt-3">
        <p class="text-sm">
          删除全部图片
        </p>
        <Input v-model="confirmText" placeholder="输入删除" />
        <Button type="button" variant="outline" @click="removeAll">
          删除全部图片
        </Button>
      </div>
    </template>
    <p class="text-sm leading-5 text-muted-foreground">
      粘贴进公众号后，公众号通常会自动转存；要确认，保存草稿后在手机预览里看图片地址是否变成 mmbiz.qpic.cn。
    </p>
  </DialogContent>
</template>
