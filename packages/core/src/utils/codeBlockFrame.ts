import type { CodeBlockFrame } from '@mobi/shared/configs'

/**
 * 代码块外框（Mac / GitHub）。全部用内联样式的 section 和 span：
 * 不用伪元素、SVG、flex，复制到公众号后台时不会丢。
 *
 * 外框只管框：圆角、边框、顶栏、内边距。底色和字色来自高亮主题，
 * 顶栏和边框用半透明中性色，在深浅任何底色上都成立。
 */
const BORDER = `rgba(128,128,128,0.28)`
const BAR_BG = `rgba(128,128,128,0.16)`

const FRAME_RADIUS: Record<Exclude<CodeBlockFrame, 'theme'>, string> = { mac: `10px`, github: `6px` }

const MAC_DOTS = [`#ff5f57`, `#febc2e`, `#28c840`]

export function isFramed(frame: CodeBlockFrame | undefined): frame is Exclude<CodeBlockFrame, 'theme'> {
  return frame === `mac` || frame === `github`
}

export function codeFramePreStyle(frame: Exclude<CodeBlockFrame, 'theme'>): string {
  return `border:1px solid ${BORDER};border-radius:${FRAME_RADIUS[frame]};overflow:hidden;box-shadow:none;`
}

/**
 * 代码区。内边距不能加在 code 上：复制到公众号时 code 会被转成 display: contents，
 * 没有盒子，内边距会丢。所以包一层块级 section 来带内边距。
 * 开行号时行号区自带内边距，不再包。
 */
export const CODE_FRAME_CODE_STYLE = `overflow-x:auto;`

export function codeFrameBody(highlighted: string, showLineNumber: boolean): string {
  if (showLineNumber) {
    return highlighted
  }
  return `<section class="code__body" style="padding:12px 14px;color:inherit;font-family:inherit;font-size:inherit;line-height:inherit;">${highlighted}</section>`
}

/**
 * 顶栏。Mac 永远有（圆点是外框的一部分），语言名受「显示代码语言」控制；
 * GitHub 只有语言名，没有可显示的语言名时不画空顶栏。返回空串表示不要顶栏。
 */
export function codeFrameBar(frame: Exclude<CodeBlockFrame, 'theme'>, label: string): string {
  if (frame === `github` && !label) {
    return ``
  }

  const barStyle = `padding:9px 14px;background:${BAR_BG};border-bottom:1px solid ${BORDER};overflow:hidden;font-family:inherit;font-size:12px;line-height:1;color:inherit;`

  if (frame === `mac`) {
    const dots = MAC_DOTS
      .map(color => `<span class="code__dot" style="display:inline-block;width:11px;height:11px;margin-right:7px;border-radius:50%;background:${color};vertical-align:middle;"></span>`)
      .join(``)
    const lang = label
      ? `<span class="code__lang" style="float:right;font-size:12px;line-height:11px;letter-spacing:0.08em;color:inherit;opacity:0.6;">${label}</span>`
      : ``
    return `<section class="code__bar" style="${barStyle}">${dots}${lang}</section>`
  }

  return `<section class="code__bar" style="${barStyle}"><span class="code__lang" style="font-size:12px;line-height:12px;color:inherit;opacity:0.7;">${label}</span></section>`
}
