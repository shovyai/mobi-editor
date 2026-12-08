/**
 * 在用户点击的那一刻先占住剪贴板，内容整理好再填进去。
 *
 * Safari、Firefox 只允许在用户手势里写剪贴板；复制要先整理样式、按需加载 juice、上传图片，
 * 整理完再写就已经不在手势里了，写入被拒，用户看到「复制失败」。ClipboardItem 的值可以是 Promise：
 * 点击时同步调用 clipboard.write（手势有效），内容等整理好再 resolve，浏览器等到那时才真正写入。
 */

export interface ClipboardReservation {
  /** 整理好了：把两种格式的内容交给浏览器写入 */
  fulfill: (blobs: Record<`text/html` | `text/plain`, Blob>) => void
  /** 整理中途出错：放弃这次写入，剪贴板原有内容不动 */
  cancel: (reason: unknown) => void
  /** 浏览器真正写完时结束；被浏览器拒绝（包括内容整理好之前就拒绝）时以拒绝原因结束 */
  done: Promise<void>
}

/** 不支持就返回 null，调用方走原来「整理完再写」的流程 */
export function reserveClipboardWrite(): ClipboardReservation | null {
  if (typeof ClipboardItem === `undefined` || typeof navigator === `undefined` || !navigator.clipboard?.write)
    return null

  let resolveHtml!: (blob: Blob) => void
  let resolveText!: (blob: Blob) => void
  let rejectAll!: (reason: unknown) => void
  const html = new Promise<Blob>((resolve, reject) => {
    resolveHtml = resolve
    rejectAll = reject
  })
  const text = new Promise<Blob>((resolve, reject) => {
    resolveText = resolve
    const rejectHtml = rejectAll
    rejectAll = (reason) => {
      rejectHtml(reason)
      reject(reason)
    }
  })
  // 放弃时两个 Promise 都会被拒绝；真正的错误由 done 交给调用方，这里不让它变成未处理的拒绝
  html.catch(() => {})
  text.catch(() => {})

  let done: Promise<void>
  try {
    done = navigator.clipboard.write([new ClipboardItem({ 'text/html': html, 'text/plain': text })])
  }
  catch {
    return null
  }
  // 调用方可能很久之后才 await done；这期间被拒绝不算未处理的拒绝
  done.catch(() => {})

  return {
    fulfill(blobs) {
      resolveHtml(blobs[`text/html`])
      resolveText(blobs[`text/plain`])
    },
    cancel(reason) {
      rejectAll(reason)
    },
    done,
  }
}
