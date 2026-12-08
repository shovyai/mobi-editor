const TRANSFER_MARK_ATTR = `data-mobi-transfer`

/** 预览里的图片按转存状态打标；CSS 画角标。只服务编辑器，复制前会剥掉。 */
export function markPreviewImages(root: HTMLElement, statusOf: (url: string) => string | undefined) {
  root.querySelectorAll<HTMLImageElement>(`img`).forEach((img) => {
    const status = statusOf(img.getAttribute(`src`) ?? ``)
    if (status === `pending` || status === `running`)
      img.setAttribute(TRANSFER_MARK_ATTR, `pending`)
    else if (status === `failed`)
      img.setAttribute(TRANSFER_MARK_ATTR, `failed`)
    else
      img.removeAttribute(TRANSFER_MARK_ATTR)
  })
}

/** 把角标属性剥干净；任何会把预览 DOM 序列化出去的地方（剪贴板、推送）都要先过一遍 */
export function stripPreviewImageMarks(root: HTMLElement) {
  root.querySelectorAll(`[${TRANSFER_MARK_ATTR}]`).forEach(element => element.removeAttribute(TRANSFER_MARK_ATTR))
}

/**
 * 预览被整块还原成原始 HTML（复制 / 导出收尾）后，角标属性跟着没了，而渲染结果没变、不会触发重新渲染。
 * 收尾处发这个事件，编辑器收到后按当前转存状态重新打标。
 */
export const PREVIEW_RESTORED_EVENT = `mobi:preview-restored`

export function announcePreviewRestored() {
  window.dispatchEvent(new Event(PREVIEW_RESTORED_EVENT))
}
