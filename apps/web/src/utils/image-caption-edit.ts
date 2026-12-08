import { resolveImageCaption } from '@mobi/core'
import { marked } from 'marked'

export function readImageCaption(raw: string, legend = `alt`) {
  const block = marked.lexer(raw.trim())[0]
  const image = block?.type === `paragraph` ? block.tokens?.find(token => token.type === `image`) : undefined
  if (image?.type === `image`)
    return resolveImageCaption(legend, image.text, image.title, image.href, image.raw)
  const element = new DOMParser().parseFromString(raw, `text/html`).querySelector(`img`)
  if (element?.hasAttribute(`data-mobi-caption`)) {
    try { return decodeURIComponent(element.getAttribute(`data-mobi-caption`) || ``) }
    catch { return `` }
  }
  return element ? resolveImageCaption(legend, element.getAttribute(`alt`) || ``, element.getAttribute(`title`), element.getAttribute(`src`) || ``) : ``
}

export function renameImageCaption(raw: string, name: string) {
  const caption = name.replace(/[\r\n]+/gu, ` `).trim()
  if (raw.trim().startsWith(`![`)) {
    const withoutTitle = raw.trim().replace(/\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^)\\])*\))\s*\)$/u, `)`)
    return withoutTitle.replace(/\)\s*$/u, ` "${caption.replace(/\\/gu, `\\\\`).replace(/"/gu, `\\"`)}")`)
  }
  const element = new DOMParser().parseFromString(raw, `text/html`).querySelector(`img`)
  if (!element)
    return raw
  element.setAttribute(`alt`, caption)
  element.setAttribute(`title`, caption)
  element.setAttribute(`data-mobi-caption`, encodeURIComponent(caption))
  return element.outerHTML
}
