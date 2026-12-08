import { describe, expect, it } from 'vitest'
import { changeRatio, diffChars, INLINE_MARK_MAX_RATIO, planInlineMarks } from '@/utils/ai/char-diff'

/**
 * 逐字标注阈值（INLINE_MARK_MAX_RATIO）的依据。
 * 样例是照常见的大模型改写手法手写的（没有真实模型的输出，也没有用真实 Key 验证过）：
 * light 只换词，medium 换说法、调语序但保留骨架，heavy 重写句子、压缩或扩写。
 * 档位是先凭「读起来像改了多少」判的，再看占比是否分得开。实测（见下面打印）：轻 / 中的占比最高 0.32，重写最低 0.67，
 * 0.5 落在这个空档中间。轻和中之间没有清晰分界（「一句拆成两句」按占比只有 0.08，比我预判的轻改还低），但阈值只用到「保留骨架 / 重写」这一刀，所以不拿它做断言。
 */
type Band = `light` | `medium` | `heavy`

const SAMPLES: Array<{ name: string, band: Band, original: string, revised: string }> = [
  {
    name: `换几个词（华丽→漂亮、能不能→能否）`,
    band: `light`,
    original: `其实读者并不在意你的开头有多华丽，他们只关心这篇文章能不能解决自己的问题。`,
    revised: `其实读者并不在意你的开头有多漂亮，他们只关心这篇文章能否解决自己的问题。`,
  },
  {
    name: `去掉口语词、换动词`,
    band: `light`,
    original: `第二天看自己写的东西，你会非常清楚哪些句子是在凑字数，哪些地方跳过了关键的一步。`,
    revised: `第二天再看自己写的东西，你会很清楚哪些句子在凑字数，哪些地方漏掉了关键的一步。`,
  },
  {
    name: `只调整后半句的说法`,
    band: `light`,
    original: `先写结论，再写理由。这是最稳妥的结构：读者一眼就能看到答案，愿意继续读的人自然会往下看细节。`,
    revised: `先写结论，再写理由。这是最稳妥的结构：读者一眼就能看到答案，愿意读下去的人，自然会接着看细节。`,
  },
  {
    name: `标题只改一个词`,
    band: `light`,
    original: `## 先看成稿，再动手改`,
    revised: `## 先看成品，再动手改`,
  },
  {
    name: `两句话都换了说法，骨架还在`,
    band: `medium`,
    original: `另一个常见的毛病是铺垫太多。作者担心读者看不懂，于是从背景讲到历史，再讲到概念，等到真正的观点出现时，读者已经划走了。`,
    revised: `铺垫过多是另一个常见问题。作者怕读者看不懂，就从背景讲到历史、再讲到概念，真正的观点还没出现，读者早就划走了。`,
  },
  {
    name: `前两句换成更口语的说法，后半句只动几个词`,
    band: `medium`,
    original: `很多人写文章，第一句话就卡住了。我们总觉得开头必须非常漂亮，于是反复删改，一个上午过去，屏幕上还是一片空白。`,
    revised: `不少人一提笔就卡在第一句。总觉得开头必须非常漂亮，于是反复删改，一个上午过去，屏幕上还是一片空白。`,
  },
  {
    name: `一句拆成两句，用词大半保留`,
    band: `medium`,
    original: `可以试着把每一段的第一句话单独拿出来读一遍，如果连起来不成一个完整的意思，这篇文章就需要重排。`,
    revised: `可以试着把每一段的第一句话单独拿出来读一遍。如果连起来不成一个完整的意思，说明这篇文章的结构需要重排。`,
  },
  {
    name: `整句重写、压缩`,
    band: `heavy`,
    original: `关于修改，有一个很实用的办法：隔一晚再读。`,
    revised: `改稿时最管用的一招，是先放一放。睡一觉再看，毛病自己就会跳出来。`,
  },
  {
    name: `重写并扩写结尾`,
    band: `heavy`,
    original: `最后，别忘了给文章留一个收尾。不需要升华，只要把读者带回他最关心的那个问题，告诉他接下来可以做什么。`,
    revised: `文章的结尾常被忽略。与其强行拔高，不如回到读者最在意的那个问题上，给出一个清晰的下一步行动，让他读完就知道该做什么。`,
  },
  {
    name: `换了表达角度并扩写`,
    band: `heavy`,
    original: `我们在工作中写的汇报、方案、复盘，几乎都可以套用这个顺序。`,
    revised: `无论是向上级汇报，还是撰写方案与复盘，先给结论的写法都同样适用，能让对方迅速抓住重点。`,
  },
  {
    name: `标题整个换掉`,
    band: `heavy`,
    original: `## 修改的办法`,
    revised: `## 改稿的三个小招`,
  },
]

describe(`逐字标注阈值的样例`, () => {
  it(`每个样例的改写都能拼回两边的文字，占比在 0 到 1 之间`, () => {
    for (const sample of SAMPLES) {
      const pieces = diffChars(sample.original, sample.revised)
      expect(pieces.filter(piece => piece.op !== `ins`).map(piece => piece.text).join(``), sample.name).toBe(sample.original)
      expect(pieces.filter(piece => piece.op !== `del`).map(piece => piece.text).join(``), sample.name).toBe(sample.revised)
      const ratio = changeRatio(pieces)
      expect(ratio, sample.name).toBeGreaterThan(0)
      expect(ratio, sample.name).toBeLessThanOrEqual(1)
    }
  })

  it(`「保留骨架」的样例（轻、中）占比都低于「重写」的样例，阈值落在两者之间（打印出来供调阈值）`, () => {
    const measured = SAMPLES.map(sample => ({ ...sample, ratio: changeRatio(diffChars(sample.original, sample.revised)) }))
    // eslint-disable-next-line no-console
    console.log(measured.map(item => `${item.band.padEnd(6)} ${item.ratio.toFixed(3)} ${item.name}`).sort().join(`\n`))
    const keep = measured.filter(item => item.band !== `heavy`).map(item => item.ratio)
    const rewrite = measured.filter(item => item.band === `heavy`).map(item => item.ratio)
    expect(Math.max(...keep)).toBeLessThan(INLINE_MARK_MAX_RATIO)
    expect(Math.min(...rewrite)).toBeGreaterThan(INLINE_MARK_MAX_RATIO)
  })

  it(`阈值把「读起来像小改」的留给逐字标注，把「像重写」的整段显示`, () => {
    for (const sample of SAMPLES) {
      const mode = planInlineMarks(sample.original, sample.revised, INLINE_MARK_MAX_RATIO).mode
      expect(mode, `${sample.name}（${sample.band}）`).toBe(sample.band === `heavy` ? `whole` : `chars`)
    }
  })
})
