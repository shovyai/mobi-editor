import { stripPreviewImageMarks } from '@/services/images/preview-marks'

/** Measure the export independently of a hidden or collapsed preview panel. */
export function createCardImageSnapshot(source: HTMLElement, fallbackWidth: number) {
  const panel = source.closest<HTMLElement>(`.preview-panel`)
  const host = panel?.cloneNode(false) as HTMLElement | undefined ?? document.createElement(`div`)
  const width = source.getBoundingClientRect().width || Number.parseFloat(source.style.width) || fallbackWidth
  Object.assign(host.style, { position: `fixed`, left: `-10000px`, top: `0`, width: `${width}px`, pointerEvents: `none` })
  host.setAttribute(`aria-hidden`, `true`)
  const wrapper = source.parentElement?.cloneNode(false) as HTMLElement | undefined ?? document.createElement(`div`)
  const element = source.cloneNode(true) as HTMLElement
  element.style.width = `${width}px`
  element.style.maxWidth = `none`
  element.querySelectorAll(`.loading-mask, .floating-block-bar, .preview-block-remove`).forEach(node => node.remove())
  // 图片转存角标只服务编辑器：属性剥掉，对应的半透明 / 红框样式就不会画进导出的图
  stripPreviewImageMarks(element)
  wrapper.appendChild(element)
  host.appendChild(wrapper)
  document.body.appendChild(host)
  return { element, dispose: () => host.remove() }
}
