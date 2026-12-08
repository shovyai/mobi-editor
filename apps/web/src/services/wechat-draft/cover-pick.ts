import type { CoverSource } from '@/services/wechat-draft/cover'
import { getCurrentScope, onScopeDispose, ref } from 'vue'
import { compressCoverFile } from '@/services/wechat-draft/cover'
import { chooseDefaultCover } from '@/services/wechat-draft/preflight'

const READ_ERROR = `这张封面读不出来，请换 JPG 或 PNG`

export function useCoverPick(deps?: {
  resetInput?: () => void
  createObjectUrl?: (file: Blob) => string
  revokeObjectUrl?: (url: string) => void
  load?: (file: Blob) => Promise<CoverSource>
  encode?: (source: CanvasImageSource, width: number, height: number, quality: number) => Promise<Blob>
  maxBytes?: number
}) {
  const file = ref<File | null>(null)
  const previewUrl = ref(``)
  const src = ref(``)
  const error = ref(``)
  const upload = ref(``)
  let objectUrl = ``
  const createObjectUrl = deps?.createObjectUrl ?? ((blob: Blob) => URL.createObjectURL(blob))
  const revokeObjectUrl = deps?.revokeObjectUrl ?? ((url: string) => URL.revokeObjectURL(url))

  function release() {
    if (!objectUrl)
      return
    revokeObjectUrl(objectUrl)
    objectUrl = ``
    previewUrl.value = ``
  }

  async function pick(next: File) {
    release()
    error.value = ``
    try {
      upload.value = await compressCoverFile(next, {
        ...(deps?.load ? { load: deps.load } : {}),
        ...(deps?.encode ? { encode: deps.encode } : {}),
        ...(deps?.maxBytes == null ? {} : { maxBytes: deps.maxBytes }),
      })
      file.value = next
      src.value = ``
      objectUrl = createObjectUrl(next)
      previewUrl.value = objectUrl
    }
    catch {
      file.value = null
      upload.value = ``
      release()
      error.value = READ_ERROR
    }
  }

  function chooseSrc(next: string) {
    file.value = null
    upload.value = ``
    error.value = ``
    release()
    src.value = next
    deps?.resetInput?.()
  }

  function reopen(choices: Array<{ src: string, kind: string, unavailable?: boolean }>) {
    if (file.value)
      return
    src.value = chooseDefaultCover(choices)
  }

  if (getCurrentScope())
    onScopeDispose(release)

  return { file, previewUrl, src, error, upload, pick, chooseSrc, reopen }
}
