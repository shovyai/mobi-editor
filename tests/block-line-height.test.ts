import { describe, expect, it } from 'vitest'
import { blockCategories, buildBlockMarkup, convertBlocksForWeChat, getBlockPreset } from '@/utils/blocks/registry'
import { fixWeChatLineHeightForClipboard } from '@/utils/wechat-line-height'

function wechatHtml(presetId: string) {
  const preset = getBlockPreset(presetId)!
  const category = blockCategories.find(item => item.id === preset.category)!
  const holder = document.createElement(`div`)
  holder.innerHTML = buildBlockMarkup(preset, category.createDefaultState(preset))
  convertBlocksForWeChat(holder)
  return holder
}

function ownText(element: Element) {
  return Array.from(element.childNodes)
    .filter(node => node.nodeType === Node.TEXT_NODE)
    .map(node => node.textContent || ``)
    .join(``)
    .trim()
}

// 公众号行高检测把 <br> 也数成一个 Range 矩形：两行字数出三个矩形，平均行高就掉到字号 0.95 倍以下。
// 每个字各占一个块，视觉上和 <br> 换行一样，矩形数不会多出来。
describe(`竖排小标签不用 <br> 手动换行`, () => {
  it.each([
    [`heading-vertical-mark`, `章`, `节`],
    [`quote-vertical-punctuation`, `“`, `”`],
    [`quote-seal-imprint`, `摘`, `句`],
  ])(`%s 的标签没有 <br>，两个字各占一个块`, (presetId, first, second) => {
    const root = wechatHtml(presetId)
    const label = Array.from(root.querySelectorAll<HTMLElement>(`span`)).find(span => span.textContent === `${first}${second}`)
    expect(label, `找不到标签 ${first}${second}`).toBeTruthy()
    expect(label!.querySelector(`br`)).toBeNull()
    const lines = Array.from(label!.children).map(child => (child as HTMLElement))
    expect(lines.map(line => line.textContent)).toEqual([first, second])
    for (const line of lines)
      expect(line.style.display).toBe(`block`)
  })

  it.each([`heading-vertical-mark`, `quote-vertical-punctuation`, `quote-seal-imprint`])(`%s 在编辑器里的标记也不用 <br>`, (presetId) => {
    const preset = getBlockPreset(presetId)!
    const category = blockCategories.find(item => item.id === preset.category)!
    expect(buildBlockMarkup(preset, category.createDefaultState(preset))).not.toMatch(/<br\s*\/?>/)
  })
})

describe(`文字和行内元素混排的 span 里，裸文字包进 <span leaf>`, () => {
  it(`枝叶提要的说明文字（圆点 + 文字）复制后文字在 leaf 里`, () => {
    const root = wechatHtml(`list-branch-notes`)
    fixWeChatLineHeightForClipboard(root)
    const mixed = Array.from(root.querySelectorAll<HTMLElement>(`span:not([leaf])`)).filter(span => span.children.length > 0 && ownText(span))
    expect(mixed).toHaveLength(0)
    expect(root.querySelectorAll(`span[leaf]`).length).toBeGreaterThan(0)
  })

  it(`包裹不改变文字内容`, () => {
    const root = wechatHtml(`list-branch-notes`)
    const before = root.textContent
    fixWeChatLineHeightForClipboard(root)
    expect(root.textContent).toBe(before)
  })

  it(`纯文字的 span 不被多包一层`, () => {
    const root = document.createElement(`div`)
    root.innerHTML = `<section><span style="color:red">只有文字</span></section>`
    fixWeChatLineHeightForClipboard(root)
    expect(root.querySelector(`span[leaf]`)).toBeNull()
  })
})
