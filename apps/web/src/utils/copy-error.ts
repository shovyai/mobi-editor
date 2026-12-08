const GENERIC = `没复制成功，请再点一次复制。`
const HAS_HAN = /\p{Script=Han}/u

function readError(error: unknown) {
  if (error instanceof Error)
    return { name: error.name, message: error.message }
  return { name: ``, message: typeof error === `string` ? error : `` }
}

/**
 * 复制失败时给用户看的话。
 * 浏览器抛出来的是英文 DOMException，原样展示用户看不懂也无从下手：
 * 认得的给原因和下一步，应用自己抛的中文原因原样保留，认不出的给通用提示。
 * 原始报错另走反馈入口的预填文字，不丢排查线索。
 */
export function describeCopyError(error: unknown): string {
  const { name, message } = readError(error)
  const text = message.trim()

  if (text && HAS_HAN.test(text))
    return text

  if (name === `SecurityError` || /secure context/i.test(text))
    return `浏览器只允许 https 页面写剪贴板，请用 https 地址打开墨笔后再复制。`

  if (name === `NotAllowedError` || /permission|denied|not allowed|not focused|user activation/i.test(text))
    return `浏览器没有允许写入剪贴板。先点一下页面再复制一次；仍然不行，请在地址栏左侧的站点设置里允许「剪贴板」。`

  return GENERIC
}
