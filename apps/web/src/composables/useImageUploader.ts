import { ref } from 'vue'
import { api } from '@/services/api/client'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { beginImageSpaceUpload, prepareImageSpace, unsupportedImageMessage, UploadSkipped } from '@/services/api/image-space'
import { NormalizeError, normalizeImageFile, normalizeKind } from '@/services/images/normalize'
import { useAssetsStore } from '@/stores/assets'
import { toBase64 } from '@/utils'
import { fileUpload } from '@/utils/file'
import { rememberRecentImages } from '@/utils/image-library'
import { isWebp, webpToJpeg } from '@/utils/webp-convert'

const STORAGE_KEY = `uploaded_image_map`

export class TransferError extends Error {
  constructor(message: string, readonly code: string) {
    super(message)
    this.name = `TransferError`
  }
}

export function useImageUploader() {
  const isUploading = ref(false)
  const error = ref<string | null>(null)

  // 获取本地缓存
  const getStorageMap = (): Record<string, string> => {
    try {
      const str = localStorage.getItem(STORAGE_KEY)
      return str ? JSON.parse(str) : {}
    }
    catch {
      return {}
    }
  }

  // 更新本地缓存
  const updateStorageMap = (hash: string, url: string) => {
    const map = getStorageMap()
    map[hash] = url
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  }

  // 计算 Blob/File 的 MD5
  const calculateHash = async (file: Blob): Promise<string> => {
    const { default: SparkMD5 } = await import(`spark-md5`)
    return new Promise((resolve, reject) => {
      const fileReader = new FileReader()
      const spark = new SparkMD5.ArrayBuffer()

      fileReader.onload = (e) => {
        if (e.target?.result) {
          spark.append(e.target.result as ArrayBuffer)
          resolve(spark.end())
        }
        else {
          reject(new Error(`文件读取失败`))
        }
      }
      fileReader.onerror = () => reject(new Error(`文件读取错误`))
      fileReader.readAsArrayBuffer(file)
    })
  }

  // URL 转 File (需注意 CORS)
  const urlToFile = async (url: string): Promise<File> => {
    // 提取文件名
    const getFilename = (u: string) => u.split(`/`).pop()?.split(`?`)[0] || `image-${Date.now()}.png`
    const filename = getFilename(url)

    // 内部函数：尝试获取 Blob
    const fetchBlob = async (targetUrl: string, options?: RequestInit) => {
      const res = await fetch(targetUrl, options)
      if (!res.ok)
        throw new Error(`Status: ${res.status}`)
      return await res.blob()
    }

    try {
      // 1. 尝试直接请求 (设置 no-referrer 以尝试绕过部分防盗链)
      const blob = await fetchBlob(url, { referrerPolicy: `no-referrer` })
      return new File([blob], filename, { type: blob.type })
    }
    catch (directErr) {
      console.warn(`Direct fetch failed for ${url}, trying proxy...`, directErr)

      // 2. 失败后尝试通过 wsrv.nl 代理请求
      try {
        const proxyUrl = `https://wsrv.nl/?url=${encodeURIComponent(url)}`
        const blob = await fetchBlob(proxyUrl)
        return new File([blob], filename, { type: blob.type })
      }
      catch (proxyErr: any) {
        // 3. 代理也失败，抛出异常
        console.error(`Proxy fetch failed for ${url}`, proxyErr)
        const isCors = proxyErr.message.includes(`Failed to fetch`) || proxyErr.name === `TypeError`
        const msg = isCors
          ? `跨域请求失败：目标图片禁止了跨域访问，且代理服务也无法获取。`
          : `图片下载失败: ${proxyErr.message}`
        throw new Error(msg)
      }
    }
  }

  // 核心上传方法
  const upload = async (resource: string | File): Promise<string> => {
    isUploading.value = true
    error.value = null

    try {
      let file: File
      let spacePrepared = false
      if (typeof resource === `string`) {
        // 图片空间模式下外链由 API 代取，浏览器不再直接去取
        if (isAssetLibraryEnabled() && /^https?:\/\//i.test(resource)) {
          // 代取接口要求已有图片空间，全新用户要在代取之前先建好
          if (!await prepareImageSpace())
            throw new UploadSkipped()
          spacePrepared = true
          file = await api.fetchRemote(resource)
        }
        else {
          file = await urlToFile(resource)
        }
      }
      else {
        file = resource
      }
      if (isAssetLibraryEnabled()) {
        file = await normalizeImageFile(file)
      }
      else if (typeof resource === `string`) {
        // 外链图常常是 WebP，公众号和图床都不收，先转成 JPEG
        if (isWebp(file))
          file = await webpToJpeg(file)
      }

      // 1. 计算 Hash
      const hash = await calculateHash(file)

      // 2. 检查缓存
      const cache = getStorageMap()
      if (cache[hash])
        return cache[hash]

      if (isAssetLibraryEnabled()) {
        const blocked = unsupportedImageMessage(file)
        if (blocked)
          throw new NormalizeError(blocked, normalizeKind(file) === `heic` ? `HEIC` : `UNSUPPORTED`)
        if (!spacePrepared && !await beginImageSpaceUpload())
          throw new UploadSkipped()
        const assets = useAssetsStore()
        const asset = await assets.upload(file)
        rememberRecentImages([{ url: asset.url, alt: file.name }])
        await assets.markUsed(asset.id).catch(() => undefined)
        if (asset.url)
          updateStorageMap(hash, asset.url)
        return asset.url
      }

      // 3. 准备上传：转换 Base64 (fileUpload 需要)
      const base64Content = await toBase64(file)

      // 4. 调用项目现有 API 上传
      const url = await fileUpload(base64Content, file)

      // 5. 写入缓存
      if (url) {
        updateStorageMap(hash, url)
      }

      return url
    }
    catch (err: any) {
      console.error(err)
      const msg = err.message || `上传失败`
      error.value = msg
      throw new TransferError(msg, err.code || (err instanceof UploadSkipped ? `SKIPPED` : `UPLOAD_FAILED`))
    }
    finally {
      isUploading.value = false
    }
  }

  return { upload, isUploading, error }
}
