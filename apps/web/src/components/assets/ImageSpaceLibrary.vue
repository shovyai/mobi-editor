<script setup lang="ts">
import type { RestoreChoiceEvent, RestoreChoiceState } from '@/services/api/restore-choice'
import { ChevronDown } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { EmptyIllustration } from '@/components/ui/illustration'
import { recoveryCodeSavedVersion, recoveryDialogOpen } from '@/services/api/image-space'
import { transitionRestoreChoice } from '@/services/api/restore-choice'
import { useAssetsStore } from '@/stores/assets'
import { useOwnerStore } from '@/stores/owner'
import { usageLevel } from '@/utils/asset-grid'
import AssetGrid from './AssetGrid.vue'

// panel：对话框 / 手机里的窄面板（原样）；page：桌面稿子页「我的图片」里的整页版式
withDefaults(defineProps<{
  variant?: `panel` | `page`
  query?: string
  uploading?: boolean
}>(), {
  variant: `panel`,
  query: ``,
  uploading: false,
})
const emit = defineEmits<{
  upload: []
}>()

const owner = useOwnerStore()
const assets = useAssetsStore()
const code = ref(``)
const showRestore = ref(false)
const confirmText = ref(``)
const restoreChoice = ref<RestoreChoiceState>({ targetCode: ``, choice: null, switchWarningOpen: false })
const choice = computed(() => restoreChoice.value.choice)
const switchWarningOpen = computed(() => restoreChoice.value.switchWarningOpen)
const restoring = ref(false)

function formatMb(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const usage = computed(() => owner.owner
  ? usageLevel(owner.owner.storageBytes, owner.owner.quotaBytes)
  : usageLevel(0, 0))
// 页面变体的空状态：没有图片空间，或者空间里确实一张都没有（上传队列里有东西时不算空）
const showEmpty = computed(() => !owner.owner || (!assets.loading && assets.items.length === 0 && assets.queue.length === 0))

async function restore(mode?: `switch` | `merge`, restoreCode = code.value.trim()) {
  restoring.value = true
  try {
    const body = await owner.restore(restoreCode, mode)
    if (body.needsChoice) {
      dispatchRestoreChoice({
        type: `needsChoice`,
        targetCode: restoreCode,
        choice: {
          currentAssets: body.currentAssets ?? 0,
          currentHasRecoveryCode: body.currentHasRecoveryCode ?? false,
        },
      })
      return
    }
    dispatchRestoreChoice({ type: `reset` })
    code.value = ``
    await assets.refresh()
    toast.success(`已恢复图片`)
  }
  catch (error) {
    toast.error((error as Error).message)
  }
  finally {
    restoring.value = false
  }
}

function dispatchRestoreChoice(event: RestoreChoiceEvent) {
  const result = transitionRestoreChoice(restoreChoice.value, event)
  restoreChoice.value = result.state
  if (result.effect === `openRecoveryDialog`)
    recoveryDialogOpen.value = true
  if (result.effect === `switch`)
    void restore(`switch`, result.state.targetCode)
}

const requestSwitch = () => dispatchRestoreChoice({ type: `requestSwitch` })
const confirmSwitch = () => dispatchRestoreChoice({ type: `confirmSwitch` })
const saveRecoveryCodeFirst = () => dispatchRestoreChoice({ type: `openRecoveryDialog` })

watch(recoveryCodeSavedVersion, () => {
  dispatchRestoreChoice({ type: `recoveryCodeSaved` })
})

async function forget() {
  await owner.forgetThisBrowser()
  assets.items.splice(0, assets.items.length)
  toast.success(`这台设备已忘记图片空间`)
}

async function removeAll() {
  if (confirmText.value !== `删除`) {
    toast.error(`请输入「删除」`)
    return
  }
  await owner.deleteAll()
  assets.items.splice(0, assets.items.length)
  confirmText.value = ``
  toast.success(`图片会在 30 天内从存储里清除`)
}

onMounted(() => {
  void owner.refresh().then(() => {
    if (owner.owner)
      void assets.refresh()
  })
})
</script>

<template>
  <section v-if="variant === 'panel'" class="mb-4 space-y-3">
    <template v-if="owner.owner">
      <p class="text-sm text-muted-foreground">
        已用 {{ formatMb(owner.owner.storageBytes) }} / {{ formatMb(owner.owner.quotaBytes) }}
      </p>
      <AssetGrid />
      <div class="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" @click="recoveryDialogOpen = true">
          查看恢复码
        </Button>
        <Button type="button" size="sm" variant="outline" @click="forget">
          忘记这台设备
        </Button>
      </div>
      <div class="space-y-2">
        <Input v-model="code" placeholder="输入恢复码" />
        <Button type="button" size="sm" :disabled="restoring" @click="restore()">
          在这台设备恢复
        </Button>
        <div v-if="choice" class="space-y-2 rounded-md border p-3 text-sm">
          <p>这台设备上已有 {{ choice.currentAssets }} 张图片。</p>
          <div v-if="!switchWarningOpen" class="flex gap-2">
            <Button type="button" size="sm" :disabled="restoring" @click="restore(`merge`, restoreChoice.targetCode)">
              合并到恢复的空间
            </Button>
            <Button type="button" size="sm" variant="outline" :disabled="restoring" @click="requestSwitch">
              只切换
            </Button>
          </div>
          <div v-else class="space-y-2">
            <p>当前空间还没有恢复码。切换后这台设备就找不回这 {{ choice.currentAssets }} 张图（已经插进文章的图不受影响）。先保存恢复码？</p>
            <div class="flex gap-2">
              <Button type="button" size="sm" :disabled="restoring" @click="saveRecoveryCodeFirst">
                先保存恢复码
              </Button>
              <Button type="button" size="sm" variant="outline" :disabled="restoring" @click="confirmSwitch">
                仍然切换
              </Button>
            </div>
          </div>
        </div>
      </div>
      <div class="space-y-2">
        <Input v-model="confirmText" placeholder="输入删除" />
        <Button type="button" size="sm" variant="outline" @click="removeAll">
          删除全部图片
        </Button>
      </div>
    </template>
    <div v-else class="rounded-md border p-3 text-sm">
      <p>还没有图片。在正文里粘贴、拖入或插入图片，会自动存到这里。</p>
      <Button size="sm" class="mt-2" variant="outline" @click="showRestore = true">
        已有恢复码？
      </Button>
      <div v-if="showRestore" class="mt-3 space-y-2">
        <Input v-model="code" placeholder="输入恢复码" />
        <Button type="button" size="sm" :disabled="restoring" @click="restore()">
          在这台设备恢复
        </Button>
      </div>
    </div>
  </section>

  <section v-else class="image-page">
    <div v-if="owner.owner" class="image-page-usage">
      <span class="image-page-usage__text">已用 {{ formatMb(owner.owner.storageBytes) }} / {{ formatMb(owner.owner.quotaBytes) }}</span>
      <div
        class="image-page-usage__track"
        role="progressbar"
        aria-label="图片空间已用比例"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="Math.round(usage.ratio * 100)"
      >
        <span class="image-page-usage__fill" :class="{ 'is-warn': usage.level === 'warn' }" :style="{ width: `${usage.ratio * 100}%` }" />
      </div>
    </div>

    <AssetGrid v-if="owner.owner" v-show="!showEmpty" variant="page" :query="query" />

    <div v-if="showEmpty" class="image-page-empty">
      <EmptyIllustration name="images" class="my-images__art" />
      <h3 class="image-page-empty__title">
        还没有图片
      </h3>
      <p class="image-page-empty__desc">
        在稿子里粘贴或拖入图片，会自动存到这里。也可以直接上传。
      </p>
      <div class="image-page-empty__actions">
        <Button type="button" variant="outline" size="md" :disabled="uploading" @click="emit('upload')">
          上传图片
        </Button>
        <button v-if="!showRestore" type="button" class="image-page-link" @click="showRestore = true">
          用恢复码找回
        </button>
      </div>
      <div v-if="showRestore" class="image-page-row">
        <Input v-model="code" class="image-page-input" placeholder="输入恢复码" />
        <Button type="button" size="sm" variant="outline" :disabled="restoring" @click="restore()">
          在这台设备恢复
        </Button>
      </div>
    </div>

    <details v-if="owner.owner" class="image-page-manage">
      <summary class="image-page-manage__head">
        <span>图片空间管理</span>
        <MobiIcon :icon="ChevronDown" :size="16" class="image-page-manage__chevron" />
      </summary>
      <div class="image-page-manage__body">
        <div class="image-page-row">
          <Button type="button" size="sm" variant="outline" @click="recoveryDialogOpen = true">
            查看恢复码
          </Button>
          <Button type="button" size="sm" variant="outline" @click="forget">
            忘记这台设备
          </Button>
        </div>
        <div class="image-page-block">
          <div class="image-page-row">
            <Input v-model="code" class="image-page-input" placeholder="输入恢复码" />
            <Button type="button" size="sm" variant="outline" :disabled="restoring" @click="restore()">
              在这台设备恢复
            </Button>
          </div>
          <div v-if="choice" class="image-page-choice">
            <p>这台设备上已有 {{ choice.currentAssets }} 张图片。</p>
            <div v-if="!switchWarningOpen" class="image-page-row">
              <Button type="button" size="sm" variant="outline" :disabled="restoring" @click="restore(`merge`, restoreChoice.targetCode)">
                合并到恢复的空间
              </Button>
              <Button type="button" size="sm" variant="outline" :disabled="restoring" @click="requestSwitch">
                只切换
              </Button>
            </div>
            <div v-else class="image-page-block">
              <p>当前空间还没有恢复码。切换后这台设备就找不回这 {{ choice.currentAssets }} 张图（已经插进文章的图不受影响）。先保存恢复码？</p>
              <div class="image-page-row">
                <Button type="button" size="sm" variant="outline" :disabled="restoring" @click="saveRecoveryCodeFirst">
                  先保存恢复码
                </Button>
                <Button type="button" size="sm" variant="outline" :disabled="restoring" @click="confirmSwitch">
                  仍然切换
                </Button>
              </div>
            </div>
          </div>
        </div>
        <div class="image-page-row">
          <Input v-model="confirmText" class="image-page-input" placeholder="输入删除" />
          <Button type="button" size="sm" variant="outline" class="text-mobi-danger" @click="removeAll">
            删除全部图片
          </Button>
        </div>
      </div>
    </details>
  </section>
</template>

<style scoped>
/* 页面变体：类名都带 image-page 前缀 */
.image-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.image-page-usage {
  display: flex;
  align-items: center;
  gap: 12px;
}

.image-page-usage__text {
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  font-variant-numeric: tabular-nums;
}

.image-page-usage__track {
  width: 160px;
  height: 6px;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-field);
  overflow: hidden;
}

.image-page-usage__fill {
  display: block;
  height: 100%;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-tint-peri-ink);
}

.image-page-usage__fill.is-warn {
  background: var(--mobi-danger);
}

.image-page-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 16px;
  text-align: center;
}

.my-images__art {
  margin-bottom: 8px;
}

.image-page-empty__title {
  margin: 0;
  color: var(--mobi-text);
  font-family: var(--mobi-font-title);
  font-size: var(--mobi-fs-xl);
  font-weight: 500;
}

.image-page-empty__desc {
  margin: 0;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
}

.image-page-empty__actions {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 8px;
}

.image-page-link {
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.image-page-link:hover {
  color: var(--mobi-text);
}

.image-page-manage {
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-surface-sunken);
}

.image-page-manage__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-radius: var(--mobi-radius-card);
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
  cursor: pointer;
  list-style: none;
}

.image-page-manage__head::-webkit-details-marker {
  display: none;
}

.image-page-manage__head:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.image-page-manage__chevron {
  color: var(--mobi-text-tertiary);
  transition: transform var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.image-page-manage[open] .image-page-manage__chevron {
  transform: rotate(180deg);
}

.image-page-manage__body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 4px 16px 16px;
  font-size: var(--mobi-fs-sm);
}

.image-page-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.image-page-block p,
.image-page-choice p {
  margin: 0;
}

.image-page-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.image-page-input {
  width: 260px;
  max-width: 100%;
}

.image-page-choice {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-surface);
}

@media (prefers-reduced-motion: reduce) {
  .image-page-manage__chevron {
    transition: none;
  }
}
</style>
