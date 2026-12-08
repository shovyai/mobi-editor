<script setup lang="ts">
import { canOpenMobileImageSpaceDialog } from '@/config/retired-features'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { useUIStore } from '@/stores/ui'
import RecoveryBanner from './RecoveryBanner.vue'
import RecoveryCodeDialog from './RecoveryCodeDialog.vue'

const props = withDefaults(defineProps<{
  showTrigger?: boolean
}>(), {
  showTrigger: true,
})

const ui = useUIStore()
// 手机上这个按钮原本打开图片对话框；入口退场（config/retired-features.ts）后手机不画它，桌面仍去素材页
const showMine = computed(() => canOpenMobileImageSpaceDialog(ui.isMobile))

function openMine() {
  if (ui.isMobile)
    ui.openUploadImgDialog()
  else
    ui.openAssetsPage(`images`)
}
</script>

<template>
  <div v-if="isAssetLibraryEnabled()" class="flex items-center gap-2">
    <button
      v-if="props.showTrigger && showMine"
      type="button"
      class="inline-flex h-8 items-center rounded-md px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
      @click="openMine"
    >
      我的图片
    </button>
    <RecoveryCodeDialog />
    <RecoveryBanner />
  </div>
</template>
