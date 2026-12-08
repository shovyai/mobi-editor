/** 稿子列表里的一行摘要：去掉第一行标题、图片和 Markdown 记号，只留正文 */
export function draftExcerpt(content: string, max = 48) {
  const lines = content.split(`\n`)
  const firstContent = lines.findIndex(line => line.trim())
  const body = firstContent >= 0 && /^#{1,6}\s/.test(lines[firstContent].trim())
    ? lines.slice(firstContent + 1)
    : lines
  const text = body
    .join(`\n`)
    .replace(/<!--[\s\S]*?-->/g, ``)
    .replace(/<[a-z/][^>]*>/gi, ``)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ``)
    .replace(/^#{1,6}\s+/gm, ``)
    .replace(/^>\s?/gm, ``)
    .replace(/[*_`~]/g, ``)
    .replace(/\s+/g, ` `)
    .trim()
  return text.length > max ? `${text.slice(0, max)}…` : text
}
