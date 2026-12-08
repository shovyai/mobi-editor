export const FIELD_ORDER = [
  `key`,
  `policy`,
  `x-oss-signature-version`,
  `x-oss-credential`,
  `x-oss-date`,
  `x-oss-signature`,
  `Content-Type`,
  `Cache-Control`,
  `Content-Disposition`,
  `success_action_status`,
]

export function postObject(url: string, fields: Record<string, string>, file: File, onProgress?: (ratio: number) => void, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const body = new FormData()
    for (const name of FIELD_ORDER) {
      if (fields[name] != null)
        body.append(name, fields[name])
    }
    for (const [name, value] of Object.entries(fields)) {
      if (!FIELD_ORDER.includes(name))
        body.append(name, value)
    }
    body.append(`file`, file)
    xhr.open(`POST`, url)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable)
        onProgress?.(event.loaded / event.total)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300)
        resolve()
      else if (xhr.status === 0)
        reject(new Error(`图片直传失败，请检查存储的跨域设置`))
      else
        reject(new Error(`图片直传失败（${xhr.status}）`))
    }
    xhr.onerror = () => reject(new Error(`图片直传失败，请检查存储的跨域设置`))
    xhr.onabort = () => reject(new Error(`已取消上传`))
    signal?.addEventListener(`abort`, () => xhr.abort())
    xhr.send(body)
  })
}
