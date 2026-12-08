import { describe, expect, it } from 'vitest'
import { activeOutlineIndex, parseOutline } from '@/utils/outline'

describe(`写页目录`, () => {
  it(`取各级标题，带位置，跳过代码块里的 #`, () => {
    const content = `# 总标题\n正文\n\`\`\`md\n# 代码里的\n\`\`\`\n## 小节 ##\n### **加粗** [链接](https://a.b)\n####### 七个井号不算`
    const items = parseOutline(content)
    expect(items.map(item => [item.level, item.title])).toEqual([[1, `总标题`], [2, `小节`], [3, `加粗 链接`]])
    expect(content.slice(items[1].from, items[1].from + 2)).toBe(`##`)
  })

  it(`光标在哪一节，目录就高亮哪一节`, () => {
    const items = parseOutline(`# 甲\n字\n## 乙\n字\n## 丙\n字`)
    expect(activeOutlineIndex(items, 0)).toBe(0)
    expect(activeOutlineIndex(items, items[1].from + 1)).toBe(1)
    expect(activeOutlineIndex(items, 999)).toBe(2)
    expect(activeOutlineIndex([], 5)).toBe(-1)
  })
})
