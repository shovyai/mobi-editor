export interface ImageRef {
  /** 解码后的地址（&amp; → &），用来做队列键和判断 */
  url: string
  /** 文档里的原文，from/to 指向它 */
  raw: string
  from: number
  to: number
  /** 整个图片语法的范围：`![..](..)` 或 `<img ...>`，删图时用 */
  syntaxFrom: number
  syntaxTo: number
}

export interface TextChange {
  from: number
  to: number
  insert: string
}

/** 围栏代码块和行内代码所占的区间，图片引用落在里面就跳过 */
function codeRanges(doc: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  const fence = /^[ \t]*(?:```|~~~)[^\n]*\n[\s\S]*?(?:^[ \t]*(?:```|~~~)[^\n]*$|(?![\s\S]))/gm
  for (const match of doc.matchAll(fence))
    ranges.push([match.index!, match.index! + match[0].length])
  const inline = /`[^`\n]+`/g
  for (const match of doc.matchAll(inline)) {
    const start = match.index!
    if (!ranges.some(([from, to]) => start >= from && start < to))
      ranges.push([start, start + match[0].length])
  }
  return ranges
}

function insideCode(ranges: Array<[number, number]>, position: number) {
  return ranges.some(([from, to]) => position >= from && position < to)
}

const MARKDOWN_IMAGE = /!\[[^\]\n]*\]\(\s*([^\s)]+)(?:\s+"[^"\n]*")?\s*\)/g
const HTML_IMAGE = /<img\b[^>]*?\ssrc\s*=\s*"([^"]+)"[^>]*>?/gi

export function findImageRefs(doc: string): ImageRef[] {
  const ranges = codeRanges(doc)
  const refs: ImageRef[] = []
  for (const pattern of [MARKDOWN_IMAGE, HTML_IMAGE]) {
    for (const match of doc.matchAll(pattern)) {
      const raw = match[1]
      const from = match.index! + match[0].indexOf(raw)
      if (insideCode(ranges, from))
        continue
      refs.push({
        url: raw.replace(/&amp;/g, `&`),
        raw,
        from,
        to: from + raw.length,
        syntaxFrom: match.index!,
        syntaxTo: match.index! + match[0].length,
      })
    }
  }
  return refs.sort((a, b) => a.from - b.from)
}

/** 把所有指向 url 的图片引用换成 next；返回 CodeMirror 可直接用的改动列表 */
export function replaceImageRefs(doc: string, url: string, next: string): TextChange[] {
  return findImageRefs(doc)
    .filter(ref => ref.url === url)
    .map(ref => ({ from: ref.from, to: ref.to, insert: next }))
}

interface Deletion {
  from: number
  to: number
  /** 是否整行删除（删完不留空行） */
  whole: boolean
}

/**
 * 删掉所有指向 url 的图片。图片独占一行就整行删掉（连换行），同一行还有别的文字或图片时只删图片语法本身。
 * 返回的改动互不重叠，位置都是传入文档里的位置。
 */
export function removeImageRefs(doc: string, url: string): TextChange[] {
  const refs = findImageRefs(doc).filter(ref => ref.url === url)
  const deletions: Deletion[] = []
  let index = 0
  while (index < refs.length) {
    const lineStart = doc.lastIndexOf(`\n`, refs[index].syntaxFrom - 1) + 1
    let lineEnd = doc.indexOf(`\n`, refs[index].syntaxTo)
    if (lineEnd < 0)
      lineEnd = doc.length
    // 同一行（或同一个跨行标签）里的引用放在一组判断
    const group = [refs[index]]
    index += 1
    while (index < refs.length && refs[index].syntaxFrom <= lineEnd) {
      if (refs[index].syntaxTo > lineEnd) {
        const extended = doc.indexOf(`\n`, refs[index].syntaxTo)
        lineEnd = extended < 0 ? doc.length : extended
      }
      group.push(refs[index])
      index += 1
    }
    let rest = ``
    let cursor = lineStart
    for (const ref of group) {
      rest += doc.slice(cursor, ref.syntaxFrom)
      cursor = ref.syntaxTo
    }
    rest += doc.slice(cursor, lineEnd)
    if (rest.trim() === ``) {
      deletions.push({ from: lineStart, to: Math.min(lineEnd + 1, doc.length), whole: true })
    }
    else {
      for (const ref of group)
        deletions.push({ from: ref.syntaxFrom, to: ref.syntaxTo, whole: false })
    }
  }

  // 整行删除落在文档末尾时，连上一行的换行一起删；相邻或重叠的范围并成一个
  const merged: Deletion[] = []
  for (const deletion of deletions) {
    const last = merged[merged.length - 1]
    if (last && deletion.from <= last.to) {
      last.to = Math.max(last.to, deletion.to)
      last.whole = last.whole && deletion.whole
    }
    else {
      merged.push({ ...deletion })
    }
  }
  return merged.map(({ from, to, whole }) => ({
    from: whole && to === doc.length && from > 0 && doc[from - 1] === `\n` ? from - 1 : from,
    to,
    insert: ``,
  }))
}

/** 纯字符串版本，给非编辑器场景（如已存稿子批量替换）用 */
export function replaceImageUrlInText(doc: string, url: string, next: string): string {
  const changes = replaceImageRefs(doc, url, next)
  let result = doc
  for (const change of [...changes].sort((a, b) => b.from - a.from))
    result = result.slice(0, change.from) + change.insert + result.slice(change.to)
  return result
}
