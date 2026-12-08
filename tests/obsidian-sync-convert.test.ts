import type { ImageData } from '../apps/obsidian/src/convert'
import { describe, expect, it, vi } from 'vitest'
import { mergeParts, prepareSync, restoreSync } from '../apps/obsidian/src/sync-convert'

const PNG: ImageData = { mime: `image/png`, base64: `AAAA` }

function setup() {
  const readImage = vi.fn(async (ref: string): Promise<ImageData | null> => (ref.startsWith(`missing`) ? null : PNG))
  const prepare = (raw: string, fileName = `笔记.md`) => prepareSync(raw, { fileName, readImage })
  return { readImage, prepare }
}

async function roundTrip(raw: string) {
  const { prepare } = setup()
  const result = await prepare(raw)
  if (!result.ok)
    throw new Error(`应当可以准备：${result.reason}`)
  return { result, restored: restoreSync(result.markdown, result.parts) }
}

describe(`往返：未编辑时逐字还原`, () => {
  it.each([
    [`纯文本`, `第一段\n\n第二段\n`],
    [`没有结尾换行`, `第一段`],
    [`frontmatter`, `---\ntitle: 标题\ntags: [a, b]\n---\n\n正文\n`],
    [`空 frontmatter`, `---\n---\n正文\n`],
    [`CRLF`, `---\r\ntitle: 标题\r\n---\r\n\r\n正文\r\n第二行\r\n`],
    [`双链、callout、注释、标签原样`, `看[[另一篇|别名]]和 #标签\n\n> [!tip] 提示\n> 内容\n\n%%注释%%\n`],
    [`库内图片三种写法`, `![[a.png]]\n![[b.png|300]]\n![说明](assets/c.png)\n![[d.png|替代文字]]\n`],
    [`代码块里的图片写法不动`, "```md\n![[a.png]]\n```\n行内 `![[b.png]]` 也不动\n"],
    [`外链图片不动`, `![](https://example.com/a.png)\n`],
    [`读不到的图片保持原文`, `![[missing.png]]\n`],
    [`同一张图出现两次`, `![[a.png]]\n中间\n![[a.png]]\n`],
    [`前导空行`, `\n\n正文\n`],
  ])(`%s`, async (_name, raw) => {
    const { restored } = await roundTrip(raw)
    expect(restored).toBe(raw)
  })
})

describe(`准备结果`, () => {
  it(`标题取 frontmatter 的 title，正文不含 frontmatter`, async () => {
    const { result } = await roundTrip(`---\ntitle: "我的文章"\n---\n\n正文\n`)
    expect(result.title).toBe(`我的文章`)
    expect(result.markdown).toBe(`\n正文\n`)
  })

  it(`库内图片换成令牌，data URI 放进 assets`, async () => {
    const { result } = await roundTrip(`前\n![[a.png|300]]\n后\n`)
    const token = /!\[a\]\((mobi-asset:[0-9a-f]{8})\)/.exec(result.markdown)?.[1]
    expect(token).toBeTruthy()
    expect(result.assets[token as string]).toBe(`data:image/png;mobi=${(token as string).slice(`mobi-asset:`.length)};base64,AAAA`)
  })

  it(`同一原文片段共用一个令牌`, async () => {
    const { result } = await roundTrip(`![[a.png]]\n![[a.png]]\n`)
    const tokens = [...result.markdown.matchAll(/mobi-asset:[0-9a-f]{8}/g)].map(match => match[0])
    expect(tokens).toHaveLength(2)
    expect(new Set(tokens).size).toBe(1)
    expect(Object.keys(result.assets)).toHaveLength(1)
  })

  it(`图片数据相同但原文写法不同：data URI 也不同，墨笔侧才能按 URI 分清`, async () => {
    const { result } = await roundTrip(`![[assets/sample.png|300]]\n\n![说明](assets/sample.png)\n`)
    const uris = Object.values(result.assets)
    expect(uris).toHaveLength(2)
    expect(new Set(uris).size).toBe(2)
    for (const [token, uri] of Object.entries(result.assets))
      expect(uri).toBe(`data:image/png;mobi=${token.slice(`mobi-asset:`.length)};base64,AAAA`)
  })

  it(`读不到的图片保持原文并给出警告`, async () => {
    const { result } = await roundTrip(`![[missing.png]]\n`)
    expect(result.markdown).toBe(`![[missing.png]]\n`)
    expect(result.warnings[0]).toContain(`missing.png`)
  })

  it(`双链与 callout 不转换`, async () => {
    const raw = `看[[另一篇]]\n\n> [!tip] 提示\n> 内容\n`
    const { result } = await roundTrip(raw)
    expect(result.markdown).toBe(raw)
  })
})

describe(`在墨笔里编辑之后还原`, () => {
  it(`只替换正文，frontmatter 与换行风格保持`, async () => {
    const { result } = await roundTrip(`---\r\ntitle: 标题\r\n---\r\n\r\n旧正文\r\n`)
    const edited = result.markdown.replace(`旧正文`, `新正文\n多一行`)
    expect(restoreSync(edited, result.parts)).toBe(`---\r\ntitle: 标题\r\n---\r\n\r\n新正文\r\n多一行\r\n`)
  })

  it(`令牌还原成原写法，保留 |300 这类尺寸`, async () => {
    const { result } = await roundTrip(`![[a.png|300]]\n`)
    expect(restoreSync(`新增一行\n${result.markdown}`, result.parts)).toBe(`新增一行\n![[a.png|300]]\n`)
  })

  it(`用户在墨笔里删掉图片，写回时图片也没有了`, async () => {
    const { result } = await roundTrip(`前\n![[a.png]]\n后\n`)
    const edited = result.markdown.replace(/!\[a\]\(mobi-asset:[0-9a-f]{8}\)\n/, ``)
    expect(restoreSync(edited, result.parts)).toBe(`前\n后\n`)
  })

  it(`表里没有的令牌原样保留`, async () => {
    const { result } = await roundTrip(`正文\n`)
    expect(restoreSync(`![x](mobi-asset:deadbeef)`, result.parts)).toBe(`![x](mobi-asset:deadbeef)`)
  })

  it(`墨笔里新插入的外链图片不受影响`, async () => {
    const { result } = await roundTrip(`正文\n`)
    expect(restoreSync(`正文\n![](https://x.test/a.png)\n`, result.parts)).toBe(`正文\n![](https://x.test/a.png)\n`)
  })
})

describe(`不能准备的笔记`, () => {
  it(`混合换行`, async () => {
    const { prepare } = setup()
    expect(await prepare(`a\r\nb\nc\r\n`)).toEqual({ ok: false, reason: `mixed_eol` })
  })

  it(`正文里有字面的令牌写法`, async () => {
    const { prepare } = setup()
    expect(await prepare(`![x](mobi-asset:0a1b2c3d)\n`)).toEqual({ ok: false, reason: `token_collision` })
  })
})

describe(`合并还原表`, () => {
  it(`新旧令牌表取并集，frontmatter 与换行用新的`, async () => {
    const { prepare } = setup()
    const first = await prepare(`---\ntitle: 旧\n---\n![[a.png]]\n`)
    const second = await prepare(`---\ntitle: 新\n---\n![[b.png]]\n`)
    if (!first.ok || !second.ok)
      throw new Error(`应当可以准备`)
    const merged = mergeParts(first.parts, second.parts)
    expect(merged.head).toBe(`---\ntitle: 新\n---\n`)
    expect(Object.keys(merged.table).sort()).toEqual([...Object.keys(first.parts.table), ...Object.keys(second.parts.table)].sort())
  })

  it(`旧的为空时直接用新的`, async () => {
    const { prepare } = setup()
    const next = await prepare(`正文\n`)
    if (!next.ok)
      throw new Error(`应当可以准备`)
    expect(mergeParts(null, next.parts)).toBe(next.parts)
  })
})
