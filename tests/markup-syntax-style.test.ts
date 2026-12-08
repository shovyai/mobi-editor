import { initRenderer, renderMarkdown } from '@mobi/core'
import { applyTheme } from '@mobi/core/theme/themeApplicator'
import { getThemeInjector } from '@mobi/core/theme/themeInjector'
import { themeOptions } from '@mobi/shared/configs'
import { afterEach, describe, expect, it } from 'vitest'

const themeIds = themeOptions.map(option => option.value)
const base = { primaryColor: `#bd3f28`, fontFamily: `serif`, fontSize: `16px` }

/** 渲染一段带三种扩展标记的文字，再注入主题，读每个标记的计算样式 */
async function styleOf(themeName: string, className: string) {
  await applyTheme({ themeName, variables: base })
  const { html } = renderMarkdown(`前==高亮词==中++下划线词++后~波浪线词~尾`, initRenderer())
  document.body.innerHTML = `<div id="output"><section class="container">${html}</section></div>`
  const span = document.querySelector<HTMLElement>(`#output .${className}`)
  expect(span, `${className} 没有渲染出来`).not.toBeNull()
  return getComputedStyle(span!)
}

afterEach(() => {
  getThemeInjector().remove()
  document.body.innerHTML = ``
})

describe(`扩展标记 ==高亮== ++下划线++ ~波浪线~`, () => {
  it(`渲染成带 class 的 span（样式由主题层提供）`, () => {
    const { html } = renderMarkdown(`==高亮词== ++下划线词++ ~波浪线词~`, initRenderer())
    expect(html).toContain(`<span class="markup-highlight">高亮词</span>`)
    expect(html).toContain(`<span class="markup-underline">下划线词</span>`)
    expect(html).toContain(`<span class="markup-wavyline">波浪线词</span>`)
  })

  it.each(themeIds)(`%s 的高亮有底色`, async (themeName) => {
    const style = await styleOf(themeName, `markup-highlight`)
    expect([``, `transparent`, `rgba(0, 0, 0, 0)`]).not.toContain(style.backgroundColor)
  })

  it.each(themeIds)(`%s 的下划线有下划线`, async (themeName) => {
    const style = await styleOf(themeName, `markup-underline`)
    expect(`${style.textDecorationLine} ${style.textDecoration}`).toContain(`underline`)
  })

  it.each(themeIds)(`%s 的波浪线是波浪样式的下划线`, async (themeName) => {
    const style = await styleOf(themeName, `markup-wavyline`)
    expect(`${style.textDecorationLine} ${style.textDecorationStyle} ${style.textDecoration}`).toContain(`underline`)
    expect(`${style.textDecorationStyle} ${style.textDecoration}`).toContain(`wavy`)
  })
})
