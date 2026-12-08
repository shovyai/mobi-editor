/**
 * 主题应用工具
 * 负责将主题样式应用到页面
 */

import type { ThemeName } from '@mobi/shared/configs'
import type { CSSVariableConfig } from './cssVariables'
import { baseCSSContent, skeletonCSSContent, themeMap } from '@mobi/shared/configs'
import { processCSS } from './cssProcessor'
import { wrapCSSWithScope } from './cssScopeWrapper'
import { generateCSSVariables, generateHeadingStyles, generateLineHeightStyles, generateParagraphStyles } from './cssVariables'
import { getThemeInjector } from './themeInjector'

export interface ThemeConfig {
  themeName: string // 主题名称
  overridesCSS?: string // 主题可视化编辑器生成的覆盖层
  variables: CSSVariableConfig
}

const THEME_SCOPE = `#output`
const scopedCssCache = new Map<string, string>()

function getScopedCss(source: string, cacheKey: string): string {
  const cached = scopedCssCache.get(cacheKey)
  if (cached)
    return cached

  const scoped = wrapCSSWithScope(source, THEME_SCOPE)
  scopedCssCache.set(cacheKey, scoped)
  return scoped
}

/**
 * 应用主题
 * @param config - 主题配置
 */
export async function applyTheme(config: ThemeConfig): Promise<void> {
  // 1. 生成 CSS 变量
  const variablesCSS = generateCSSVariables(config.variables)

  // 2. 每个主题独立生效，不再叠加 default，避免风格串味
  const themeCSS = themeMap[config.themeName as ThemeName] || themeMap.default

  // 3. 给骨架层和主题 CSS 添加作用域（只影响 #output 预览区域）
  //    骨架层排在主题之前，两者特异性相同，主题里写了什么就盖掉什么
  //    主题原文运行时不变，作用域结果按主题名缓存，避免连点版式时反复扫整份 CSS
  const scopedSkeletonCSS = getScopedCss(skeletonCSSContent, `skeleton`)
  const scopedThemeCSS = getScopedCss(themeCSS, `theme:${config.themeName}`)

  // 4. 生成标题样式 CSS（在主题 CSS 之后应用，确保覆盖主题默认样式）
  const headingStylesCSS = generateHeadingStyles(config.variables)
  const lineHeightCSS = generateLineHeightStyles(config.variables)
  const paragraphCSS = generateParagraphStyles(config.variables)

  // 5. 处理主题可视化编辑器的覆盖层（添加作用域）
  const scopedOverridesCSS = config.overridesCSS
    ? wrapCSSWithScope(config.overridesCSS, `#output`)
    : ``

  // 6. 拼接完整 CSS（覆盖层排在最后，优先级最高）
  let mergedCSS = [
    variablesCSS, // CSS 变量（全局）
    baseCSSContent, // 基础样式（全局）
    scopedSkeletonCSS, // 参数化骨架层（限制在 #output）
    scopedThemeCSS, // 主题样式（限制在 #output）
    headingStylesCSS, // 标题样式
    paragraphCSS, // 段落缩进 / 两端对齐（只有打开才有；要盖掉主题里的 p 规则，必须在主题之后）
    lineHeightCSS, // 正文行距（只有选了紧 / 松才有）
    scopedOverridesCSS, // 可视化编辑器覆盖层（覆盖主题和标题预设）
  ].filter(Boolean).join(`\n\n`)

  // 7. 使用 PostCSS 处理 CSS（简化 calc() 表达式等）
  mergedCSS = await processCSS(mergedCSS)

  // 8. 注入到页面
  const injector = getThemeInjector()
  injector.inject(mergedCSS)
}
