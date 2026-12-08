import { isAssetLibraryEnabled } from '@/services/api/feature'
import { noteFirstPublish } from '@/services/api/image-space'
import { useAssetsStore } from '@/stores/assets'
import { useImageTransferStore } from '@/stores/imageTransfer'
import { useOwnerStore } from '@/stores/owner'

/**
 * 复制 / 推送 / 导出成功后调用：稿子里确实用了图片空间的图，才提示一次保存恢复码。
 * 提示只出现一次，由 noteFirstPublish 自己判断。
 */
export function noteFirstPublishWithSpaceImages() {
  if (!isAssetLibraryEnabled())
    return
  try {
    const hasSpaceImages = useImageTransferStore().summary.done > 0 || useAssetsStore().items.length > 0
    if (hasSpaceImages)
      noteFirstPublish(useOwnerStore().owner)
  }
  catch {
    // 只是一条提示，不能让它拖垮复制、推送或导出
  }
}
