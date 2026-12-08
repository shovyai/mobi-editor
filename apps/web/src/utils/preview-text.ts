import { WECHAT_EDITOR_ONLY_ATTR } from './image-layouts'

export const PREVIEW_BLOCK_PICK_HINT = `点这里换样子，◀ ▶ 连着试`

const PREVIEW_BLOCK_SELECTOR = `section.md-block, [data-src-kind][data-src-ordinal], section.md-media-block`

export function isBuiltInPreviewExample(content: string | undefined, example: string) {
  return content === example
}

export function applyPreviewBlockPickHint(outputElement: HTMLElement, show: boolean) {
  outputElement.querySelectorAll(`.preview-block-pick-hint`).forEach(element => element.classList.remove(`preview-block-pick-hint`))
  outputElement.querySelectorAll(`.preview-block-pick-target`).forEach(element => element.classList.remove(`preview-block-pick-target`))
  outputElement.querySelectorAll(`[${WECHAT_EDITOR_ONLY_ATTR}="block-pick-hint"]`).forEach(node => node.remove())

  if (!show)
    return

  const clickable = outputElement.querySelectorAll<HTMLElement>(PREVIEW_BLOCK_SELECTOR)
  clickable.forEach(element => element.classList.add(`preview-block-pick-target`))
  const first = clickable[0]
  if (!first)
    return

  first.classList.add(`preview-block-pick-hint`)
  const label = document.createElement(`span`)
  label.className = `preview-block-pick-hint-label`
  label.setAttribute(WECHAT_EDITOR_ONLY_ATTR, `block-pick-hint`)
  label.textContent = PREVIEW_BLOCK_PICK_HINT
  first.appendChild(label)
}

export function cloneWithoutEditorChrome(element: HTMLElement) {
  const clone = element.cloneNode(true) as HTMLElement
  clone.querySelectorAll(`[${WECHAT_EDITOR_ONLY_ATTR}]`).forEach(node => node.remove())
  clone.querySelectorAll(`.preview-block-pick-hint-label`).forEach(node => node.remove())
  return clone
}

export function readPreviewElementText(element: HTMLElement) {
  return (cloneWithoutEditorChrome(element).textContent || ``)
    .replace(/\s+/g, ` `)
    .trim()
}

export function stripPickHintFromTitle(title: string) {
  return title.replace(new RegExp(`${PREVIEW_BLOCK_PICK_HINT}\\s*$`, `u`), ``).trim()
}
