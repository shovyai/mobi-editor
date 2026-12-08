/**
 * 代码块外框：只管框（圆角、边框、顶栏），颜色由「外框颜色」决定。
 *
 * frame  外框：theme 跟随主题（不画外框）| mac | github
 * tone   颜色：theme 跟随主题（用户在高亮主题下拉里选的那套）| light 白色 | dark 黑色
 */
export type CodeBlockFrame = 'theme' | 'mac' | 'github'
export type CodeBlockTone = 'theme' | 'light' | 'dark'

export const CODE_BLOCK_FRAME_OPTIONS: { label: string, value: CodeBlockFrame }[] = [
  { label: `跟随主题`, value: `theme` },
  { label: `Mac`, value: `mac` },
  { label: `GitHub`, value: `github` },
]

export const CODE_BLOCK_TONE_OPTIONS: { label: string, value: CodeBlockTone }[] = [
  { label: `跟随主题`, value: `theme` },
  { label: `白色`, value: `light` },
  { label: `黑色`, value: `dark` },
]

/** 选了白色或黑色时，每种外框用哪一套 highlight.js 配色 */
export const CODE_BLOCK_TONE_THEMES: Record<Exclude<CodeBlockFrame, 'theme'>, Record<Exclude<CodeBlockTone, 'theme'>, string>> = {
  github: { light: `github`, dark: `github-dark` },
  mac: { light: `atom-one-light`, dark: `atom-one-dark` },
}

export function normalizeCodeBlockFrame(value: unknown): CodeBlockFrame {
  return CODE_BLOCK_FRAME_OPTIONS.some(option => option.value === value) ? value as CodeBlockFrame : `theme`
}

export function normalizeCodeBlockTone(value: unknown): CodeBlockTone {
  return CODE_BLOCK_TONE_OPTIONS.some(option => option.value === value) ? value as CodeBlockTone : `theme`
}
