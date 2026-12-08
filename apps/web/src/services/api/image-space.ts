import { api } from '@/services/api/client'
import { readImageSpaceConsent, writeImageSpaceConsent } from '@/services/api/image-space-rules'
import { useOwnerStore } from '@/stores/owner'

export { unsupportedImageMessage } from '@/services/api/image-space-rules'

export const recoveryHintVisible = ref(false)
export const recoveryDialogOpen = ref(false)
export const recoveryCodeSavedVersion = ref(0)

export function confirmRecoveryCodeSaved() {
  recoveryCodeSavedVersion.value += 1
}

/** 还没点过「知道了」的用户，每次用到图片空间都显示说明条；它不阻塞上传 */
export const spaceNoticeVisible = ref(false)

function noteSpaceUse() {
  if (readImageSpaceConsent())
    return
  spaceNoticeVisible.value = true
}

/** 点「知道了」才记为同意（沿用 mobi_image_space_consent_v1），之后不再显示 */
export function dismissSpaceNotice() {
  writeImageSpaceConsent()
  spaceNoticeVisible.value = false
}

const RECOVERY_AFTER_PUBLISH_KEY = `mobi_recovery_hint_after_publish_v1`

/** 第一次复制 / 推送 / 导出成功后，提示一次保存恢复码 */
export function noteFirstPublish(owner: { hasRecoveryCode: boolean } | null | undefined) {
  if (!owner || owner.hasRecoveryCode)
    return
  try {
    if (localStorage.getItem(RECOVERY_AFTER_PUBLISH_KEY) === `1`)
      return
    localStorage.setItem(RECOVERY_AFTER_PUBLISH_KEY, `1`)
  }
  catch {
    // 隐私模式写不进去时，这次仍然提示
  }
  recoveryHintVisible.value = true
}

export function dismissRecoveryHint() {
  recoveryHintVisible.value = false
}

export class UploadSkipped extends Error {
  constructor() {
    super(`已取消上传`)
    this.name = `UploadSkipped`
  }
}

/**
 * 用到图片空间之前的准备：检查上传是否暂停、显示说明条、确保空间已创建。
 * 幂等（空间已存在时不会重复创建）。代取外链图的接口要求已有空间，所以要在代取之前先调它。
 * 上传暂停时提示并返回 false。
 */
export async function prepareImageSpace() {
  const status = await api.status()
  if (!status.uploadsOpen) {
    toast.warning(status.reason || `上传已暂停，可以先用链接插入`)
    return false
  }
  noteSpaceUse()
  await useOwnerStore().ensure()
  return true
}

export async function beginImageSpaceUpload() {
  return prepareImageSpace()
}
