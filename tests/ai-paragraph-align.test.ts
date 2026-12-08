import type { AlignRow } from '@/utils/ai/paragraph-align'
import { describe, expect, it } from 'vitest'
import { alignParagraphs } from '@/utils/ai/paragraph-align'

const compact = (text: string) => text.replace(/[\s*_`~]+/g, ``)

// 确定性伪随机，保证用例每次跑出同样的样本
function makeRng(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function randomText(rng: () => number, length: number, pool = 400) {
  let out = ``
  for (let i = 0; i < length; i++)
    out += String.fromCharCode(0x4E00 + Math.floor(rng() * pool))
  return out
}

/** 每个原文段、每个改后段恰好出现一次：范围按序不重叠，且文字总量对得上。 */
function expectCoverage(original: string, revised: string, rows: AlignRow[]) {
  let originalChars = 0
  let revisedChars = 0
  let lastOriginalTo = 0
  let lastRevisedTo = 0
  for (const row of rows) {
    expect(original.slice(row.originalFrom, row.originalTo)).toBe(row.original)
    expect(revised.slice(row.revisedFrom, row.revisedTo)).toBe(row.revised)
    expect(row.originalFrom).toBeGreaterThanOrEqual(lastOriginalTo)
    expect(row.revisedFrom).toBeGreaterThanOrEqual(lastRevisedTo)
    lastOriginalTo = row.originalTo
    lastRevisedTo = row.revisedTo
    originalChars += compact(row.original).length
    revisedChars += compact(row.revised).length
    if (row.kind === `added`)
      expect(row.original).toBe(``)
    if (row.kind === `removed`)
      expect(row.revised).toBe(``)
    if (row.kind === `same`)
      expect(compact(row.original)).toBe(compact(row.revised))
  }
  expect(originalChars).toBe(compact(original).length)
  expect(revisedChars).toBe(compact(revised).length)
  expect(rows.map(row => row.key)).toEqual(rows.map((_, index) => `r${index}`))
}

describe(`alignParagraphs 精确匹配`, () => {
  it(`完全相同：每段一行 same / exact，键按顺序编号`, () => {
    const text = `第一段内容。\n\n第二段内容。\n\n第三段内容。`
    const rows = alignParagraphs(text, text)
    expect(rows.map(row => row.kind)).toEqual([`same`, `same`, `same`])
    expect(rows.map(row => row.confidence)).toEqual([`exact`, `exact`, `exact`])
    expect(rows.map(row => row.key)).toEqual([`r0`, `r1`, `r2`])
    expect(rows[1]).toMatchObject({ original: `第二段内容。`, revised: `第二段内容。`, originalFrom: 8, revisedFrom: 8 })
    expectCoverage(text, text, rows)
  })

  it(`只差空白与 Markdown 标记：仍按规整文字配对（exact），但文字不全等就是 changed；全等才是 same`, () => {
    const original = `**重点**内容在这里\n\n\n\n普通段落`
    const revised = `重点内容 在这里\n\n普通段落`
    const rows = alignParagraphs(original, revised)
    expect(rows.map(row => `${row.kind}/${row.confidence}`)).toEqual([`changed/exact`, `same/exact`])
    expect(rows[0].original).toBe(`**重点**内容在这里`)
    expect(rows[0].revised).toBe(`重点内容 在这里`)
    expectCoverage(original, revised, rows)
  })

  it(`只改了 Markdown 标记的段不能判成未改动：标题降成正文、去掉加粗、列表压成一段`, () => {
    const cases: Array<[string, string]> = [
      [`## 小节标题文字`, `小节标题文字`],
      [`这是一段**加粗**的话`, `这是一段加粗的话`],
      [`- 第一项内容\n- 第二项内容\n- 第三项内容`, `第一项内容 第二项内容 第三项内容`],
      [`> 引用的一句话`, `引用的一句话`],
    ]
    for (const [original, revised] of cases) {
      const text = `前面保持不变的一段话。\n\n${original}\n\n后面保持不变的一段话。`
      const next = `前面保持不变的一段话。\n\n${revised}\n\n后面保持不变的一段话。`
      const rows = alignParagraphs(text, next)
      expect(rows.map(row => `${row.kind}/${row.confidence}`)).toEqual([`same/exact`, `changed/exact`, `same/exact`])
      expect(rows[1]).toMatchObject({ original, revised })
      expectCoverage(text, next, rows)
    }
  })

  it(`两边文字（各自去掉首尾空白后）全等才是 same，缩进与段间空行的差别不算`, () => {
    const rows = alignParagraphs(`  甲段内容在这里  \n\n\n乙段内容在这里`, `甲段内容在这里\n\n乙段内容在这里`)
    expect(rows.map(row => row.kind)).toEqual([`same`, `same`])
  })

  it(`含只有空白的行也视为空行`, () => {
    const text = `甲段文字内容\n   \t\n乙段文字内容`
    expect(alignParagraphs(text, text).map(row => row.original)).toEqual([`甲段文字内容`, `乙段文字内容`])
  })

  it(`标题行单独成段，即使与正文没有空行隔开`, () => {
    const text = `# 标题文字\n正文第一段\n\n## 小节\n正文第二段\n连着的第二行\n\n#标签不是标题`
    const rows = alignParagraphs(text, text)
    expect(rows.map(row => row.original)).toEqual([
      `# 标题文字`,
      `正文第一段`,
      `## 小节`,
      `正文第二段\n连着的第二行`,
      `#标签不是标题`,
    ])
    expectCoverage(text, text, rows)
  })
})

describe(`alignParagraphs 相似匹配`, () => {
  it(`改写后的段落按相似度配成 changed / high`, () => {
    const original = `今天天气很好，我们一起去公园里散步，路上看到了很多盛开的花。\n\n晚上回到家里，我煮了一碗热腾腾的面条。`
    const revised = `今天天气不错，我们一起去公园散步，沿路看到许多盛开的花朵。\n\n晚上回到家，我煮了一碗热腾腾的面条，吃得很香。`
    const rows = alignParagraphs(original, revised)
    expect(rows.map(row => row.kind)).toEqual([`changed`, `changed`])
    expect(rows.map(row => row.confidence)).toEqual([`high`, `high`])
    expect(rows[0].original).toContain(`公园里散步`)
    expect(rows[0].revised).toContain(`沿路看到`)
    expectCoverage(original, revised, rows)
  })

  it(`精确段做锚点：中间被改写的段落夹在锚点之间配对`, () => {
    const original = `开头一段不变的话。\n\n我们在周末去了郊外的农场，采摘了新鲜的草莓和蓝莓。\n\n结尾一段不变的话。`
    const revised = `开头一段不变的话。\n\n周末我们去郊外的农场采摘，摘到了新鲜的草莓和蓝莓。\n\n结尾一段不变的话。`
    const rows = alignParagraphs(original, revised)
    expect(rows.map(row => `${row.kind}/${row.confidence}`)).toEqual([`same/exact`, `changed/high`, `same/exact`])
    expectCoverage(original, revised, rows)
  })

  it(`拆分：一个原文段对应连续几个改后段，合成一行`, () => {
    const first = `春天的早晨，湖面上飘着薄薄的雾气，岸边的柳树刚刚抽出嫩绿的新芽。`
    const second = `渔夫划着小船缓缓而来，网里装满了闪着银光的小鱼，他哼着轻快的调子。`
    const original = `${first}${second}`
    const revised = `${first}\n\n${second}`
    const rows = alignParagraphs(original, revised)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: `changed`, confidence: `high`, original })
    expect(rows[0].revised).toBe(revised)
    expect(rows[0].revisedFrom).toBe(0)
    expect(rows[0].revisedTo).toBe(revised.length)
    expectCoverage(original, revised, rows)
  })

  it(`合并：连续几个原文段对应一个改后段，原文保留中间的空行`, () => {
    const first = `春天的早晨，湖面上飘着薄薄的雾气，岸边的柳树刚刚抽出嫩绿的新芽。`
    const second = `渔夫划着小船缓缓而来，网里装满了闪着银光的小鱼，他哼着轻快的调子。`
    const original = `前言保持不变。\n\n${first}\n\n${second}\n\n后记保持不变。`
    const revised = `前言保持不变。\n\n${first}${second}\n\n后记保持不变。`
    const rows = alignParagraphs(original, revised)
    expect(rows.map(row => row.kind)).toEqual([`same`, `changed`, `same`])
    expect(rows[1].original).toBe(`${first}\n\n${second}`)
    expect(rows[1].revised).toBe(`${first}${second}`)
    expect(rows[1].confidence).toBe(`high`)
    expectCoverage(original, revised, rows)
  })
})

describe(`alignParagraphs 新增与删除`, () => {
  it(`新增段：original 为空，原文位置取前一个锚点的终点`, () => {
    const original = `前面这一段保持原样。\n\n后面这一段也保持原样。`
    const revised = `前面这一段保持原样。\n\n全新写入的一段毫不相干的内容ABC。\n\n后面这一段也保持原样。`
    const rows = alignParagraphs(original, revised)
    expect(rows.map(row => row.kind)).toEqual([`same`, `added`, `same`])
    const added = rows[1]
    expect(added).toMatchObject({ original: ``, confidence: `high` })
    expect(added.revised).toBe(`全新写入的一段毫不相干的内容ABC。`)
    expect(added.originalFrom).toBe(`前面这一段保持原样。`.length)
    expect(added.originalTo).toBe(added.originalFrom)
    expectCoverage(original, revised, rows)
  })

  it(`开头新增：原文位置为 0`, () => {
    const rows = alignParagraphs(`原有段落内容。`, `新增在开头的内容XYZ。\n\n原有段落内容。`)
    expect(rows.map(row => row.kind)).toEqual([`added`, `same`])
    expect(rows[0]).toMatchObject({ originalFrom: 0, originalTo: 0 })
  })

  it(`删除段：revised 为空，插入点取前一个改后段的终点`, () => {
    const original = `前面这一段保持原样。\n\n被整段删掉的内容QWERTY。\n\n后面这一段也保持原样。`
    const revised = `前面这一段保持原样。\n\n后面这一段也保持原样。`
    const rows = alignParagraphs(original, revised)
    expect(rows.map(row => row.kind)).toEqual([`same`, `removed`, `same`])
    const removed = rows[1]
    expect(removed).toMatchObject({ revised: ``, original: `被整段删掉的内容QWERTY。`, confidence: `high` })
    expect(removed.revisedFrom).toBe(`前面这一段保持原样。`.length)
    expect(removed.revisedTo).toBe(removed.revisedFrom)
    expectCoverage(original, revised, rows)
  })

  it(`开头删除：插入点为 0；连续删除每段一行`, () => {
    const original = `被删的第一段AAA。\n\n被删的第二段BBB。\n\n留下的段落内容。`
    const revised = `留下的段落内容。`
    const rows = alignParagraphs(original, revised)
    expect(rows.map(row => row.kind)).toEqual([`removed`, `removed`, `same`])
    expect(rows[0]).toMatchObject({ revisedFrom: 0, revisedTo: 0 })
    expect(rows[1]).toMatchObject({ revisedFrom: 0, revisedTo: 0 })
    expectCoverage(original, revised, rows)
  })

  it(`空输入：两边都空得到空数组，一边为空全部是 added 或 removed`, () => {
    expect(alignParagraphs(``, ``)).toEqual([])
    expect(alignParagraphs(`  \n\n `, ``)).toEqual([])
    const added = alignParagraphs(``, `甲甲甲甲\n\n乙乙乙乙`)
    expect(added.map(row => row.kind)).toEqual([`added`, `added`])
    expect(added.every(row => row.originalFrom === 0 && row.originalTo === 0)).toBe(true)
    const removed = alignParagraphs(`甲甲甲甲\n\n乙乙乙乙`, ``)
    expect(removed.map(row => row.kind)).toEqual([`removed`, `removed`])
    expect(removed.every(row => row.revisedFrom === 0 && row.revisedTo === 0)).toBe(true)
  })
})

describe(`alignParagraphs 兜底`, () => {
  it(`完全无关、两侧段数相同：按位置一一对应，changed / low`, () => {
    const original = `甲乙丙丁戊己庚辛壬癸\n\n子丑寅卯辰巳午未申酉`
    const revised = `ABCDEFGHIJKLMN\n\nOPQRSTUVWXYZ`
    const rows = alignParagraphs(original, revised)
    expect(rows.map(row => `${row.kind}/${row.confidence}`)).toEqual([`changed/low`, `changed/low`])
    expect(rows[0]).toMatchObject({ original: `甲乙丙丁戊己庚辛壬癸`, revised: `ABCDEFGHIJKLMN` })
    expect(rows[1]).toMatchObject({ original: `子丑寅卯辰巳午未申酉`, revised: `OPQRSTUVWXYZ` })
    expectCoverage(original, revised, rows)
  })

  it(`完全无关、段数不同：合成一行多对多，范围覆盖整组`, () => {
    const original = `甲乙丙丁戊己庚辛壬癸\n\n子丑寅卯辰巳午未申酉`
    const revised = `ABCDEFGHIJKLMN\n\nOPQRSTUVWXYZ\n\n1234567890`
    const rows = alignParagraphs(original, revised)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: `changed`, confidence: `low`, original, revised })
    expect(rows[0]).toMatchObject({ originalFrom: 0, originalTo: original.length, revisedFrom: 0, revisedTo: revised.length })
    expectCoverage(original, revised, rows)
  })

  it(`兜底只发生在锚点之间的空档里`, () => {
    const original = `锚点一的内容保持不变。\n\n甲乙丙丁戊己庚辛壬癸\n\n锚点二的内容保持不变。\n\n仅原文有的尾段内容。`
    const revised = `锚点一的内容保持不变。\n\nABCDEFGHIJKLMN\n\n锚点二的内容保持不变。`
    const rows = alignParagraphs(original, revised)
    expect(rows.map(row => `${row.kind}/${row.confidence}`)).toEqual([
      `same/exact`,
      `changed/low`,
      `same/exact`,
      `removed/high`,
    ])
    expect(rows[3].revisedFrom).toBe(revised.length)
    expectCoverage(original, revised, rows)
  })
})

describe(`alignParagraphs 不变式`, () => {
  it(`随机但确定的增删改拆合样本：每段恰好出现一次，范围按序`, () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = makeRng(seed)
      const paragraphs: string[] = []
      const count = 1 + Math.floor(rng() * 9)
      for (let i = 0; i < count; i++) {
        const heading = rng() < 0.15 ? `## ` : ``
        paragraphs.push(`${heading}${randomText(rng, 6 + Math.floor(rng() * 60), 120)}`)
      }
      const revisedParts: string[] = []
      for (const paragraph of paragraphs) {
        const roll = rng()
        if (roll < 0.2)
          continue
        if (roll < 0.4) {
          revisedParts.push(paragraph)
        }
        else if (roll < 0.6) {
          const half = Math.floor(paragraph.length / 2)
          revisedParts.push(paragraph.slice(0, half), paragraph.slice(half))
        }
        else if (roll < 0.8) {
          revisedParts.push(`${paragraph.slice(0, -3)}${randomText(rng, 5, 120)}`)
        }
        else {
          revisedParts.push(randomText(rng, 20, 120), paragraph)
        }
      }
      const gap = seed % 3 === 0 ? `\n` : `\n\n`
      const original = paragraphs.join(`\n\n`)
      const revised = revisedParts.join(gap)
      const rows = alignParagraphs(original, revised)
      expectCoverage(original, revised, rows)
    }
  })

  it(`行按改后文档顺序排列：removed 行紧跟在对应的改后段之后`, () => {
    const original = `甲段一致内容很长很长。\n\n乙段将被删除的内容QQQ。\n\n丙段一致内容也很长。\n\n丁段将被删除的内容WWW。`
    const revised = `甲段一致内容很长很长。\n\n丙段一致内容也很长。`
    const rows = alignParagraphs(original, revised)
    expect(rows.map(row => row.kind)).toEqual([`same`, `removed`, `same`, `removed`])
    expect(rows[1].revisedFrom).toBe(`甲段一致内容很长很长。`.length)
    expect(rows[3].revisedFrom).toBe(revised.length)
    expectCoverage(original, revised, rows)
  })
})

describe(`alignParagraphs 性能`, () => {
  it(`200 段 × 200 段（每段 100~300 字、大幅改写）在宽松上限内完成`, () => {
    const rng = makeRng(2026)
    const originals: string[] = []
    const revisions: string[] = []
    for (let i = 0; i < 200; i++) {
      const paragraph = randomText(rng, 100 + Math.floor(rng() * 200), 700)
      originals.push(paragraph)
      const chars = Array.from(paragraph)
      for (let k = 0; k < chars.length; k++) {
        if (rng() < 0.3)
          chars[k] = String.fromCharCode(0x4E00 + Math.floor(rng() * 700))
      }
      revisions.push(chars.join(``))
    }
    const original = originals.join(`\n\n`)
    const revised = revisions.join(`\n\n`)
    const started = performance.now()
    const rows = alignParagraphs(original, revised)
    const elapsed = performance.now() - started
    expect(elapsed).toBeLessThan(500)
    expect(rows.filter(row => row.kind === `changed`).length).toBeGreaterThan(150)
    expectCoverage(original, revised, rows)
  })
})

describe(`alignParagraphs 性能（上限 600 段）`, () => {
  it(`600 段 × 600 段（每段 100~300 字、大幅改写）仍走相似度配对，宽松上限内完成`, () => {
    const rng = makeRng(600)
    const originals: string[] = []
    const revisions: string[] = []
    for (let i = 0; i < 600; i++) {
      const paragraph = randomText(rng, 100 + Math.floor(rng() * 200), 700)
      originals.push(paragraph)
      revisions.push(Array.from(paragraph).map(char => (rng() < 0.3 ? String.fromCharCode(0x4E00 + Math.floor(rng() * 700)) : char)).join(``))
    }
    const original = originals.join(`\n\n`)
    const revised = revisions.join(`\n\n`)
    const started = performance.now()
    const rows = alignParagraphs(original, revised)
    const elapsed = performance.now() - started
    expect(elapsed).toBeLessThan(300)
    expect(rows.filter(row => row.confidence === `high`).length).toBeGreaterThan(500)
    expectCoverage(original, revised, rows)
  })
})

describe(`alignParagraphs 大文章保护`, () => {
  function bigSample(count: number, revisedCount: number, exactEvery: number) {
    const rng = makeRng(77)
    const originals: string[] = []
    const revisions: string[] = []
    for (let i = 0; i < count; i++)
      originals.push(randomText(rng, 80 + Math.floor(rng() * 120), 700))
    for (let i = 0; i < revisedCount; i++) {
      const source = originals[i % count]
      if (exactEvery > 0 && i % exactEvery === 0) {
        revisions.push(source)
        continue
      }
      const chars = Array.from(source)
      for (let k = 0; k < chars.length; k++) {
        if (rng() < 0.3)
          chars[k] = String.fromCharCode(0x4E00 + Math.floor(rng() * 700))
      }
      revisions.push(chars.join(``))
    }
    return { original: originals.join(`\n\n`), revised: revisions.join(`\n\n`) }
  }

  it(`1500 段 × 1500 段：不做相似度动态规划，宽松上限内完成，不变式成立，精确段仍按序配对`, () => {
    const { original, revised } = bigSample(1500, 1500, 5)
    const started = performance.now()
    const rows = alignParagraphs(original, revised)
    const elapsed = performance.now() - started
    expect(elapsed).toBeLessThan(300)
    expectCoverage(original, revised, rows)
    expect(rows.filter(row => row.kind === `same`)).toHaveLength(300)
    expect(rows.filter(row => row.kind === `same`).every(row => row.confidence === `exact`)).toBe(true)
    const changed = rows.filter(row => row.kind === `changed`)
    expect(changed).toHaveLength(1200)
    expect(changed.every(row => row.confidence === `low`)).toBe(true)
  })

  it(`1500 段 × 1500 段、没有任何精确段（整篇大改）：同样很快，全部按位置对应`, () => {
    const { original, revised } = bigSample(1500, 1500, 0)
    const started = performance.now()
    const rows = alignParagraphs(original, revised)
    const elapsed = performance.now() - started
    expect(elapsed).toBeLessThan(300)
    expectCoverage(original, revised, rows)
    expect(rows).toHaveLength(1500)
    expect(rows.every(row => row.kind === `changed` && row.confidence === `low`)).toBe(true)
  })

  it(`段数不同：多出来的原文段是 removed，多出来的改后段是 added，都按位置落点`, () => {
    const more = bigSample(1500, 1400, 4)
    const rowsLess = alignParagraphs(more.original, more.revised)
    expectCoverage(more.original, more.revised, rowsLess)
    expect(rowsLess.some(row => row.kind === `removed`)).toBe(true)

    const fewer = bigSample(1400, 1500, 4)
    const rowsMore = alignParagraphs(fewer.original, fewer.revised)
    expectCoverage(fewer.original, fewer.revised, rowsMore)
    expect(rowsMore.some(row => row.kind === `added`)).toBe(true)
  })

  it(`不超过 600 段时仍走相似度配对（high），超过后才退化`, () => {
    const make = (count: number) => {
      const original: string[] = []
      const revised: string[] = []
      for (let i = 0; i < count; i++) {
        const base = `第${i}段的内容是这样写的，大家都很熟悉这一段。`
        original.push(base)
        revised.push(base.replace(`写的`, `编的`))
      }
      return { original: original.join(`\n\n`), revised: revised.join(`\n\n`) }
    }
    const small = make(600)
    expect(alignParagraphs(small.original, small.revised).every(row => row.confidence === `high`)).toBe(true)
    const large = make(601)
    const rows = alignParagraphs(large.original, large.revised)
    expect(rows.every(row => row.kind === `changed` && row.confidence === `low`)).toBe(true)
    expectCoverage(large.original, large.revised, rows)
  })
})

describe(`引用块里的段落`, () => {
  it(`引用块内部只剩 > 的行当作空行，不把整个引用块并成一段`, () => {
    const original = [
      `你在 A 里运行 B，角色是 C。先弹出选择框让我确认下面几项。`,
      `- 项一：列出可选列表\n- 项二：列出可选列表`,
      `如果我有调整需求，会告诉你。`,
      `另外注意：`,
      `- 地点是本机的云电脑，禁止用本地电脑。\n- 翻译必须完整，先译成英文再交给 C。`,
      `发完这段，Bot 会回复你，表示它理解了。`,
    ].join(`\n\n`)
    const revised = [
      `> 你在 A 中运行 B，角色是 C。先弹出选择框让我确认，确认后再执行：\n> - 项一：给出可选列表\n> - 项二：给出可选列表\n>\n> 我有调整需求会另行告知。另外：\n> - 地点是云电脑，不得使用本地电脑。\n> - 翻译必须完整，先译成英文再交给 C。`,
      `## 三、派发任务后的流程`,
      `发完这段，Bot 会回复你，表示它理解了。`,
    ].join(`\n\n`)
    const rows = alignParagraphs(original, revised)
    // 引用块被切成两段，新增的小标题单独成行，最后一段仍然精确对上
    expect(rows.some(row => row.revised.includes(`我有调整需求`) && row.revised.includes(`## 三、派发任务后的流程`))).toBe(false)
    const heading = rows.find(row => row.revised === `## 三、派发任务后的流程`)
    expect(heading?.kind).toBe(`added`)
    const last = rows[rows.length - 1]
    expect(last.kind).toBe(`same`)
    expect(last.original).toBe(`发完这段，Bot 会回复你，表示它理解了。`)
  })
})
