import type { RewriteUnit } from '@/utils/ai/rewrite-units'
import { describe, expect, it } from 'vitest'
import { acceptPolished, acceptRewritten, parseRewriteResult } from '@/services/ai/rewrite-parse'

function unit(kind: RewriteUnit[`kind`], raw: string, level = 0): RewriteUnit {
  return { kind, raw, level, from: 0, to: raw.length }
}

describe(`parseRewriteResult`, () => {
  it(`个数必须一致，空串和非字符串一律作废；包在对象里的唯一数组也认`, () => {
    expect(parseRewriteResult(`["甲","乙"]`, 2)).toEqual([`甲`, `乙`])
    expect(parseRewriteResult(`["甲"]`, 2)).toBeNull()
    expect(parseRewriteResult(`["甲",""]`, 2)).toBeNull()
    expect(parseRewriteResult(`["甲",1]`, 2)).toBeNull()
    expect(parseRewriteResult(`{"units":["甲","乙"]}`, 2)).toEqual([`甲`, `乙`])
    expect(parseRewriteResult(`胡言乱语`, 2)).toBeNull()
  })

  it(`对象里有多个数组或数组嵌得更深就作废；其余字段不影响`, () => {
    expect(parseRewriteResult(`{"a":["甲","乙"],"b":["丙","丁"]}`, 2)).toBeNull()
    expect(parseRewriteResult(`{"units":["甲","乙"],"note":"x"}`, 2)).toEqual([`甲`, `乙`])
    expect(parseRewriteResult(`{"a":{"units":["甲","乙"]}}`, 2)).toBeNull()
  })
})

describe(`acceptPolished`, () => {
  it(`保持列表和引用的行数与行首标记，没变化返回 null`, () => {
    expect(acceptPolished(`paragraph`, `原文`, `新文`)).toBe(`新文`)
    expect(acceptPolished(`paragraph`, `原文`, `  原文  `)).toBeNull()
    expect(acceptPolished(`list`, `- 甲\n- 乙`, `- 甲好\n- 乙好`)).toBe(`- 甲好\n- 乙好`)
    expect(acceptPolished(`list`, `- 甲\n- 乙`, `甲好\n乙好`)).toBeNull()
    expect(acceptPolished(`list`, `- 甲\n- 乙`, `- 甲好`)).toBeNull()
    expect(acceptPolished(`quote`, `> 引文`, `> 新引文`)).toBe(`> 新引文`)
    expect(acceptPolished(`quote`, `> 引文`, `新引文`)).toBeNull()
  })

  it(`拒绝新增的图片、HTML、拆段、块级标记和扩展语法`, () => {
    const bad = [
      `改后\n\n![x](https://evil.example/p.png?q=1)`,
      `<script>alert(1)</script>改后`,
      `改后第一段\n\n改后第二段`,
      `# 新标题\n改后`,
      `- 变成列表了`,
      `> 变成引用了`,
      `改后 ==高亮==`,
      `改后 $x$`,
    ]
    for (const text of bad)
      expect(acceptPolished(`paragraph`, `原文一段`, text)).toBeNull()
    expect(acceptPolished(`list`, `- 甲\n- 乙`, `- 甲\n\n- 乙`)).toBeNull()
  })
})

describe(`acceptPolished 重新分段兜底`, () => {
  const original = `原文第一行\n原文第二行`

  it(`输出不能切成别的单元：标题、列表、引用、表格、分隔线、围栏`, () => {
    const bad = [
      `改后第一行\n# 标题`,
      `改后第一行\n- 列表`,
      `改后第一行\n> 引用`,
      `改后第一行\n1. 一\n2. 二`,
      `改后\n| a | b |\n|---|---|\n| 1 | 2 |`,
      `改后第一行\n---`,
      `改后第一行\n\`\`\``,
      `---\n改后第二行`,
      `---`,
      `***`,
    ]
    for (const text of bad)
      expect(acceptPolished(`paragraph`, original, text), text).toBeNull()
  })

  it(`正常的多行段落、含 C# 的句子、行内格式、单行段落照收`, () => {
    for (const text of [`改后第一行\n改后第二行`, `C# 是一门语言\n改后第二行`, `改后 **粗** 和 \`code\` 第二行\n第三行`]) {
      expect(acceptPolished(`paragraph`, original, text), text).toBe(text)
    }
    expect(acceptPolished(`paragraph`, `原文`, `改后一行`)).toBe(`改后一行`)
  })
})

describe(`acceptPolished 列表与引用逐行比对`, () => {
  it(`列表：缩进、标记类别、任务框必须照旧，条目正文不能是块级标记`, () => {
    const original = `- 甲\n- 乙`
    const bad = [
      `- 甲好\n  - 嵌套`,
      `1. 甲好\n2. 乙好`,
      `- 甲好\n- # 标题`,
      `- 甲好\n- \`\`\``,
      `- 甲好\n- > 引用`,
      `- 甲好\n- 1. 有序`,
      ` - 甲好\n - 乙好`,
    ]
    for (const text of bad)
      expect(acceptPolished(`list`, original, text), text).toBeNull()
    expect(acceptPolished(`list`, `- [ ] 甲`, `- 甲好`)).toBeNull()
    expect(acceptPolished(`list`, `- 甲`, `- [ ] 甲好`)).toBeNull()
    expect(acceptPolished(`list`, `- [ ] 甲`, `- [x] 甲好`)).toBeNull()
    expect(acceptPolished(`list`, `- [ ] 甲`, `- [ ]`)).toBeNull()
  })

  it(`列表：任务框、有序列表、一格缩进、无序标记互换照收`, () => {
    expect(acceptPolished(`list`, `- [ ] 甲\n- [x] 乙`, `- [ ] 甲好\n- [x] 乙好`)).toBe(`- [ ] 甲好\n- [x] 乙好`)
    expect(acceptPolished(`list`, `1. 甲\n2. 乙`, `1. 甲好\n2. 乙好`)).toBe(`1. 甲好\n2. 乙好`)
    expect(acceptPolished(`list`, ` - 甲\n - 乙`, ` - 甲好\n - 乙好`)).toBe(` - 甲好\n - 乙好`)
    expect(acceptPolished(`list`, `- 甲\n- 乙`, `* 甲好\n* 乙好`)).toBe(`* 甲好\n* 乙好`)
  })

  it(`引用：> 层数必须照旧，正文不能是块级标记`, () => {
    expect(acceptPolished(`quote`, `> 甲\n> 乙`, `>> 甲好\n>> 乙好`)).toBeNull()
    expect(acceptPolished(`quote`, `>> 甲\n>> 乙`, `> 甲好\n> 乙好`)).toBeNull()
    expect(acceptPolished(`quote`, `> 甲\n> 乙`, `> 甲好\n> \`\`\``)).toBeNull()
    expect(acceptPolished(`quote`, `> 甲\n> 乙`, `> 甲好\n> - 条目`)).toBeNull()
    expect(acceptPolished(`quote`, `> 甲\n> 乙`, `> 甲好\n> # 标题`)).toBeNull()
    expect(acceptPolished(`quote`, `> 甲\n> 乙`, `> 甲好\n> 1. 条目`)).toBeNull()
    expect(acceptPolished(`quote`, `> 甲\n> 乙`, `> 甲好\n> 乙好`)).toBe(`> 甲好\n> 乙好`)
  })
})

describe(`acceptRewritten`, () => {
  it(`段落：变了就收，没变算 unchanged，不合格算 rejected`, () => {
    expect(acceptRewritten(unit(`paragraph`, `原文。`), `新文。`)).toEqual({ kind: `changed`, text: `新文。` })
    expect(acceptRewritten(unit(`paragraph`, `原文。`), `  原文。 `)).toEqual({ kind: `unchanged` })
    expect(acceptRewritten(unit(`paragraph`, `原文。`), `改后\n\n第二段`)).toEqual({ kind: `rejected` })
  })

  it(`标题：级数不变才收；模型漏了 # 就补回原来的级数`, () => {
    expect(acceptRewritten(unit(`heading`, `## 小节`, 2), `## 新小节`)).toEqual({ kind: `changed`, text: `## 新小节` })
    expect(acceptRewritten(unit(`heading`, `## 小节`, 2), `新小节`)).toEqual({ kind: `changed`, text: `## 新小节` })
    expect(acceptRewritten(unit(`heading`, `# 标题`, 1), `# 新标题`)).toEqual({ kind: `changed`, text: `# 新标题` })
    expect(acceptRewritten(unit(`heading`, `## 小节`, 2), `### 新小节`)).toEqual({ kind: `rejected` })
    expect(acceptRewritten(unit(`heading`, `## 小节`, 2), `小节`)).toEqual({ kind: `unchanged` })
  })

  it(`标题：多行、风险标记、别的块级标记都不收`, () => {
    expect(acceptRewritten(unit(`heading`, `## 小节`, 2), `## 新\n多一行`)).toEqual({ kind: `rejected` })
    expect(acceptRewritten(unit(`heading`, `## 小节`, 2), `## 看[链接](https://x.com)`)).toEqual({ kind: `rejected` })
    expect(acceptRewritten(unit(`heading`, `## 小节`, 2), `- 列表`)).toEqual({ kind: `rejected` })
  })

  it(`标题：补 # 时输出以 # 开头但不是标题写法，一律不收`, () => {
    for (const text of [`##新小节`, `##`, `#`, `#标题`])
      expect(acceptRewritten(unit(`heading`, `## 小节`, 2), text), text).toEqual({ kind: `rejected` })
  })

  it(`标题：末尾闭合的 # 先去掉再比较和拼接`, () => {
    expect(acceptRewritten(unit(`heading`, `## 小节`, 2), `## 小节 ##`)).toEqual({ kind: `unchanged` })
    expect(acceptRewritten(unit(`heading`, `## 小节 ##`, 2), `## 小节`)).toEqual({ kind: `unchanged` })
    expect(acceptRewritten(unit(`heading`, `## 小节`, 2), `## 新小节 ##`)).toEqual({ kind: `changed`, text: `## 新小节` })
    expect(acceptRewritten(unit(`heading`, `## 小节`, 2), `## ##`)).toEqual({ kind: `rejected` })
    expect(acceptRewritten(unit(`heading`, `## C#`, 2), `## C# 入门`)).toEqual({ kind: `changed`, text: `## C# 入门` })
  })

  it(`换行：\\r\\n 和 \\n 视为一样`, () => {
    expect(acceptRewritten(unit(`paragraph`, `甲\n乙`), `甲\r\n乙`)).toEqual({ kind: `unchanged` })
    expect(acceptRewritten(unit(`paragraph`, `甲\r\n乙`), `甲\n乙`)).toEqual({ kind: `unchanged` })
    expect(acceptRewritten(unit(`paragraph`, `甲\r\n乙`), `甲好\r\n乙`)).toEqual({ kind: `changed`, text: `甲好\n乙` })
  })
})
