import { codePointLength, inspectDraftImages } from '@/services/wechat-draft/preflight'
import { formatPrivateClipboardImagesHint, isPrivateOrLoopbackOrigin } from '@/utils/clipboard-image-status'

export interface PublishCheck {
  id: string
  ok: boolean
  title: string
  detail: string
  /** 能直接动手修的项，右侧放按钮：回写稿页处理图片 / 改摘要 */
  action?: `fix-images` | `edit-digest`
  /** 封面行右侧的小图 */
  thumb?: string
}

const NUMBERS = [`零`, `一`, `两`, `三`, `四`, `五`, `六`, `七`, `八`, `九`, `十`]

/** 副标题里的数量：十以内用汉字，和画稿的「四项没问题，一项建议看一眼。」一致 */
export function publishSummary(okCount: number, problemCount: number) {
  const word = (count: number, zero = false) => (count <= 10 ? (count === 2 && !zero ? NUMBERS[2] : NUMBERS[count]) : String(count))
  const ok = `${word(okCount)}项没问题`
  return problemCount ? `${ok}，${word(problemCount)}项建议看一眼。` : `${ok}。`
}

/** 清单顶部的一排小条：一项一条，通过 ok、建议看一眼 warn */
export function checkDots(checks: readonly PublishCheck[]): Array<`ok` | `warn`> {
  return checks.map(item => (item.ok ? `ok` : `warn`))
}

export function firstImageSrc(html: string) {
  return /<img\s[^>]*src="([^"]+)"/i.exec(html)?.[1] ?? ``
}

/** 编辑区转存队列的汇总（见 stores/imageTransfer） */
export interface ImageTransferSummary {
  pending: number
  failed: number
  done: number
}

/**
 * 转存状态对应的检查行：有没存好的先处理，还在存的提示稍等，全部存好就不出现。
 * id 不能叫 images：清单里「图片都能贴过去」那一行已经是这个 id，v-for 的 key 会重复。
 */
export function imageCheck(summary: ImageTransferSummary): PublishCheck | null {
  if (summary.failed > 0) {
    return {
      id: `image-transfer`,
      ok: false,
      title: `${summary.failed} 张图没存好`,
      detail: `推送和复制时这些图可能显示不出来。回到写稿页可以重试、换一张或删除。`,
      action: `fix-images`,
    }
  }
  if (summary.pending > 0) {
    return {
      id: `image-transfer`,
      ok: false,
      title: `还有 ${summary.pending} 张图正在存`,
      detail: `存好之后再推送更稳，通常几秒钟。`,
    }
  }
  return null
}

export function maskAppid(appid: string) {
  const value = appid.trim()
  if (value.length <= 10)
    return value
  return `${value.slice(0, 6)}…${value.slice(-4)}`
}

/**
 * 剥掉 HTML 标签后，把残留的字符实体解码回原字符。
 * 代码块高亮产物（highlightAndFormatCode）会把空格变成 &nbsp;、引号转成 &quot;，
 * 剥标签只管标签本身，不解码实体的话这些实体会原样留在摘要里；而且实体比真实字符长，
 * 之后再按字数截断时还会把内容腰斩、甚至在截断处留下一个孤零零的 &。
 * &amp; 必须最后解码，否则会把其它实体先展开出来的 & 当成实体起点二次解码。
 */
function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, ` `)
    .replace(/&lt;/g, `<`)
    .replace(/&gt;/g, `>`)
    .replace(/&quot;/g, `"`)
    .replace(/&#39;/g, `'`)
    .replace(/&amp;/g, `&`)
}

function hasUnlistedExternalLinks(html: string) {
  const template = document.createElement(`template`)
  template.innerHTML = html
  const references = new Set(Array.from(template.content.querySelectorAll(`p.footnotes > i`), item => item.textContent?.trim()))

  return Array.from(template.content.querySelectorAll(`a[href]`)).some((link) => {
    const href = link.getAttribute(`href`)?.trim() ?? ``
    return /^(?:https?:)?\/\//i.test(href)
      && !/^(?:https?:)?\/\/mp\.weixin\.qq\.com\/s(?:[/?#]|$)/i.test(href)
      && link.textContent?.trim() !== href
      && !references.has(href)
  })
}

export function buildPublishChecks(input: { title: string, html: string, themeLabel: string, transferSummary?: ImageTransferSummary, canEditDigest?: boolean, selectedCover?: string }): PublishCheck[] {
  const images = inspectDraftImages(input.html)
  const fragment = document.createElement(`template`)
  fragment.innerHTML = input.html
  const privateImageCount = [...fragment.content.querySelectorAll(`img[src]`)]
    .filter(img => isPrivateOrLoopbackOrigin(img.getAttribute(`src`) ?? ``))
    .length
  const titleLength = codePointLength(input.title.trim())
  const plain = decodeHtmlEntities(input.html.replace(/<[^>]+>/g, ` `)).replace(/\s+/g, ` `).trim()
  // 预览最前面是稿名，摘要从正文起，别把标题再念一遍
  const heading = input.title.trim()
  const digest = heading && plain.startsWith(heading) ? plain.slice(heading.length).trim() : plain
  const checks: PublishCheck[] = [
    {
      id: `images`,
      ok: images.blockedCount === 0 && !images.svgWarning && privateImageCount === 0,
      title: images.blockedCount ? `${images.blockedCount} 张图还没上传` : images.svgWarning ? `有图表可能贴不进去` : privateImageCount ? `有内网图片` : `图片都能贴过去`,
      detail: [images.blockedMessage, images.svgWarning, formatPrivateClipboardImagesHint(privateImageCount)].filter(Boolean).join(`；`) || `没有发现还没上传的图`,
      action: images.blockedCount ? `fix-images` : undefined,
    },
    {
      id: `title`,
      ok: titleLength > 0 && titleLength <= 32,
      title: `标题`,
      detail: titleLength ? `${titleLength} 字，公众号草稿最多 32 字` : `还没有标题`,
    },
    {
      id: `cover`,
      ok: images.imageCount > 0 || Boolean(input.selectedCover),
      title: `封面`,
      detail: input.selectedCover
        ? `已选好封面，推送时按 2.35 : 1 和 1 : 1 裁剪`
        : images.imageCount ? `文中有 ${images.imageCount} 张图，推送时用第一张能用的图` : `还没有可以当封面的图`,
      thumb: input.selectedCover || (images.imageCount ? firstImageSrc(input.html) : undefined),
    },
    {
      id: `digest`,
      ok: digest.length > 0,
      title: `摘要`,
      detail: digest ? digest.slice(0, 42) : `还没有可以当摘要的正文`,
      action: input.canEditDigest ? `edit-digest` : undefined,
    },
    {
      id: `style`,
      ok: true,
      title: `样式能贴过去`,
      detail: input.themeLabel ? `「${input.themeLabel}」会跟着复制和推送走` : `当前主题会跟着复制和推送走`,
    },
  ]
  const image = input.transferSummary ? imageCheck(input.transferSummary) : null
  if (image)
    checks.splice(1, 0, image)
  if (hasUnlistedExternalLinks(input.html)) {
    checks.push({
      id: `external-links`,
      ok: false,
      title: `正文外链发布后可能无法点击`,
      detail: `可在「排版 → 样式 → 更多样式」开启「微信外链转底部引用」，或直接在正文写出网址。`,
    })
  }
  return checks
}
