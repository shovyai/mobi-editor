<script setup lang="ts">
import type { CoverCrops, CoverRatioId, CropRect } from '@/utils/cover-crop'
import { Loader2 } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { useEditorCopyActions } from '@/composables/useEditorCopyActions'
import { useWechatDraftPush } from '@/composables/useWechatDraftPush'
import { getImageOrigin } from '@/config/runtime-config'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { beginImageSpaceUpload, unsupportedImageMessage, UploadSkipped } from '@/services/api/image-space'
import { accountCaption } from '@/services/wechat-draft/accounts'
import { checkAccount } from '@/services/wechat-draft/api'
import { useCoverPick } from '@/services/wechat-draft/cover-pick'
import { createSubmitGate, formatDraftClientError, shouldKeepDraftJob, userActionMessage, visibleErrorText } from '@/services/wechat-draft/guard'
import { openDraftAccountSettings, pushCheckNotice, pushFailurePanel } from '@/services/wechat-draft/ip'
import { canStartPush, chooseDefaultCover, codePointLength, coverCandidates, coverEmptyState, imageRemovalSnapshot, listDraftImages, nextCoverAfterFailure, noteBodyPreviewFailure, readPreviewHtml, reconcileCoverSrc, removableImageCount, rowsBlockMessage, validateDraftFields } from '@/services/wechat-draft/preflight'
import {
  CONSENT_TEXT,
  SUCCESS_TEXT,
} from '@/services/wechat-draft/visibility'
import { useAssetsStore } from '@/stores/assets'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { useRenderStore } from '@/stores/render'
import { useWechatDraftStore } from '@/stores/wechatDraft'
import { COVER_RATIOS, coverCropPayload, cropFrameStyle, initialCrop } from '@/utils/cover-crop'
import CoverCropDialog from './CoverCropDialog.vue'
import PushProgress from './PushProgress.vue'

const open = defineModel<boolean>(`open`, { default: false })
const store = useWechatDraftStore()
const postStore = usePostStore()
const editorStore = useEditorStore()
const renderStore = useRenderStore()
const { push, resume, retry, skip, cancel } = useWechatDraftPush()
const { copyToWeChat } = useEditorCopyActions()

const title = ref(``)
const author = ref(``)
const digest = ref(``)
const consent = ref(false)
const needOpenComment = ref(false)
const onlyFansCanComment = ref(false)
const coverInput = ref<HTMLInputElement | null>(null)
const {
  file: coverFile,
  src: coverSrc,
  previewUrl: coverPreviewUrl,
  error: coverReadError,
  upload: coverUpload,
  pick: pickCover,
  chooseSrc: chooseCoverSrc,
  reopen: reopenCover,
} = useCoverPick({
  resetInput() {
    if (coverInput.value)
      coverInput.value.value = ``
  },
})
const coverChoices = ref<Array<{ src: string, kind: string, label: string, note: string, unavailable?: boolean }>>([])
const imageRows = ref<Array<{ src: string, kind: string, label: string, note: string, unavailable?: boolean }>>([])
const formError = ref(``)
const formNotice = ref(``)
const coverNotice = ref(``)
// 本地上传的封面先存到图片空间，再按地址推送：服务端读原图（最大 10MB），不用把图塞进请求里压到 1.5MB
const uploadedCovers = ref<Array<{ src: string, name: string }>>([])

// 封面裁切：和公众号后台一样有 2.35:1 和 1:1 两种；没动过就让公众号按默认居中裁
const coverCrops = ref<CoverCrops>({})
const cropOpen = ref(false)
const coverNatural = ref<{ width: number, height: number } | null>(null)
const coverImageSrc = computed(() => (coverFile.value ? coverPreviewUrl.value : coverSrc.value))

watch(coverImageSrc, (src) => {
  store.coverUrl = src
  coverCrops.value = {}
  coverNatural.value = null
  if (!src)
    return
  const image = new Image()
  image.referrerPolicy = `no-referrer`
  image.onload = () => {
    if (src === coverImageSrc.value)
      coverNatural.value = { width: image.naturalWidth, height: image.naturalHeight }
  }
  image.src = src
}, { immediate: true })

function previewRect(id: CoverRatioId): CropRect | null {
  const size = coverNatural.value
  if (!size)
    return null
  return coverCrops.value[id] ?? initialCrop(size.width, size.height, COVER_RATIOS[id].ratio)
}

const previewFrames = computed(() => (Object.keys(COVER_RATIOS) as CoverRatioId[]).map((id) => {
  const rect = previewRect(id)
  return { id, label: COVER_RATIOS[id].label, hint: COVER_RATIOS[id].hint, style: rect ? cropFrameStyle(rect) : null }
}))
const repushArmed = ref(false)
const askSecret = ref(false)
const oneTimeSecret = ref(``)
const attentionEl = ref<HTMLElement | null>(null)
const imageListEl = ref<HTMLElement | null>(null)
const earlyBlockMessage = computed(() => rowsBlockMessage(imageRows.value))
const removableCount = computed(() => removableImageCount(imageRows.value))
const showCoverEmpty = computed(() => coverEmptyState(coverChoices.value, coverFile.value))
const accountLabel = computed(() => store.pushAccount ? accountCaption(store.pushAccount) : ``)
const submitGate = createSubmitGate()
const busy = computed(() => store.phase === `running`)
const whitelistCheck = ref(false)
const failurePanel = computed(() => pushFailurePanel({
  code: store.errorCode,
  message: store.errorMessage,
  action: store.errorAction,
}))

watch(open, async (value) => {
  if (!value)
    return
  store.reloadDevice()
  if (!shouldKeepDraftJob(store.phase)) {
    store.resetResult()
    repushArmed.value = false
  }
  formError.value = ``
  formNotice.value = ``
  coverNotice.value = ``
  whitelistCheck.value = false
  if (!title.value)
    title.value = postStore.currentPost?.title ?? ``
  const html = readPreviewHtml(renderStore.output)
  const origin = getImageOrigin()
  imageRows.value = listDraftImages(html, origin)
  coverChoices.value = coverCandidates(imageRows.value)
  if (coverFile.value) {
    reopenCover(coverChoices.value)
  }
  else {
    const kept = reconcileCoverSrc(coverSrc.value, [...coverChoices.value, ...uploadedCovers.value.map(item => ({ src: item.src, kind: `space`, label: item.name, note: `` }))])
    coverSrc.value = kept || chooseDefaultCover(coverChoices.value)
  }
})

watch(() => store.phase, async (phase) => {
  if (phase !== `needs_attention` && phase !== `failed`)
    return
  await nextTick()
  attentionEl.value?.focus()
})

function kindLabel(kind: string) {
  if (kind === `space`)
    return `图片空间`
  if (kind === `mmbiz`)
    return `公众号`
  if (kind === `external`)
    return `外部`
  return `未上传`
}

function sizeText(image: { sizeIn?: number, sizeOut?: number }) {
  if (image.sizeIn == null)
    return ``
  const format = (value: number) => `${(value / (1024 * 1024)).toFixed(1)} MB`
  if (image.sizeOut == null)
    return format(image.sizeIn)
  return `${format(image.sizeIn)} → ${format(image.sizeOut)}`
}

function actionSecret() {
  const saved = store.pushAccount?.secret ?? ``
  if (saved.length >= 16)
    return saved
  return oneTimeSecret.value
}

const coverBusy = ref(false)
const assets = useAssetsStore()
const MAX_COVER_BYTES = 10 * 1024 * 1024

async function uploadCoverToSpace(file: File) {
  const blocked = unsupportedImageMessage(file)
  if (blocked) {
    coverNotice.value = blocked
    return true
  }
  if (file.size > MAX_COVER_BYTES) {
    coverNotice.value = `封面不能超过 10MB`
    return true
  }
  try {
    if (!await beginImageSpaceUpload())
      return false
    const asset = await assets.upload(file)
    uploadedCovers.value = [{ src: asset.url, name: file.name }, ...uploadedCovers.value.filter(item => item.src !== asset.url)]
    selectCover(asset.url)
    return true
  }
  catch (error) {
    if (error instanceof UploadSkipped)
      return false
    coverNotice.value = (error as Error).message || `封面上传失败`
    return true
  }
}

async function onCoverFile(event: Event) {
  const input = event.target as HTMLInputElement
  const next = input.files?.[0]
  if (!next)
    return
  coverNotice.value = ``
  coverBusy.value = true
  try {
    // 图片空间开着就走图片空间（支持到 10MB、最长边 2560）；没开或没同意才退回压缩后直接带上
    if (!(isAssetLibraryEnabled() && await uploadCoverToSpace(next)))
      await pickCover(next)
  }
  finally {
    coverBusy.value = false
    input.value = ``
  }
}

function selectCover(src: string) {
  coverNotice.value = ``
  chooseCoverSrc(src)
}

function previewFailedSrcs() {
  return imageRows.value.filter(row => row.unavailable && row.kind !== `blocked`).map(row => row.src)
}

function failImage(src: string) {
  const cover = { src: coverSrc.value, notice: coverNotice.value }
  const next = noteBodyPreviewFailure(imageRows.value, cover, src)
  imageRows.value = next.rows
  coverChoices.value = coverCandidates(imageRows.value, previewFailedSrcs())
}

function failCover(src: string) {
  const selected = coverSrc.value === src
  failImage(src)
  if (!selected)
    return
  const next = nextCoverAfterFailure(coverChoices.value, src, coverSrc.value)
  coverSrc.value = next.src
  if (next.message)
    coverNotice.value = next.message
}

function deleteArticleImage(src: string) {
  const change = imageRemovalSnapshot(editorStore.getContent(), src)
  editorStore.importContent(change.after)
  imageRows.value = imageRows.value.filter(row => row.src !== src)
  coverChoices.value = coverCandidates(imageRows.value, previewFailedSrcs())
  if (!coverFile.value && coverSrc.value === src)
    coverSrc.value = chooseDefaultCover(coverChoices.value)
}

function missingSrcs() {
  return imageRows.value.filter(row => row.unavailable && row.kind === `space`).map(row => row.src)
}

async function submit(options?: { dropBlocked?: boolean }) {
  formError.value = ``
  formNotice.value = ``
  const account = store.pushAccount
  if (!account) {
    formError.value = `先在设置里填公众号 AppID / AppSecret`
    return
  }
  const dropSrcs = missingSrcs()
  if (options?.dropBlocked && dropSrcs.includes(coverSrc.value))
    coverSrc.value = ``
  const message = validateDraftFields({
    title: title.value,
    author: author.value,
    digest: digest.value,
    appid: account.appid,
    secret: account.secret,
    consent: consent.value,
    hasCover: !!coverFile.value || !!coverSrc.value,
  })
  if (message) {
    formError.value = message
    return
  }
  if (!options?.dropBlocked && !canStartPush(imageRows.value, previewFailedSrcs())) {
    await nextTick()
    imageListEl.value?.scrollIntoView({ block: `nearest` })
    imageListEl.value?.focus()
    return
  }
  try {
    const cover = coverFile.value && coverUpload.value
      ? { upload: coverUpload.value }
      : { src: coverSrc.value }
    await push({
      appid: account.appid,
      secret: account.secret,
      title: title.value.trim(),
      author: author.value,
      digest: digest.value,
      cover,
      ...(coverCropPayload(coverCrops.value) ? { coverCrop: coverCropPayload(coverCrops.value) } : {}),
      needOpenComment: needOpenComment.value ? 1 : 0,
      onlyFansCanComment: onlyFansCanComment.value ? 1 : 0,
    }, options?.dropBlocked ? { dropBlocked: true, dropSrcs } : undefined)
  }
  catch (error) {
    if (store.phase !== `failed`)
      formError.value = formatDraftClientError(error) || `推送失败`
  }
}

async function resumeFailed() {
  const secret = actionSecret()
  if (secret.length < 16) {
    askSecret.value = true
    return
  }
  const message = await userActionMessage(() => resume(secret))
  if (message)
    formError.value = message
}

async function runErrorAction() {
  if (failurePanel.value.openSettings) {
    openAccountSettings()
    return
  }
  if (store.errorAction === `open-help`) {
    store.accountHelpOpen = true
    store.accountOpen = true
    return
  }
  if (store.errorAction === `copy-wechat`) {
    open.value = false
    await copyToWeChat()
    return
  }
  if (store.errorAction === `retry`)
    await resumeFailed()
}

async function onSubmit(options?: { dropBlocked?: boolean }) {
  if (store.phase === `done` && !repushArmed.value) {
    repushArmed.value = true
    return
  }
  if (!submitGate.enter())
    return
  repushArmed.value = false
  try {
    await submit(options?.dropBlocked ? { dropBlocked: true } : undefined)
  }
  finally {
    submitGate.leave()
  }
}

async function checkPush() {
  const account = store.pushAccount
  if (!account)
    return
  formError.value = ``
  formNotice.value = ``
  whitelistCheck.value = false
  const message = await userActionMessage(async () => {
    const result = await checkAccount({ appid: account.appid, secret: account.secret })
    const notice = pushCheckNotice(result)
    if (notice.openSettings) {
      whitelistCheck.value = true
      return
    }
    const text = visibleErrorText(notice.message) || (result.ok ? `这个公众号可以推送` : `检查失败`)
    if (result.ok)
      formNotice.value = text
    else
      formError.value = text
  })
  if (message)
    formError.value = message
}

async function retryFailed() {
  const secret = actionSecret()
  if (secret.length < 16) {
    askSecret.value = true
    return
  }
  const message = await userActionMessage(() => retry(secret))
  if (message)
    formError.value = message
}

async function skipFailed() {
  const secret = actionSecret()
  if (secret.length < 16) {
    askSecret.value = true
    return
  }
  const message = await userActionMessage(() => skip(secret))
  if (message)
    formError.value = message
}

async function cancelPush() {
  const message = await userActionMessage(() => cancel())
  if (message)
    formError.value = message
}

function openAccountSettings() {
  openDraftAccountSettings(store)
}
</script>

<template>
  <!-- 发布页推送卡片里的内联表单；不再是弹窗 -->
  <section v-if="open" class="push-form mt-5 border-t border-mobi-line pt-5" aria-label="推送设置">
    <div class="space-y-5 text-sm">
      <p v-if="store.pushAccount" class="flex flex-wrap items-center gap-3 text-sm text-mobi-t2">
        <span>推送到：{{ accountLabel }}</span>
        <button type="button" class="underline underline-offset-4" @click="openAccountSettings">
          更换
        </button>
        <button type="button" class="underline underline-offset-4" :disabled="busy" @click="checkPush">
          检查
        </button>
      </p>
      <div v-else class="space-y-2">
        <p>先在设置里填公众号 AppID / AppSecret</p>
        <Button type="button" variant="outline" size="sm" @click="openAccountSettings">
          打开设置
        </Button>
      </div>
      <div v-if="whitelistCheck" class="space-y-1">
        <p>这个公众号的 IP 白名单没配好</p>
        <Button type="button" variant="outline" size="sm" @click="openAccountSettings">
          打开公众号推送账号设置
        </Button>
      </div>

      <div class="space-y-2">
        <Label for="wx-draft-title">标题</Label>
        <Input id="wx-draft-title" v-model="title" class="border-mobi-line-strong bg-mobi-surface-raised" :disabled="busy" />
        <p class="text-sm text-mobi-t2">
          {{ codePointLength(title.trim()) }}/32
        </p>
        <Label for="wx-draft-author">作者</Label>
        <Input id="wx-draft-author" v-model="author" class="border-mobi-line-strong bg-mobi-surface-raised" :disabled="busy" />
        <p class="text-sm text-mobi-t2">
          {{ codePointLength(author) }}/16
        </p>
        <Label for="wx-draft-digest">摘要</Label>
        <Input id="wx-draft-digest" v-model="digest" class="border-mobi-line-strong bg-mobi-surface-raised" :disabled="busy" />
        <p class="text-sm text-mobi-t2">
          {{ codePointLength(digest) }}/120
        </p>
      </div>

      <div class="space-y-2">
        <p class="text-sm text-mobi-t2">
          正文图片
        </p>
        <ul ref="imageListEl" tabindex="-1" class="space-y-1 text-sm">
          <li v-for="row in imageRows" :key="row.src" class="flex items-center gap-2">
            <img
              v-if="!row.unavailable"
              :src="row.src"
              alt=""
              class="h-10 w-10 rounded object-cover"
              referrerpolicy="no-referrer"
              loading="lazy"
              @error="failImage(row.src)"
            >
            <span>{{ kindLabel(row.kind) }} · {{ row.label }}</span>
            <span v-if="row.unavailable" class="text-mobi-t2">预览打不开，服务器会再试；失败可跳过</span>
            <span v-else-if="row.note" class="text-mobi-t2">{{ row.note }}</span>
            <button type="button" class="underline" :disabled="busy" @click="deleteArticleImage(row.src)">
              从正文删掉这张图
            </button>
          </li>
        </ul>
      </div>

      <div class="space-y-2">
        <p class="text-sm text-mobi-t2">
          封面
        </p>
        <div v-if="coverImageSrc" class="cover-preview">
          <figure v-for="frame in previewFrames" :key="frame.id" class="cover-preview__item" :class="`cover-preview__item--${frame.id}`">
            <div class="cover-preview__frame" :class="`cover-preview__frame--${frame.id}`">
              <img v-if="frame.style" :src="coverImageSrc" alt="" referrerpolicy="no-referrer" :style="frame.style">
            </div>
            <figcaption>{{ frame.label }} · {{ frame.hint }}</figcaption>
          </figure>
        </div>
        <Button v-if="coverImageSrc" type="button" variant="outline" size="sm" :disabled="busy || !coverNatural" @click="cropOpen = true">
          裁切封面
        </Button>
        <CoverCropDialog v-model:open="cropOpen" :src="coverImageSrc" :crops="coverCrops" @apply="coverCrops = $event" />
        <div class="flex flex-wrap items-center gap-2">
          <div v-if="coverFile && coverPreviewUrl" class="flex items-center gap-2">
            <div class="h-14 w-14 overflow-hidden rounded border border-mobi-text">
              <img :src="coverPreviewUrl" alt="" class="h-full w-full object-cover" referrerpolicy="no-referrer">
            </div>
            <span class="text-sm">{{ coverFile.name }}</span>
            <Button type="button" variant="ghost" size="sm" :disabled="busy" @click="chooseCoverSrc('')">
              移除
            </Button>
          </div>
          <button
            v-for="item in uploadedCovers"
            :key="item.src"
            type="button"
            class="h-14 w-14 overflow-hidden rounded border"
            :class="coverSrc === item.src && !coverFile ? 'border-mobi-text' : 'border-mobi-line'"
            :aria-label="`上传的封面 ${item.name}`"
            :disabled="busy"
            @click="selectCover(item.src)"
          >
            <img :src="item.src" alt="" class="h-full w-full object-cover" referrerpolicy="no-referrer">
          </button>
          <button
            v-for="row in coverChoices"
            :key="row.src"
            type="button"
            class="h-14 w-14 overflow-hidden rounded border"
            :class="coverSrc === row.src && !coverFile ? 'border-mobi-text' : 'border-mobi-line'"
            :aria-label="`${kindLabel(row.kind)} ${row.label}`"
            :disabled="busy"
            @click="selectCover(row.src)"
          >
            <img
              :src="row.src"
              alt=""
              class="h-full w-full object-cover"
              referrerpolicy="no-referrer"
              loading="lazy"
              @error="failCover(row.src)"
            >
          </button>
        </div>
        <p v-if="showCoverEmpty && !coverSrc" class="text-sm text-mobi-t2">
          正文里没有能用的封面图，请上传一张本地图片（JPG/PNG）
        </p>
        <Button type="button" variant="outline" size="sm" :disabled="busy || coverBusy" @click="coverInput?.click()">
          <MobiIcon v-if="coverBusy" :icon="Loader2" class="mr-1.5 animate-spin" />
          {{ coverBusy ? '正在处理封面…' : '上传本地封面' }}
        </Button>
        <p class="text-sm text-mobi-t2">
          JPG / PNG，最大 10MB。会先存到「我的图片」，推送时用原图，再按上面的 2.35:1 和 1:1 裁剪。
        </p>
        <input
          ref="coverInput"
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          class="sr-only"
          :disabled="busy"
          @change="onCoverFile"
        >
        <p v-if="coverReadError" class="text-sm text-mobi-danger">
          {{ coverReadError }}
        </p>
        <p v-if="coverNotice" class="text-sm text-mobi-danger">
          {{ coverNotice }}
        </p>
        <label class="flex items-center gap-2">
          <input v-model="needOpenComment" type="checkbox" :disabled="busy">
          打开评论
        </label>
        <label class="flex items-center gap-2">
          <input v-model="onlyFansCanComment" type="checkbox" :disabled="busy">
          仅粉丝可评论
        </label>
      </div>

      <label class="flex items-start gap-2 text-sm leading-5">
        <input v-model="consent" type="checkbox" class="mt-1" :disabled="busy">
        <span>{{ CONSENT_TEXT }}</span>
      </label>

      <div aria-live="polite" class="space-y-2">
        <PushProgress v-if="store.phase !== 'form' && (store.phase !== 'failed' || store.images.length)" :kind-label="kindLabel" :size-text="sizeText" />
        <div v-if="store.phase === 'needs_attention'" ref="attentionEl" tabindex="-1" class="space-y-2">
          <p>有图片没有传完</p>
          <div v-if="askSecret" class="space-y-1">
            <Label for="wx-draft-once-secret">这次操作需要 AppSecret</Label>
            <Input id="wx-draft-once-secret" v-model="oneTimeSecret" type="password" autocomplete="off" />
          </div>
          <Button type="button" size="sm" @click="retryFailed">
            重试失败的图片
          </Button>
          <Button type="button" variant="outline" size="sm" @click="skipFailed">
            跳过这些图继续
          </Button>
          <Button type="button" variant="outline" size="sm" @click="cancelPush">
            取消
          </Button>
        </div>
        <div v-else-if="store.phase === 'done'" class="space-y-1">
          <p>{{ SUCCESS_TEXT }}</p>
          <p v-for="warning in store.warnings" :key="warning" class="text-sm text-mobi-t2">
            {{ warning }}
          </p>
        </div>
        <div v-else-if="store.phase === 'failed'" ref="attentionEl" tabindex="-1" class="space-y-2">
          <p>{{ failurePanel.message }}</p>
          <p v-if="failurePanel.code" class="text-sm text-mobi-t2">
            {{ failurePanel.code }}
          </p>
          <div v-if="askSecret" class="space-y-1">
            <Label for="wx-draft-once-secret-retry">这次操作需要 AppSecret</Label>
            <Input id="wx-draft-once-secret-retry" v-model="oneTimeSecret" type="password" autocomplete="off" />
          </div>
          <Button v-if="failurePanel.actionLabel" type="button" variant="outline" size="sm" @click="failurePanel.openSettings ? openAccountSettings() : runErrorAction()">
            {{ failurePanel.actionLabel }}
          </Button>
        </div>
        <Button v-if="store.phase === 'running'" type="button" variant="outline" size="sm" @click="cancelPush">
          取消
        </Button>
      </div>
      <p v-if="formNotice" class="text-sm text-mobi-t2">
        {{ formNotice }}
      </p>
      <div v-if="formError || earlyBlockMessage || removableCount" class="flex flex-wrap items-center gap-2">
        <p v-if="earlyBlockMessage" class="text-sm text-mobi-danger">
          {{ earlyBlockMessage }}
        </p>
        <p v-if="formError" class="text-sm text-mobi-danger">
          {{ formError }}
        </p>
        <Button v-if="removableCount" type="button" variant="outline" size="sm" :disabled="busy" @click="onSubmit({ dropBlocked: true })">
          这次推送先不带这 {{ removableCount }} 张图（文章不改）
        </Button>
      </div>
      <Button type="button" size="lg" class="w-full" :disabled="busy || !store.pushAccount" @click="onSubmit">
        <MobiIcon v-if="busy" :icon="Loader2" :size="20" class="mr-2 animate-spin" />
        {{ busy ? '正在推送…' : store.phase === 'done' ? (repushArmed ? '确认再推一份' : '再推一份') : '推送到草稿箱' }}
      </Button>
    </div>
  </section>
</template>

<style scoped>
.cover-preview {
  display: flex;
  align-items: flex-end;
  gap: 16px;
}

.cover-preview__item {
  margin: 0;
}

.cover-preview__item figcaption {
  margin-top: 4px;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
}

.cover-preview__frame {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--mobi-line);
  border-radius: 6px;
  background: var(--mobi-desk);
}

.cover-preview__frame--c235 {
  width: 235px;
  height: 100px;
}

.cover-preview__frame--c11 {
  width: 100px;
  height: 100px;
}

.cover-preview__frame img {
  position: absolute;
  max-width: none;
}
</style>
