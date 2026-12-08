import type { EditorView } from '@codemirror/view'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { beginImageSpaceUpload, unsupportedImageMessage, UploadSkipped } from '@/services/api/image-space'
import { checkImageForSpace } from '@/services/api/image-space-rules'
import { useAssetsStore } from '@/stores/assets'
import { checkImage, toBase64 } from '@/utils'
import { fileUpload } from '@/utils/file'
import { rememberRecentImages } from '@/utils/image-library'
import { store } from '@/utils/storage'

type UploadCallback = (url: string, data: string) => void

export function useImageUpload(options: {
  getView: () => EditorView | null
  closeUploadDialog: () => void
  setupHint: string
}) {
  const isImgLoading = ref(false)
  const assets = useAssetsStore()

  function uploaded(imageUrl: string) {
    if (!imageUrl) {
      toast.error(`上传图片未知异常`)
      return
    }
    setTimeout(() => {
      options.closeUploadDialog()
    }, 1000)
    const markdownImage = `![](${imageUrl})`
    const view = options.getView()
    if (view)
      view.dispatch(view.state.replaceSelection(`\n${markdownImage}\n`))
    toast.success(`图片上传成功`)
  }

  async function compressImage(file: File) {
    const { default: imageCompression } = await import(`browser-image-compression`)
    return imageCompression(file, {
      maxSizeMB: 1,
      maxWidthOrHeight: 1920,
      useWebWorker: true,
    })
  }

  async function beforeImageUpload(file: File) {
    const checkResult = isAssetLibraryEnabled() ? checkImageForSpace(file) : checkImage(file)
    if (!checkResult.ok) {
      toast.error(checkResult.msg)
      return false
    }
    if (isAssetLibraryEnabled())
      return true

    const imgHost = (await store.get(`imgHost`)) || `default`
    if (imgHost === `default`) {
      toast.error(options.setupHint)
      return false
    }
    const config = await store.get(`${imgHost}Config`)
    if (!config) {
      toast.error(`请先配置 ${imgHost} 图床参数`)
      return false
    }
    return true
  }

  async function uploadImage(
    file: File,
    cb?: UploadCallback,
    applyUrl?: boolean,
  ) {
    try {
      isImgLoading.value = true
      if (isAssetLibraryEnabled()) {
        const blocked = unsupportedImageMessage(file)
        if (blocked) {
          toast.error(blocked)
          return
        }
        if (!await beginImageSpaceUpload())
          return
        const asset = await assets.upload(file)
        rememberRecentImages([{ url: asset.url, alt: file.name }])
        await assets.markUsed(asset.id).catch(() => undefined)
        if (cb)
          cb(asset.url, ``)
        else
          uploaded(asset.url)
        if (applyUrl)
          return uploaded(asset.url)
        return
      }

      const useCompression = (await store.get(`useCompression`)) === `true`
      if (useCompression)
        file = await compressImage(file)
      const base64Content = await toBase64(file)
      const url = await fileUpload(base64Content, file)
      if (cb)
        cb(url, base64Content)
      else
        uploaded(url)
      if (applyUrl)
        return uploaded(url)
    }
    catch (err) {
      if (err instanceof UploadSkipped)
        return
      toast.error((err as Error).message)
    }
    finally {
      isImgLoading.value = false
    }
  }

  return { beforeImageUpload, uploadImage, isImgLoading }
}
