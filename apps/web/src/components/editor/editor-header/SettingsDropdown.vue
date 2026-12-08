<script setup lang="ts">
import { CloudCog, Plus, SlidersHorizontal } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import {
  MenubarContent,
  MenubarMenu,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from '@/components/ui/menubar'
import { useProfileDialogs } from '@/composables/useProfileDialogs'
import { canOpenCustomHostSettings, canOpenImageHostSettings, enabledFeatureCount, FEATURE_SWITCH_GROUPS, getFeatureEnabled } from '@/config/retired-features'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { shouldShowWechatDraftButton } from '@/services/wechat-draft/visibility'
import { useUIStore } from '@/stores/ui'
import { useWechatDraftStore } from '@/stores/wechatDraft'

const props = withDefaults(defineProps<{
  asSub?: boolean
}>(), {
  asSub: false,
})

const { asSub } = toRefs(props)
const uiStore = useUIStore()
const { isDark, isOutlineShown } = storeToRefs(uiStore)
const draftStore = useWechatDraftStore()
const assetLibraryEnabled = isAssetLibraryEnabled()
// 图床设置对话框的菜单入口退场（config/retired-features.ts）：只留「桌面 + 图片空间开着 → 直接去我的图片页」这一条
const showImageHostEntry = computed(() => canOpenImageHostSettings({ isMobile: uiStore.isMobile, assetLibraryEnabled }))
const showCustomHostEntry = computed(() => canOpenCustomHostSettings(assetLibraryEnabled))
const enabledCount = computed(enabledFeatureCount)
const featureCount = FEATURE_SWITCH_GROUPS.reduce((total, group) => total + group.features.length, 0)
const draftAccountsVisible = shouldShowWechatDraftButton()
const {
  dialogMode,
  nameDraft,
  openCreate,
  closeDialog,
  confirm,
} = useProfileDialogs()

const Root = computed(() => asSub.value ? MenubarSub : MenubarMenu)
const Trigger = computed(() => asSub.value ? MenubarSubTrigger : MenubarTrigger)
const Content = computed(() => asSub.value ? MenubarSubContent : MenubarContent)

function openImageHostSettings() {
  // 图片空间开着时没有图床配置这回事：这里直接去「我的图片」
  if (assetLibraryEnabled && !uiStore.isMobile) {
    uiStore.openAssetsPage(`images`)
    return
  }
  uiStore.openUploadImgDialog()
}

// 图片空间模式下，13 个第三方图床收在「高级」里：对话框改显示图床设置，而不是图片面板
function openCustomHostSettings() {
  uiStore.openUploadImgDialog(undefined, { hostSettings: true })
}

function toggleLegacyPosts() {
  uiStore.closeAuxPanels(`posts`)
  uiStore.isOpenPostSlider = !uiStore.isOpenPostSlider
  if (uiStore.step === `drafts`)
    uiStore.leaveDrafts()
}

function openDraftAccounts() {
  draftStore.accountOpen = true
}
</script>

<template>
  <component :is="Root">
    <component :is="Trigger">
      设置
    </component>
    <component :is="Content" class="w-56" v-bind="asSub ? {} : { align: `start` }">
      <MenubarItem v-if="showImageHostEntry" @click="openImageHostSettings">
        <MobiIcon :icon="CloudCog" class="mr-2" />
        {{ assetLibraryEnabled ? `我的图片` : `图床配置` }}
      </MenubarItem>
      <MenubarItem v-if="draftAccountsVisible" @click="openDraftAccounts">
        公众号推送账号
      </MenubarItem>
      <MenubarItem v-if="asSub" @click="openCreate">
        <MobiIcon :icon="Plus" class="mr-2" />
        新建号
      </MenubarItem>
      <MenubarItem @click="uiStore.toggleOutlineShown()">
        {{ isOutlineShown ? `隐藏目录` : `显示目录` }}
      </MenubarItem>
      <MenubarItem @click="uiStore.toggleDark()">
        {{ isDark ? `浅色模式` : `深色模式` }}
      </MenubarItem>
      <MenubarItem
        class="feature-entry"
        aria-haspopup="dialog"
        @click="uiStore.isShowFeatureSettingsDialog = true"
        @select="uiStore.isShowFeatureSettingsDialog = true"
      >
        <MobiIcon :icon="SlidersHorizontal" class="mr-2" />
        功能开关
        <output class="feature-count" aria-label="已启用功能数">{{ enabledCount }}/{{ featureCount }}</output>
      </MenubarItem>
      <MenubarItem v-if="getFeatureEnabled('postsPanel')" @click="toggleLegacyPosts()">
        旧稿子侧栏
      </MenubarItem>
      <MenubarItem v-if="showCustomHostEntry" @click="openCustomHostSettings">
        高级：自定义图床
      </MenubarItem>
    </component>
  </component>
  <Dialog :open="dialogMode === `create`" @update:open="value => !value && closeDialog()">
    <DialogContent class="max-w-sm">
      <DialogHeader>
        <DialogTitle>新建号</DialogTitle>
        <DialogDescription>
          会切到新号并新建一篇「未命名」。当前这篇还在原来的号里。
        </DialogDescription>
      </DialogHeader>
      <Input v-model="nameDraft" maxlength="20" placeholder="号的名字" @keyup.enter="confirm" />
      <DialogFooter>
        <Button variant="outline" @click="closeDialog">
          取消
        </Button>
        <Button @click="confirm">
          确定
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.feature-entry:hover, .feature-entry:focus-visible {
  background: var(--mobi-primary-soft);
  color: var(--mobi-primary-text);
}

.feature-count {
  margin-left: auto;
  padding: 3px 7px;
  border: 1px solid var(--mobi-line);
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-surface);
  font: 600 var(--mobi-fs-xs)/1.2 var(--mobi-font-mono);
}
</style>
