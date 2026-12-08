import { describe, expect, it } from 'vitest'
import { acceptWholeChunk } from '@/utils/ai/whole-accept'

/** 选区从文章开头开始，且范围内没有任何一级标题：必须补出标题 */
const first = { first: true, requireTitle: true }
/** 第一块，但用户已经有标题（哪怕被遮罩了）：不要求补标题 */
const lead = { first: true, requireTitle: false }
const middle = { first: false, requireTitle: false }

const INPUT = `第一段原文。\n\n[[KEEP-1]]\n\n第二段原文。\n\n[[KEEP-2]]\n\n结尾。`

describe(`acceptWholeChunk 接受`, () => {
  it(`第一块补出一级标题：接受，原样返回校验后的文本`, () => {
    const output = `# 新拟的标题\n\n改写后的第一段。\n\n[[KEEP-1]]\n\n改写后的第二段。\n\n[[KEEP-2]]\n\n改写后的结尾。`
    expect(acceptWholeChunk(INPUT, output, first)).toEqual({ ok: true, text: output })
  })

  it(`占位符可以调整位置`, () => {
    const output = `# 标题\n\n[[KEEP-2]]\n\n先讲这个。\n\n[[KEEP-1]]\n\n再讲那个。`
    expect(acceptWholeChunk(INPUT, output, first)).toEqual({ ok: true, text: output })
  })

  it(`非第一块：没有一级标题，接受二级标题`, () => {
    const output = `## 小节\n\n改写后的内容。\n\n[[KEEP-1]]\n\n更多内容。\n\n[[KEEP-2]]`
    expect(acceptWholeChunk(INPUT, output, middle)).toEqual({ ok: true, text: output })
  })

  it(`两端的空白被去掉`, () => {
    expect(acceptWholeChunk(`原文。`, `\n\n改写。\n\n`, middle)).toEqual({ ok: true, text: `改写。` })
  })

  it(`外层被一对代码围栏整个包住：剥掉`, () => {
    expect(acceptWholeChunk(`原文。`, `\`\`\`markdown\n# 标题\n\n改写。\n\`\`\``, first)).toEqual({ ok: true, text: `# 标题\n\n改写。` })
    expect(acceptWholeChunk(`原文。`, `\`\`\`\n改写。\n\`\`\`\n`, middle)).toEqual({ ok: true, text: `改写。` })
    expect(acceptWholeChunk(`原文。`, `~~~md\n改写。\n~~~`, middle)).toEqual({ ok: true, text: `改写。` })
  })

  it(`正文里的围栏不剥：只是开头有围栏、或围栏在中间`, () => {
    const inside = `改写。\n\n\`\`\`\n某段代码\n\`\`\`\n\n结尾。`
    expect(acceptWholeChunk(`原文。`, inside, middle)).toEqual({ ok: true, text: inside })
    const startsWith = `\`\`\`\n某段代码\n\`\`\`\n\n改写后的结尾。`
    expect(acceptWholeChunk(`原文。`, startsWith, middle)).toEqual({ ok: true, text: startsWith })
  })

  it(`外层围栏里面还有带语言的围栏：整体剥掉外层，里面的保留`, () => {
    const output = `\`\`\`markdown\n改写。\n\n\`\`\`js\nlet a\n\`\`\`\n\n结尾。\n\`\`\``
    expect(acceptWholeChunk(`原文。`, output, middle)).toEqual({ ok: true, text: `改写。\n\n\`\`\`js\nlet a\n\`\`\`\n\n结尾。` })
  })

  it(`输入不到 100 字时，输出再短也不算被截断`, () => {
    expect(acceptWholeChunk(`很短的一段原文，不到一百字。`, `短。`, middle)).toEqual({ ok: true, text: `短。` })
  })

  it(`价格 $ 和半角波浪线范围：先换成全角再接受，返回的是消毒后的文本`, () => {
    expect(acceptWholeChunk(`原文。`, `# 标题\n\n价格 $5 到 $10，大约 5~10 分钟。`, first)).toEqual({ ok: true, text: `# 标题\n\n价格 ＄5 到 ＄10，大约 5～10 分钟。` })
  })

  it(`成对的 ~~ 删除线不动；占位符行不动`, () => {
    const output = `# 标题\n\n~~删除线~~ 和 5~10。\n\n[[KEEP-1]]\n\n[[KEEP-2]]`
    expect(acceptWholeChunk(INPUT, output, first)).toEqual({ ok: true, text: `# 标题\n\n~~删除线~~ 和 5～10。\n\n[[KEEP-1]]\n\n[[KEEP-2]]` })
  })

  it(`消毒后其余风险标记照样拒收（$ 和别的风险写在一起）`, () => {
    expect(acceptWholeChunk(`原文。`, `# 标题\n\n价格 $5，见[官网](https://example.com)。`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(`原文。`, `# 标题\n\n价格 $5，路径 C:\\Users。`, first)).toEqual({ ok: false })
  })

  it(`成对的围栏代码块（正文中间或开头）：按现有规则照常接受，不做拦截`, () => {
    const output = `# 标题\n\n\`\`\`js\nlet a\n\`\`\`\n\n结尾。`
    expect(acceptWholeChunk(`原文。`, output, first)).toEqual({ ok: true, text: output })
  })

  it(`价格、范围、emoji：纯文字里的常见写法`, () => {
    const output = `# 标题\n\n早上喝一杯，精神一整天 ☕️，大约 5 到 10 分钟就够了。\n\n- 第一条\n- 第二条\n\n> 一句引用 **加粗** *斜体*`
    expect(acceptWholeChunk(`原文。`, output, first).ok).toBe(true)
  })

  it(`第一块、原文已有一级标题（requireTitle 为假）：输出有没有标题都行，但不能多出来`, () => {
    const input = `# 原标题\n\n正文。`
    expect(acceptWholeChunk(input, `# 优化后的标题\n\n新正文。`, lead).ok).toBe(true)
    expect(acceptWholeChunk(input, `新正文。`, lead).ok).toBe(true)
    expect(acceptWholeChunk(input, `# 一\n\n# 二\n\n新正文。`, lead)).toEqual({ ok: false })
  })

  it(`标题被遮罩（输入里看不到一级标题）：模型再补一个就拒收`, () => {
    expect(acceptWholeChunk(`[[KEEP-1]]\n\n正文。`, `# 又补了一个\n\n[[KEEP-1]]\n\n新正文。`, lead)).toEqual({ ok: false })
    expect(acceptWholeChunk(`[[KEEP-1]]\n\n正文。`, `[[KEEP-1]]\n\n新正文。`, lead).ok).toBe(true)
  })

  it(`原文中间块本来就有一级标题：输出的一级标题个数不超过输入`, () => {
    const input = `# 第二部分\n\n正文。`
    expect(acceptWholeChunk(input, `# 第二部分改写\n\n新正文。`, middle).ok).toBe(true)
    expect(acceptWholeChunk(input, `# 一\n\n# 二\n\n新正文。`, middle)).toEqual({ ok: false })
  })
})

describe(`acceptWholeChunk：requireTitle`, () => {
  it(`第一个非空、非占位符的行必须是一级标题；前言行拒收`, () => {
    expect(acceptWholeChunk(`原文。`, `# 标题\n\n改写。`, first).ok).toBe(true)
    expect(acceptWholeChunk(`原文。`, `前言一句。\n\n# 标题\n\n改写。`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(`原文。`, `## 二级标题打头\n\n# 标题\n\n改写。`, first)).toEqual({ ok: false })
  })

  it(`标题前面可以有占位符行`, () => {
    const output = `[[KEEP-1]]\n\n# 标题\n\n改写。\n\n[[KEEP-2]]`
    expect(acceptWholeChunk(INPUT, output, first)).toEqual({ ok: true, text: output })
  })

  it(`一级标题的行数不超过 max(1, 输入里的行数)`, () => {
    expect(acceptWholeChunk(`原文。`, `# 一\n\n改写。\n\n# 二\n\n还有。`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(`# 甲\n\n原文。\n\n# 乙\n\n原文。`, `# 一\n\n改写。\n\n# 二\n\n还有。`, first).ok).toBe(true)
    expect(acceptWholeChunk(`# 甲\n\n原文。\n\n# 乙\n\n原文。`, `# 一\n\n改写。\n\n# 二\n\n还有。\n\n# 三\n\n更多。`, first)).toEqual({ ok: false })
  })

  it(`requireTitle 为假时不要求标题，输出不能凭空多出一级标题`, () => {
    expect(acceptWholeChunk(`原文。`, `没有标题的改写。`, lead).ok).toBe(true)
    expect(acceptWholeChunk(`原文。`, `# 凭空多出来\n\n改写。`, lead)).toEqual({ ok: false })
  })

  it(`first 为假时不要求补标题（requireTitle 只对第一块生效）`, () => {
    expect(acceptWholeChunk(`原文。`, `没有标题的改写。`, { first: false, requireTitle: true }).ok).toBe(true)
    expect(acceptWholeChunk(`原文。`, `# 凭空多出来\n\n改写。`, { first: false, requireTitle: true })).toEqual({ ok: false })
  })

  it(`围栏里的 # 注释行不算一级标题`, () => {
    const code = `改写。\n\n\`\`\`py\n# 一行注释\nx = 1\n\`\`\`\n\n结尾。`
    expect(acceptWholeChunk(`原文。`, code, middle)).toEqual({ ok: true, text: code })
    // 标题要求也不会被围栏里的行满足
    expect(acceptWholeChunk(`原文。`, `\`\`\`py\n# 一行注释\n\`\`\`\n\n改写。`, first)).toEqual({ ok: false })
  })
})

describe(`acceptWholeChunk：占位符前缀与围栏`, () => {
  const input = `见 [[KEEP-1]] 字面量。\n\n[[KEEP-x7-1]]\n\n正文。`
  const options = { ...middle, prefix: `KEEP-x7` }

  it(`换了前缀：新前缀的占位符按规则校验，字面量当普通文字`, () => {
    const output = `改写 [[KEEP-1]] 字面量。\n\n[[KEEP-x7-1]]\n\n新正文。`
    expect(acceptWholeChunk(input, output, options)).toEqual({ ok: true, text: output })
    expect(acceptWholeChunk(input, `改写。\n\n新正文。`, options)).toEqual({ ok: false })
    expect(acceptWholeChunk(input, `[[KEEP-x7-1]]\n\n[[KEEP-x7-1]]`, options)).toEqual({ ok: false })
    expect(acceptWholeChunk(input, `[[KEEP-x7-1]] 同一行\n\n新正文。`, options)).toEqual({ ok: false })
    expect(acceptWholeChunk(input, `[[KEEP-x7-1]]\n\n[[KEEP-x7-2]]`, options)).toEqual({ ok: false })
  })

  it(`残缺的占位符（空格、小写）拒收`, () => {
    expect(acceptWholeChunk(INPUT, `# 标题\n\n[[ KEEP-1]]\n\n[[KEEP-1]]\n\n[[KEEP-2]]`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(INPUT, `# 标题\n\n[[KEEP-1]]\n\n[[KEEP-2]]\n\n[[keep`, first)).toEqual({ ok: false })
  })

  it(`围栏里的占位符拒收`, () => {
    expect(acceptWholeChunk(INPUT, `改写。\n\n\`\`\`js\n[[KEEP-1]]\n\`\`\`\n\n[[KEEP-2]]`, middle)).toEqual({ ok: false })
  })

  it(`外层围栏：无说明文字时，里面完全没有围栏行才剥`, () => {
    expect(acceptWholeChunk(`原文。`, `\`\`\`\n改写。\n\`\`\``, middle)).toEqual({ ok: true, text: `改写。` })
    const two = `\`\`\`\nA\n\`\`\`\n\n中间文字。\n\n\`\`\`\nB\n\`\`\``
    expect(acceptWholeChunk(`原文。`, two, middle)).toEqual({ ok: true, text: two })
  })

  it(`外层围栏：有说明文字时只认 markdown、md、text`, () => {
    expect(acceptWholeChunk(`原文。`, `\`\`\`text\n改写。\n\`\`\``, middle)).toEqual({ ok: true, text: `改写。` })
    expect(acceptWholeChunk(`原文。`, `\`\`\`MD\n改写。\n\`\`\``, middle)).toEqual({ ok: true, text: `改写。` })
    const js = `\`\`\`js\nlet a = 1\n\`\`\``
    expect(acceptWholeChunk(`原文。`, js, middle)).toEqual({ ok: true, text: js })
  })

  it(`消毒跳过行内代码和围栏代码：里面的 $、半角 ~ 不会被换掉，于是整块因风险标记拒收`, () => {
    expect(acceptWholeChunk(`原文。`, `用 \`$HOME\` 变量。`, middle)).toEqual({ ok: false })
    expect(acceptWholeChunk(`原文。`, `范围写成 \`a~b\`。`, middle)).toEqual({ ok: false })
    expect(acceptWholeChunk(`原文。`, `改写。\n\n\`\`\`sh\necho $HOME\n\`\`\``, middle)).toEqual({ ok: false })
  })

  it(`行内代码以外的 $ 照常消毒`, () => {
    expect(acceptWholeChunk(`原文。`, `价格 $5，代码 \`x = 1\`。`, middle)).toEqual({ ok: true, text: `价格 ＄5，代码 \`x = 1\`。` })
  })
})

describe(`acceptWholeChunk 拒收`, () => {
  it(`空输出、只剩围栏`, () => {
    expect(acceptWholeChunk(INPUT, ``, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(INPUT, `  \n\n `, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(`原文。`, `\`\`\`\n\`\`\``, middle)).toEqual({ ok: false })
    expect(acceptWholeChunk(`原文。`, `\`\`\`markdown\n\n\`\`\``, middle)).toEqual({ ok: false })
  })

  it(`占位符缺失`, () => {
    const output = `# 标题\n\n改写。\n\n[[KEEP-1]]\n\n结尾。`
    expect(acceptWholeChunk(INPUT, output, first)).toEqual({ ok: false })
  })

  it(`占位符重复`, () => {
    const output = `# 标题\n\n[[KEEP-1]]\n\n改写。\n\n[[KEEP-1]]\n\n[[KEEP-2]]`
    expect(acceptWholeChunk(INPUT, output, first)).toEqual({ ok: false })
  })

  it(`占位符出现在行内（嵌在句子里、同一行有别的字）`, () => {
    expect(acceptWholeChunk(INPUT, `# 标题\n\n如图 [[KEEP-1]] 所示。\n\n[[KEEP-2]]`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(INPUT, `# 标题\n\n[[KEEP-1]] 后面跟着字\n\n[[KEEP-2]]`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(INPUT, `# 标题\n\n- [[KEEP-1]]\n\n[[KEEP-2]]`, first)).toEqual({ ok: false })
  })

  it(`输出里多出输入没有的占位符`, () => {
    expect(acceptWholeChunk(INPUT, `# 标题\n\n[[KEEP-1]]\n\n[[KEEP-2]]\n\n[[KEEP-3]]`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(`没有占位符的原文。`, `# 标题\n\n改写。\n\n[[KEEP-1]]`, first)).toEqual({ ok: false })
  })

  it(`占位符被改坏（编号写法变了、大小写、多出残片）`, () => {
    expect(acceptWholeChunk(INPUT, `# 标题\n\n[[keep-1]]\n\n[[KEEP-2]]`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(INPUT, `# 标题\n\n[[KEEP 1]]\n\n[[KEEP-2]]`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(INPUT, `# 标题\n\n[[KEEP-1]]\n\n[[KEEP-2]]\n\n[[KEEP-`, first)).toEqual({ ok: false })
  })

  it(`占位符行两侧带空格是容忍的`, () => {
    expect(acceptWholeChunk(INPUT, `# 标题\n\n  [[KEEP-1]]  \n\n[[KEEP-2]]\n\n结尾。`, first).ok).toBe(true)
  })

  it(`含风险标记：链接、图片、HTML、==、++、反斜杠、容器`, () => {
    const cases = [
      `[官网](https://example.com)`,
      `![图](a.png)`,
      `<div>块</div>`,
      `==高亮==`,
      `a == b`,
      `C++ 入门`,
      `a\\b`,
      `路径 C:\\Users`,
      `:::tip\n提示\n:::`,
    ]
    for (const body of cases)
      expect(acceptWholeChunk(`原文。`, `# 标题\n\n${body}`, first), body).toEqual({ ok: false })
  })

  it(`风险标记藏在占位符行以外才算：占位符行本身不触发`, () => {
    expect(acceptWholeChunk(INPUT, `# 标题\n\n[[KEEP-1]]\n\n[[KEEP-2]]`, first).ok).toBe(true)
  })

  it(`被截断：输入不少于 100 字，输出短于 30%`, () => {
    const input = `原文。`.repeat(50)
    expect(acceptWholeChunk(input, `短`.repeat(Math.floor(input.length * 0.3) - 1), middle)).toEqual({ ok: false })
    expect(acceptWholeChunk(input, `短`.repeat(Math.ceil(input.length * 0.3)), middle).ok).toBe(true)
  })

  it(`输出超过 20000 字`, () => {
    expect(acceptWholeChunk(`原文。`, `长`.repeat(20001), middle)).toEqual({ ok: false })
    expect(acceptWholeChunk(`原文。`, `长`.repeat(20000), middle).ok).toBe(true)
  })

  it(`第一块缺一级标题`, () => {
    expect(acceptWholeChunk(`原文。`, `没有标题的改写。`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(`原文。`, `## 只有二级标题\n\n改写。`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(`原文。`, `#没有空格不算标题\n\n改写。`, first)).toEqual({ ok: false })
  })

  it(`非第一块出现一级标题`, () => {
    expect(acceptWholeChunk(`原文。`, `# 模型把中间部分当成了全文\n\n改写。`, middle)).toEqual({ ok: false })
  })

  it(`开头有围栏却没有结尾（被截断）：拒收，不留残余围栏`, () => {
    expect(acceptWholeChunk(`原文。`, `\`\`\`markdown\n# 标题\n\n改写。`, first)).toEqual({ ok: false })
    expect(acceptWholeChunk(`原文。`, `\`\`\`\n改写。`, middle)).toEqual({ ok: false })
    expect(acceptWholeChunk(`原文。`, `~~~md\n改写。`, middle)).toEqual({ ok: false })
  })

  it(`正文中间的围栏没有闭合：拒收`, () => {
    expect(acceptWholeChunk(`原文。`, `改写。\n\n\`\`\`js\nlet a\n\n结尾。`, middle)).toEqual({ ok: false })
  })

  it(`外层围栏里有没闭合的内层围栏：拒收`, () => {
    expect(acceptWholeChunk(`原文。`, `\`\`\`markdown\n改写。\n\n\`\`\`js\nlet a\n\`\`\``, middle)).toEqual({ ok: false })
  })
})
