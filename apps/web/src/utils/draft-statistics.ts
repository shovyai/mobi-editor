import { stripEmbeddedContent } from './editor-content-visibility'

// 正文字符数含标点与 Markdown 标记，排除空白及隐藏组件源码；按 Unicode 字符计数。
export function countDraftCharacters(content: string) {
  return Array.from(stripEmbeddedContent(content).replace(/\s/gu, ``)).length
}
