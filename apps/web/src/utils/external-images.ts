import { replaceImageUrlInText } from '@/services/images/image-refs'

function decodeAmp(value: string) {
  return value.replace(/&amp;/g, `&`)
}

/** 渲染结果里所有 <img> 的地址（解掉 &amp;） */
export function collectImageSrcs(html: string) {
  return [...html.matchAll(/<img\s[^>]*src="([^"]*)"/gi)].map(match => decodeAmp(match[1] ?? ``))
}

/**
 * 哪些图值得一键转存到「我的图片」：
 * 外链图（不是公众号自己的图床，也不是已经在「我的图片」里的）和直接嵌在正文里的 data 图。
 */
export function listTransferableImages(srcs: readonly string[], mine: readonly string[]) {
  const strip = (url: string) => url.split(`?`)[0]
  const own = new Set(mine.map(strip))
  const result: string[] = []
  for (const src of srcs) {
    const wanted = /^data:image\/(?:png|jpe?g|gif);base64,/i.test(src)
      || (/^https?:\/\//i.test(src) && !/mmbiz\.qpic\.cn|mmbiz\.qlogo\.cn/i.test(src) && !own.has(strip(src)))
    if (wanted && !result.includes(src))
      result.push(src)
  }
  return result
}

/** 把正文里的旧地址换成新地址：只换图片语法里的，代码块和行内代码不动 */
export function replaceImageUrl(content: string, from: string, to: string) {
  if (!from || from === to)
    return content
  return replaceImageUrlInText(content, from, to)
}
