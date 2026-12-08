import { applyTheme } from '@mobi/core/theme/themeApplicator'
import { getThemeInjector } from '@mobi/core/theme/themeInjector'
import { themeOptions } from '@mobi/shared/configs'
import { afterEach, describe, expect, it } from 'vitest'

const themeIds = themeOptions.map(option => option.value)

const base = { primaryColor: `#bd3f28`, fontFamily: `serif`, fontSize: `16px` }

/** 在 #output 里放一段正文，读注入样式之后的计算样式 */
async function paragraphStyle(themeName: string, variables: Record<string, unknown>) {
  await applyTheme({ themeName, variables: { ...base, ...variables } })
  document.body.innerHTML = `<div id="output"><section class="container"><p class="p">正文</p></section></div>`
  const style = getComputedStyle(document.querySelector(`#output p`)!)
  return { textAlign: style.textAlign, textIndent: style.textIndent }
}

afterEach(() => {
  getThemeInjector().remove()
  document.body.innerHTML = ``
})

describe(`段落「两端对齐」和「首行缩进」开关`, () => {
  it(`主题列表不是空的，下面的逐主题检查才有意义`, () => {
    expect(themeIds.length).toBeGreaterThanOrEqual(23)
  })

  it.each(themeIds)(`%s 打开两端对齐后正文是两端对齐`, async (themeName) => {
    const { textAlign } = await paragraphStyle(themeName, { isUseJustify: true })
    expect(textAlign).toBe(`justify`)
  })

  // jsdom 会把 2em 按 16px 字号解析成 32px，两种写法都算 2em
  it.each(themeIds)(`%s 打开首行缩进后正文首行缩进 2em`, async (themeName) => {
    const { textIndent } = await paragraphStyle(themeName, { isUseIndent: true })
    expect([`2em`, `32px`]).toContain(textIndent)
  })

  it(`关闭时不改主题自己的段落样式：默认主题左对齐、不缩进`, async () => {
    const { textAlign, textIndent } = await paragraphStyle(`default`, { isUseJustify: false, isUseIndent: false })
    expect(textAlign).toBe(`left`)
    expect(textIndent === `0` || textIndent === `0px`).toBe(true)
  })
})
