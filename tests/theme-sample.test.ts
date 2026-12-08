import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { featuredThemeIds, themeOptions } from '@mobi/shared/configs'
import { describe, expect, it } from 'vitest'
import {
  buildMoreThemeSamples,
  buildThemeLibrarySamples,
  excerptDefaultDraftForThemeSample,
  namespaceThemeSample,
  THEME_SAMPLE_MARKDOWN,
  themeSampleScopeId,
} from '@/utils/theme-sample'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`主题成稿小样`, () => {
  it(`小样摘自默认稿：有标题，没有占位图`, () => {
    const draft = readSource(`apps/web/src/assets/example/markdown.md`)
    const excerpt = excerptDefaultDraftForThemeSample(draft)

    expect(excerpt).toContain(`写完的稿，怎样变成能贴出去的样子`)
    expect(excerpt).toContain(`先看成稿，再动手改`)
    expect(excerpt).not.toContain(`logo.svg`)
    expect(excerpt).not.toContain(`图还没进素材库`)
    expect(THEME_SAMPLE_MARKDOWN).toBe(excerpt)
  })

  it(`更多里是 17 套（原 19 套去掉已退场的 terminal / neon），不含第一层那五套`, () => {
    const groups = buildMoreThemeSamples()
    const ids = groups.flatMap(group => group.themes.map(theme => theme.id))

    expect(themeOptions).toHaveLength(24)
    expect(featuredThemeIds).toHaveLength(5)
    expect(ids).toHaveLength(17)
    expect(ids).not.toEqual(expect.arrayContaining([...featuredThemeIds]))
    expect(ids).toContain(`magazine`)
    expect(buildMoreThemeSamples([], [`magazine`]).flatMap(group => group.themes.map(theme => theme.id)))
      .not
      .toContain(`magazine`)
    expect(groups[0].themes[0].scopeId).toBe(themeSampleScopeId(groups[0].themes[0].id))
    expect(groups[0].themes[0].css).toContain(`#${groups[0].themes[0].scopeId}`)
    expect(groups[0].themes[0].html).toContain(`写完的稿`)
    expect(groups[0].themes[0].markup).toContain(`<style>`)
    expect(groups[0].themes[0].markup).toContain(groups[0].themes[0].html)
  })

  it(`第一层用真实小样，不再用色块卡`, () => {
    const library = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    // featuredThemeIds 里的 blueprint 已退场（config/retired-features.ts）：默认不进库列，正在用它时才补上
    const samples = buildThemeLibrarySamples([], [`blueprint`])
    const byId = new Map(samples.flatMap(group => group.themes.map(theme => [theme.id, theme])))
    expect(buildThemeLibrarySamples().flatMap(group => group.themes.map(theme => theme.id))).not.toContain(`blueprint`)

    expect(library).toContain(`ThemeSampleFrame`)
    expect(library).not.toContain(`v-html`)
    expect(themeOptions.map(option => option.value)).not.toContain(`brand-new-theme`)

    expect(featuredThemeIds).toEqual([`default`, `blueprint`, `sequence`, `minimalist`, `ink`])
    for (const id of featuredThemeIds) {
      const sample = byId.get(id)
      expect(sample, `第一层 ${id} 应能从 buildThemeLibrarySamples 找到`).toBeTruthy()
      expect(sample!.markup).toContain(`<style>`)
      expect(sample!.markup).toContain(sample!.html)
      expect(sample!.html).toContain(`写完的稿`)
      expect(sample!.scopeId).toBe(themeSampleScopeId(id))
    }
  })

  it(`真实小样受宿主卡片宽度约束，缩放内容不会撑出快捷条`, () => {
    const frame = readSource(`apps/web/src/components/theme/ThemeSampleFrame.vue`)

    expect(frame).toMatch(/\.theme-sample-frame\s*\{[\s\S]*?width:\s*100%;/)
    expect(frame).toMatch(/\.theme-sample-frame\s*\{[\s\S]*?min-width:\s*0;/)
    expect(frame).toMatch(/\.theme-sample-frame\s*\{[\s\S]*?box-sizing:\s*border-box;/)
  })

  it(`namespaceThemeSample 换上带命名空间的 id，供手机主题条和「全部」面板同屏挂载时去重`, () => {
    const samples = buildThemeLibrarySamples()
    const sample = samples[0]!.themes[0]!
    const namespaced = namespaceThemeSample(sample, `strip`)

    expect(namespaced.scopeId).toBe(`strip-${sample.scopeId}`)
    expect(namespaced.scopeId).not.toBe(sample.scopeId)
    // 内嵌 <style> 的选择器要跟着换，缩略图样式才不会失效
    expect(namespaced.markup).toContain(`#${namespaced.scopeId}`)
    expect(namespaced.markup).not.toContain(`#${sample.scopeId} `)
    expect(namespaced.markup).not.toContain(`#${sample.scopeId}.`)
    expect(namespaced.markup).not.toContain(`#${sample.scopeId}{`)
    // 原样张对象不被污染
    expect(sample.scopeId).not.toBe(namespaced.scopeId)
  })

  it(`库列入口都有 pointer / focus / Escape / click 接线`, () => {
    const library = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    const store = readSource(`apps/web/src/stores/themeTrial.ts`)

    expect(library).toContain(`@pointerenter`)
    expect(library).toContain(`@pointerleave`)
    expect(library).toContain(`@focus`)
    expect(library).toContain(`@blur`)
    expect(library).toContain(`commitTheme`)
    expect(library).toContain(`previewTheme`)
    expect(library).toContain(`restoreThemeIfLeft`)

    expect(library).toContain(`commitTheme(id, \`library\`)`)
    expect(library).toContain(`commitTheme(id, \`recommendation\`)`)
    expect(store).toContain(`Escape`)
    expect(store).toContain(`addEventListener`)
  })
})
