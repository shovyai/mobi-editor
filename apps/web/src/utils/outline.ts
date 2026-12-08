export interface OutlineItem {
  level: number
  title: string
  /** 标题行在正文里的起始位置，点目录时光标和滚动都落在这里 */
  from: number
}

/** 从 Markdown 正文里取标题（代码块里的 # 不算），给写页左侧目录用 */
export function parseOutline(content: string): OutlineItem[] {
  const items: OutlineItem[] = []
  let offset = 0
  let fence = ``
  for (const line of content.split(`\n`)) {
    const trimmed = line.trim()
    const marker = /^(`{3,}|~{3,})/.exec(trimmed)?.[1]
    if (marker) {
      if (!fence)
        fence = marker[0]
      else if (marker[0] === fence)
        fence = ``
    }
    else if (!fence) {
      const match = /^(#{1,6})\s+(\S.*)$/.exec(line)
      if (match) {
        const title = match[2].trim().replace(/\s+#+$/, ``).replace(/[*_`~]/g, ``).replace(/!?\[([^\]]*)\]\([^)]*\)/g, `$1`).trim()
        if (title)
          items.push({ level: match[1].length, title, from: offset })
      }
    }
    offset += line.length + 1
  }
  return items
}

/** 光标或滚动停在 pos 时，目录里应当高亮哪一项 */
export function activeOutlineIndex(items: readonly OutlineItem[], pos: number) {
  let active = -1
  items.forEach((item, index) => {
    if (item.from <= pos)
      active = index
  })
  return active
}
