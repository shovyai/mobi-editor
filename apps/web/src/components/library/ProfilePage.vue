<script setup lang="ts">
import { downloadFile } from '@mobi/shared/utils'
import { Check } from 'lucide-vue-next'
import AccountProfileImportDialog from '@/components/editor/AccountProfileImportDialog.vue'
import { MobiIcon } from '@/components/ui/icon'
import { useProfileDialogs } from '@/composables/useProfileDialogs'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { useAccountProfileStore } from '@/stores/accountProfile'

const profileStore = useAccountProfileStore()
const assetLibraryEnabled = isAssetLibraryEnabled()
const { profiles, currentProfile } = storeToRefs(profileStore)
const {
  dialogMode,
  nameDraft,
  canDelete,
  openCreate,
  openRename,
  openDelete,
  closeDialog,
  confirm,
} = useProfileDialogs()

const importer = ref<{ openImport: () => void } | null>(null)

function switchProfile(id: string) {
  profileStore.switchProfile(id)
}

function exportProfiles() {
  const payload = profileStore.exportProfiles()
  downloadFile(JSON.stringify(payload, null, 2), `墨笔-号配置.json`, `application/json`)
  toast.success(assetLibraryEnabled
    ? `已导出 ${payload.profiles.length} 个号。文件里有本机配置，只给自己换电脑用。`
    : `已导出 ${payload.profiles.length} 个号。文件里有图床密钥，只给自己换电脑用。`)
}

function openImport() {
  importer.value?.openImport()
}
</script>

<template>
  <section class="library-column profile-page" data-library-column>
    <AccountProfileImportDialog ref="importer" />
    <header class="profile-page__head">
      <h2>我的号</h2>
    </header>
    <p class="profile-page__lead">
      {{ assetLibraryEnabled ? `一个号记住主题、字号、主题色和外链引用。存在本机，不联网。` : `一个号记住主题、字号、主题色、图床和外链引用。存在本机，不联网。` }}
    </p>
    <button
      v-for="profile in profiles"
      :key="profile.id"
      type="button"
      class="profile-page__row"
      :data-profile-id="profile.id"
      @click="switchProfile(profile.id)"
    >
      <strong>{{ profile.name }}</strong>
      <MobiIcon v-if="profile.id === currentProfile?.id" :icon="Check" :size="14" />
    </button>
    <div class="profile-page__actions">
      <button type="button" @click="openCreate">
        新建号
      </button>
      <button type="button" @click="openRename">
        重命名
      </button>
      <button type="button" :disabled="!canDelete" @click="openDelete">
        删除这个号
      </button>
      <button type="button" @click="exportProfiles">
        导出号配置
      </button>
      <button type="button" @click="openImport">
        导入号配置
      </button>
    </div>
    <Dialog :open="dialogMode !== null" @update:open="value => !value && closeDialog()">
      <DialogContent v-if="dialogMode" class="max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {{ dialogMode === `create` ? `新建号` : dialogMode === `rename` ? `重命名` : `删除这个号` }}
          </DialogTitle>
          <DialogDescription>
            {{ dialogMode === `delete`
              ? (assetLibraryEnabled
                ? `稿子会留下，只是改挂到默认号。主题和字号配置会丢掉。`
                : `稿子会留下，只是改挂到默认号。主题、字号和图床配置会丢掉。`)
              : (assetLibraryEnabled
                ? `一个号记住一套主题、字号、主题色和外链引用。稿子还是稿子。`
                : `一个号记住一套主题、字号、主题色、图床和外链引用。稿子还是稿子。`) }}
          </DialogDescription>
        </DialogHeader>
        <Input
          v-if="dialogMode !== `delete`"
          v-model="nameDraft"
          maxlength="20"
          placeholder="号的名字"
          @keyup.enter="confirm"
        />
        <DialogFooter>
          <Button variant="outline" @click="closeDialog">
            取消
          </Button>
          <Button :variant="dialogMode === `delete` ? `destructive` : `default`" @click="confirm">
            {{ dialogMode === `delete` ? `删除` : `确定` }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
</template>

<style scoped lang="less">
.profile-page {
  display: flex;
  height: 100%;
  min-width: 0;
  flex-direction: column;
  background: hsl(var(--background));
  border-right: 1px solid hsl(var(--border) / 0.8);
}

.profile-page__head {
  padding: 12px 12px 0;
}

.profile-page__head h2 {
  margin: 0;
  font-size: var(--mobi-fs-md);
  font-weight: 650;
}

.profile-page__lead {
  margin: 8px 12px 12px;
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-sm);
  line-height: 1.5;
}

.profile-page__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 10px 8px;
  padding: 10px;
  border: 1px solid hsl(var(--border));
  border-radius: 10px;
  background: hsl(var(--background));
  text-align: left;
}

.profile-page__row strong {
  font-size: var(--mobi-fs-sm);
}

.profile-page__actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 8px 10px 16px;
}

.profile-page__actions button {
  height: 32px;
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
  padding: 0 10px;
  font-size: var(--mobi-fs-sm);
  text-align: left;
}

.profile-page__actions button:disabled {
  opacity: 0.45;
}
</style>
