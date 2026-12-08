import type { ThemeName } from '@mobi/shared/configs'
import { initRenderer, renderMarkdown, wrapCSSWithScope } from '@mobi/core'
import {
  baseCSSContent,
  featuredThemeIds,
  getThemeDefaultPrimaryColor,
  skeletonCSSContent,
  themeCategoryOptions,
  themeMap,
} from '@mobi/shared/configs'
import DEFAULT_CONTENT from '@/assets/example/markdown.md?raw'
import { isThemeVisible } from '@/config/retired-features'
import { applyWechatPreviewTextureDowngradeToHtml } from '@/utils/wechat-preview'

const featuredIdSet = new Set<ThemeName>(featuredThemeIds)

export function excerptDefaultDraftForThemeSample(source: string) {
  return source
    .split(/\n{2,}/u)
    .map(block => block.trim())
    .filter(block =>
      Boolean(block)
      && !/!\[[^\]]*\]\(/u.test(block)
      && !block.startsWith(`## 图还没进素材库`),
    )
    .slice(0, 4)
    .join(`\n\n`)
}

export const THEME_SAMPLE_MARKDOWN = excerptDefaultDraftForThemeSample(DEFAULT_CONTENT)

let sampleHtml = ``

export function getThemeSampleHtml() {
  if (!sampleHtml) {
    const renderer = initRenderer({})
    const rendered = renderMarkdown(THEME_SAMPLE_MARKDOWN, renderer).html
    sampleHtml = typeof document === `undefined`
      ? rendered
      : applyWechatPreviewTextureDowngradeToHtml(rendered)
  }
  return sampleHtml
}

export function themeSampleScopeId(name: ThemeName) {
  return `theme-sample-${name}`
}

export function buildThemeSampleCss(name: ThemeName) {
  const scope = `#${themeSampleScopeId(name)}`
  const themeCSS = themeMap[name] || themeMap.default
  const rewritten = [baseCSSContent, skeletonCSSContent, themeCSS]
    .join(`\n\n`)
    .replace(/#output/g, scope)

  return [
    `${scope} {`,
    `  --md-primary-color: ${getThemeDefaultPrimaryColor(name)};`,
    `  --md-font-family: inherit;`,
    `  --md-font-size: 14px;`,
    `}`,
    `${scope} .theme-sample__page {`,
    `  min-height: 100%;`,
    `  padding: 16px 18px 24px;`,
    `  box-sizing: border-box;`,
    `  background: var(--theme-paper, #fff);`,
    `  color: var(--theme-body, #333);`,
    `}`,
    wrapCSSWithScope(rewritten, scope),
  ].join(`\n`)
}

/**
 * 「更多」里的主题样张。默认不含第一层主打主题；
 * `includeFeaturedIds` 是第一层放不下、被挤出去的主打主题，要在这里补回来。
 */
export function buildMoreThemeSamples(
  hiddenThemes: readonly string[] = [],
  excludeIds: readonly string[] = [],
  includeFeaturedIds: readonly string[] = [],
  keepRetiredIds: readonly string[] = [],
) {
  const html = getThemeSampleHtml()
  // 退场的主题（config/retired-features.ts）不出样张；正在用的那套留着，选择器里还能看到它
  const hidden = new Set(hiddenThemes)
  const excluded = new Set(excludeIds)
  const includeFeatured = new Set(includeFeaturedIds)

  return themeCategoryOptions
    .map(category => ({
      category: category.category,
      themes: category.themes
        .filter(option => (!featuredIdSet.has(option.value) || includeFeatured.has(option.value))
          && isThemeVisible(option.value, keepRetiredIds)
          && !hidden.has(option.value)
          && !excluded.has(option.value))
        .map((option) => {
          const css = buildThemeSampleCss(option.value)
          return {
            id: option.value,
            label: option.label,
            scopeId: themeSampleScopeId(option.value),
            html,
            css,
            markup: `<style>${css}</style><section class="theme-sample__page">${html}</section>`,
          }
        }),
    }))
    .filter(category => category.themes.length > 0)
}

/** 库列主题页：含第一层五套；退场的主题除外（正在用的那套保留）。 */
export function buildThemeLibrarySamples(hiddenThemes: readonly string[] = [], keepRetiredIds: readonly string[] = []) {
  return buildMoreThemeSamples(hiddenThemes, [], featuredThemeIds, keepRetiredIds)
}

/**
 * 同一份样张可能在页面里被两处同时挂载（比如手机排版页的贴底主题条和「全部」面板
 * 都用 buildThemeLibrarySamples）。scopeId 既当 DOM id 又当内嵌 <style> 的选择器，
 * 两边不加区分会撞出重复 id。加个命名空间前缀，连同 markup 里的选择器一起换掉。
 */
export function namespaceThemeSample<T extends { scopeId: string, markup: string }>(sample: T, namespace: string): T {
  const scopeId = `${namespace}-${sample.scopeId}`
  return {
    ...sample,
    scopeId,
    markup: sample.markup.split(`#${sample.scopeId}`).join(`#${scopeId}`),
  }
}
