import type { MarkedExtension, Tokens } from 'marked'
/**
 * A marked extension to support footnotes syntax.
 * Syntax:
 *  This is a footnote reference[^1][^2].
 *
 *  [^1]: .....
 *  [^2]: .....
 */

interface MapContent {
  index: number
  text: string
}
const fnMap = new Map<string, MapContent>()
// 上一条定义后面紧跟着的是不是又一条定义。连在一起的定义共用一个 <p>，被正文隔开就各开各的
let previousHadNext = false

export function markedFootnotes(): MarkedExtension {
  return {
    // 每篇文章开头清一次。不能放在 start() 里：marked 切分后面的段落时会反复调用 start()，
    // 脚注定义后面只要还有正文，已登记的脚注就被清空，正文里的 [^1] 就认不出来了。
    hooks: {
      preprocess(markdown: string) {
        fnMap.clear()
        previousHadNext = false
        return markdown
      },
    },
    extensions: [
      {
        name: `footnoteDef`,
        level: `block`,
        start(src: string) {
          return src.match(/^\[\^/)?.index
        },
        tokenizer(src: string) {
          const match = src.match(/^\[\^(.*)\]:(.*)/)
          if (match) {
            const [raw, fnId, text] = match
            const index = fnMap.size + 1
            fnMap.set(fnId, { index, text })
            const hasNext = /^\s*\[\^[^\]]+\]:/.test(src.slice(raw.length))
            const runStart = !previousHadNext
            previousHadNext = hasNext
            return {
              type: `footnoteDef`,
              raw,
              fnId,
              index,
              text,
              runStart,
              runEnd: !hasNext,
            }
          }
          return undefined
        },
        renderer(token: Tokens.Generic) {
          const { index, text, fnId, runStart, runEnd } = token
          const fnInner = `
                <code>${index}.</code> 
                <span>${text}</span> 
                    <a id="fnDef-${fnId}" href="#fnRef-${fnId}" style="color: var(--md-primary-color);">\u21A9\uFE0E</a>
                <br>`
          const open = `
            <p style="font-size: 80%;margin: 0.5em 8px;word-break:break-all;">`
          return `${runStart ? open : ``}${fnInner}${runEnd ? `</p>` : ``}`
        },
      },
      {
        name: `footnoteRef`,
        level: `inline`,
        start(src: string) {
          return src.match(/\[\^/)?.index
        },
        tokenizer(src: string) {
          const match = src.match(/^\[\^(.*?)\]/)
          if (match) {
            const [raw, fnId] = match
            if (fnMap.has(fnId)) {
              return {
                type: `footnoteRef`,
                raw,
                fnId,
              }
            }
          }
        },
        renderer(token: Tokens.Generic) {
          const { fnId } = token
          const { index } = fnMap.get(fnId) as MapContent
          return `<sup style="color: var(--md-primary-color);">
                    <a href="#fnDef-${fnId}" id="fnRef-${fnId}">\[${index}\]</a>
                </sup>`
        },
      },
    ],
  }
}
