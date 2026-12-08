#!/usr/bin/env node
/*
 * 界面令牌检查：只扫界面源码（apps/web/src 下的 .vue / .css / .less），不扫文章产物。
 *
 * 文章产物指 utils/ 里拼成内联样式、复制进公众号的 HTML（blocks、wechat-*、image-layouts 等 .ts）。
 * 它们的 font-size 是 px / em，换成 rem 或 CSS 变量会直接改坏复制结果，所以这里只看 .vue / .css / .less，
 * 并由 tests/ui-lint-scan.test.ts 保证 utils 下的 .ts 永远不引用界面字号令牌。
 *
 * 规则（rule 字段）：
 *   font-px          font-size 写死 px，应该用 var(--mobi-fs-*)
 *   font-rem         font-size 写死 rem，应该用 var(--mobi-fs-*)
 *   text-arbitrary   Tailwind 任意字号 text-[13px]，应该用 text-xs 到 text-3xl
 *   motion-time      transition / animation 里写死毫秒或秒，应该用 var(--mobi-dur-*)
 *                    （减少动态效果里把时长压到 1ms 的重置除外）
 *   motion-ease      写了 ease / ease-in / ease-out / ease-in-out 或 cubic-bezier(...)，应该用 var(--mobi-ease-*)
 *                    （linear 只用在匀速的转圈、淡出，放行）
 *   motion-implicit-ease  有时长却没写曲线：浏览器会悄悄用默认 ease
 *   motion-tailwind  Tailwind 的 duration-150、ease-out 这类写死类，应该用 duration-fast、ease-standard
 *   palette-color    Tailwind 调色板原色（text-red-500、bg-amber-100、border-gray-200 等带色阶的类），
 *                    状态色用 text-mobi-danger / bg-mobi-ok-soft 等，中性色用 mobi-field / mobi-line 等令牌
 *
 * 动效数值只定义在 assets/motion.css，TS 里的 WAAPI 参数也从那里读（utils/motion-tokens.ts）。
 *
 * 直接运行：有违规就列出来并以退出码 1 结束。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const SOURCE_EXTENSIONS = [`.vue`, `.css`, `.less`]

/** 不按界面字号阶梯走的文件：条目都要写理由 */
export const FONT_EXEMPT = {
  // 用户协议、隐私政策的正文页，是一篇文章，不是界面
  'apps/web/src/components/LegalPage.vue': `法律页正文`,
}

/** 动效规则豁免：只有定义令牌和解析令牌的文件 */
export const MOTION_EXEMPT = {
  'apps/web/src/assets/motion.css': `动效令牌的定义处`,
  'apps/web/src/utils/motion-tokens.ts': `解析 motion.css 的正则里要写出 cubic-bezier(`,
}

/** 动效规则额外扫的 .ts：WAAPI 参数、组合式函数，以及 components 下 cva 里的 Tailwind 类名。utils/blocks 等拼公众号内联样式的 .ts 不在其中 */
const MOTION_TS = /apps\/web\/src\/(?:utils\/[^/]*motion[^/]*\.ts|composables\/.*\.ts|components\/.*\.ts)$/

/** 调色板原色只在 .vue / .css / .less 和 components 下的 .ts（cva 类名）里扫；utils 下拼公众号内联样式的 .ts 不在其中 */
const PALETTE_TS = /apps\/web\/src\/components\/.*\.ts$/
const PALETTE_COLOR = /(?<![\w-])(?:text|bg|border|ring|from|to|via|fill|stroke|divide|outline|shadow|accent|caret|decoration)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-(?:50|[1-9]00|950)(?![\w-])/g

const MOTION_DECL = /(?<![\w-])(transition|animation)(-duration|-delay|-timing-function)?\s*:\s*([^;{}\s][^;{}]*);/g
const LITERAL_TIME = /(?<![\w.#-])(?:\d+(?:\.\d+)?|\.\d+)m?s\b/g
const KEYWORD_EASE = /(?<![\w-])(?:ease|ease-in|ease-out|ease-in-out)(?![\w-])/
const TAILWIND_MOTION = /(?<![\w-])(?:duration|delay)-(?:\d+|\[[^\]]+\])(?![\w-])|(?<![\w-])ease-(?:in-out|in|out|\[[^\]]+\])(?![\w-])/g

/** 把 transition / animation 的值按顶层逗号拆成一项一项 */
function splitTopLevel(value) {
  const items = []
  let depth = 0
  let current = ``
  for (const char of value) {
    if (char === `(`)
      depth++
    if (char === `)`)
      depth--
    if (char === `,` && depth === 0) {
      items.push(current)
      current = ``
    }
    else {
      current += char
    }
  }
  items.push(current)
  return items
}

function lineOf(source, index) {
  return source.slice(0, index).split(`\n`).length
}

function scanMotion(file, source) {
  const found = []
  const add = (index, rule, text) => found.push({ file, line: lineOf(source, index), rule, text: text.replace(/\s+/g, ` `).trim().slice(0, 100) })

  for (const match of source.matchAll(MOTION_DECL)) {
    const [text, , suffix, value] = match
    const bare = value.replace(/var\([^)]*\)/g, ``)
    for (const time of bare.match(LITERAL_TIME) ?? []) {
      if (time !== `1ms`)
        add(match.index, `motion-time`, text)
    }
    if (KEYWORD_EASE.test(bare) || /cubic-bezier\(/.test(bare))
      add(match.index, `motion-ease`, text)
    if (!suffix) {
      for (const item of splitTopLevel(value)) {
        const hasTime = /var\(--mobi-dur-/.test(item) || LITERAL_TIME.test(item.replace(/var\([^)]*\)/g, ``))
        LITERAL_TIME.lastIndex = 0
        const hasEase = /var\(--mobi-ease-|(?<![\w-])linear(?![\w-])|cubic-bezier\(/.test(item) || KEYWORD_EASE.test(item)
        if (hasTime && !hasEase && !/^\s*none\b/.test(item))
          add(match.index, `motion-implicit-ease`, text)
      }
    }
  }
  source.split(`\n`).forEach((line, index) => {
    if ((/cubic-bezier\(/.test(line) || /easing\s*:\s*[`'"](?:ease|ease-in|ease-out|ease-in-out)[`'"]/.test(line))
      && !found.some(f => f.line === index + 1 && f.rule === `motion-ease`)) {
      found.push({ file, line: index + 1, rule: `motion-ease`, text: line.trim().slice(0, 100) })
    }
  })
  for (const match of source.matchAll(TAILWIND_MOTION))
    add(match.index, `motion-tailwind`, match[0])
  return found
}

const RULES = [
  { rule: `font-px`, pattern: /font-size:\s*[\d.]+px/g },
  { rule: `font-rem`, pattern: /font-size:\s*[\d.]+rem/g },
  { rule: `text-arbitrary`, pattern: /(?<![\w-])text-\[\d[^\]]*\]/g },
]

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

/** 返回违规列表，每项是 { file, line, rule, text }。 */
export function scanUiTokens(root = process.cwd()) {
  const base = resolve(root, `apps/web/src`)
  const found = []
  for (const path of walk(base)) {
    const file = relative(root, path)
    const isUiSource = SOURCE_EXTENSIONS.some(ext => path.endsWith(ext))
    const isMotionTs = MOTION_TS.test(path.split(sep).join(`/`))
    if (!isUiSource && !isMotionTs)
      continue
    const source = readFileSync(path, `utf8`)
    if (isUiSource || PALETTE_TS.test(path.split(sep).join(`/`))) {
      source.split(`\n`).forEach((text, index) => {
        PALETTE_COLOR.lastIndex = 0
        for (const match of text.matchAll(PALETTE_COLOR))
          found.push({ file, line: index + 1, rule: `palette-color`, text: match[0] })
      })
    }
    if (isUiSource && !(file in FONT_EXEMPT)) {
      source.split(`\n`).forEach((text, index) => {
        for (const { rule, pattern } of RULES) {
          pattern.lastIndex = 0
          if (pattern.test(text))
            found.push({ file, line: index + 1, rule, text: text.trim().slice(0, 100) })
        }
      })
    }
    if (!(file in MOTION_EXEMPT))
      found.push(...scanMotion(file, source))
  }
  return found
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const violations = scanUiTokens()
  for (const v of violations)
    console.log(`${v.file}:${v.line}  [${v.rule}]  ${v.text}`)
  console.log(violations.length ? `\n${violations.length} 处违反界面令牌规则` : `界面令牌检查通过`)
  process.exit(violations.length ? 1 : 0)
}
