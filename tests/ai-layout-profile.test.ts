import { describe, expect, it, vi } from 'vitest'
import { AiRequestError } from '@/services/ai/client'
import { parseProfile, requestProfile } from '@/services/ai/layout-profile'
import { buildProfileMessages } from '@/services/ai/prompts'
import { DENSITIES, GENRES, MOODS, SCHEMES, TONES, TOPICS, VIVIDNESSES, WARMTHS } from '@/utils/ai/layout-tags/vocabulary'
import { segmentContent } from '@/utils/ai/segment'

const config = { providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `sk-test`, model: `m1` }

function reply(content: string) {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
}

const shortUnits = segmentContent(`## 小节\n\n短段落。\n\n另一个短段落。`)
const longUnits = segmentContent(`## 小节\n\n${`这是一句比较长的话。`.repeat(20)}\n\n${`又是一句比较长的话。`.repeat(20)}`)
const midUnits = segmentContent(`## 小节\n\n${`中等长度的话。`.repeat(10)}`)

describe(`parseProfile`, () => {
  it(`正常的画像原样解析，七个维度都有`, () => {
    const raw = JSON.stringify({
      genre: [`技术方案`, `教程指南`],
      topic: [`科技互联网`, `人工智能`],
      tone: [`科技感`, `专业`],
      mood: [`好奇`],
      density: `紧凑`,
      warmth: `冷`,
      vividness: `柔和`,
      scheme: `深色`,
    })
    expect(parseProfile(raw, midUnits)).toEqual({
      genre: [`技术方案`, `教程指南`],
      topic: [`科技互联网`, `人工智能`],
      tone: [`科技感`, `专业`],
      mood: [`好奇`],
      density: `紧凑`,
      warmth: `冷`,
      vividness: `柔和`,
      scheme: `深色`,
    })
  })

  it(`词表外的词被丢弃，genre 取前 2 个、topic 前 2 个、tone 前 3 个、mood 前 2 个有效词`, () => {
    const raw = JSON.stringify({
      genre: [`科幻小说`, `技术方案`, `教程指南`, `观点评论`],
      topic: [`外太空`, `旅行`, `汽车`, `体育赛事`],
      tone: [`超级酷`, `克制`, `庄重`, `温暖`, `活泼`],
      mood: [`愤怒`, `平静`, `欢快`, `感伤`],
      density: `适中`,
    })
    expect(parseProfile(raw, midUnits)).toEqual({
      genre: [`技术方案`, `教程指南`],
      topic: [`旅行`, `汽车`],
      tone: [`克制`, `庄重`, `温暖`],
      mood: [`平静`, `欢快`],
      density: `适中`,
    })
  })

  it(`genre 没有任何有效词返回 null`, () => {
    expect(parseProfile(JSON.stringify({ genre: [`科幻小说`], tone: [`克制`], density: `适中` }), midUnits)).toBeNull()
    expect(parseProfile(JSON.stringify({ tone: [`克制`], density: `适中` }), midUnits)).toBeNull()
    expect(parseProfile(JSON.stringify({ genre: `科幻小说` }), midUnits)).toBeNull()
  })

  it(`字符串当成单元素数组`, () => {
    expect(parseProfile(JSON.stringify({ genre: `技术方案`, topic: `旅行`, tone: `克制`, mood: `平静`, density: `适中` }), midUnits))
      .toEqual({ genre: [`技术方案`], topic: [`旅行`], tone: [`克制`], mood: [`平静`], density: `适中` })
    expect(parseProfile(JSON.stringify({ genre: `技术方案`, tone: `超级酷` }), midUnits)?.tone).toEqual([])
  })

  it(`整体不是 JSON 或不是对象返回 null`, () => {
    expect(parseProfile(`没有 JSON`, midUnits)).toBeNull()
    expect(parseProfile(`[1,2]`, midUnits)).toBeNull()
    expect(parseProfile(``, midUnits)).toBeNull()
  })

  it(`tone、topic、mood 缺失或全无效时给空数组，不报错`, () => {
    const invalid = parseProfile(JSON.stringify({ genre: [`技术方案`], topic: [`外太空`], tone: [`超级酷`], mood: [`愤怒`], density: `适中` }), midUnits)
    expect(invalid).toMatchObject({ topic: [], tone: [], mood: [] })
    const missing = parseProfile(JSON.stringify({ genre: [`技术方案`], density: `适中` }), midUnits)
    expect(missing).toMatchObject({ topic: [], tone: [], mood: [] })
  })

  it(`冷暖、鲜明度、明暗偏好缺省或词表外时不出现在画像里`, () => {
    const profile = parseProfile(JSON.stringify({ genre: [`技术方案`], warmth: `很暖`, vividness: ``, scheme: `彩色` }), midUnits)!
    expect(profile.warmth).toBeUndefined()
    expect(profile.vividness).toBeUndefined()
    expect(profile.scheme).toBeUndefined()
    expect(Object.keys(profile)).not.toContain(`warmth`)
    const partial = parseProfile(JSON.stringify({ genre: [`技术方案`], warmth: `中性色`, scheme: `浅色` }), midUnits)!
    expect(partial).toMatchObject({ warmth: `中性色`, scheme: `浅色` })
    expect(partial.vividness).toBeUndefined()
  })

  it(`同一个词重复出现只算一次`, () => {
    const profile = parseProfile(JSON.stringify({ genre: [`技术方案`, `技术方案`, `教程指南`], mood: [`平静`, `平静`, `欢快`], tone: [`克制`], density: `适中` }), midUnits)
    expect(profile?.genre).toEqual([`技术方案`, `教程指南`])
    expect(profile?.mood).toEqual([`平静`, `欢快`])
  })

  it(`jSON 外有多余文字、代码围栏也能解析`, () => {
    const body = JSON.stringify({ genre: [`情感散文`], tone: [`温暖`], density: `疏朗` })
    expect(parseProfile(`好的，画像如下：\n${body}\n希望有帮助`, midUnits)?.genre).toEqual([`情感散文`])
    expect(parseProfile(`\`\`\`json\n${body}\n\`\`\``, midUnits)?.density).toBe(`疏朗`)
  })

  it(`density 无效时按非受保护段落的平均字数推：<60 紧凑，>140 疏朗，其余适中`, () => {
    const raw = JSON.stringify({ genre: [`技术方案`], tone: [`克制`], density: `很密` })
    expect(parseProfile(raw, shortUnits)?.density).toBe(`紧凑`)
    expect(parseProfile(raw, longUnits)?.density).toBe(`疏朗`)
    expect(parseProfile(raw, midUnits)?.density).toBe(`适中`)
    const missing = JSON.stringify({ genre: [`技术方案`] })
    expect(parseProfile(missing, shortUnits)?.density).toBe(`紧凑`)
  })

  it(`受保护单元不参与平均字数；没有段落时按适中`, () => {
    const raw = JSON.stringify({ genre: [`技术方案`], density: `?` })
    expect(parseProfile(raw, segmentContent(`## 只有标题`))?.density).toBe(`适中`)
    const withImage = segmentContent(`![图](https://x.com/a.png)\n\n短段落。`)
    expect(parseProfile(raw, withImage)?.density).toBe(`紧凑`)
  })
})

describe(`buildProfileMessages`, () => {
  it(`任务代号 layout-profile，系统消息列出全部词表和输出格式`, () => {
    const [system, user] = buildProfileMessages(shortUnits)
    expect(system.role).toBe(`system`)
    expect(system.content).toContain(`任务代号：layout-profile`)
    for (const word of [...GENRES, ...TOPICS, ...TONES, ...MOODS, ...DENSITIES, ...WARMTHS, ...VIVIDNESSES, ...SCHEMES])
      expect(system.content, word).toContain(word)
    expect(system.content).toContain(`{"genre":["文章类型"],"topic":["话题"],"tone":["气质"],"mood":["情绪"],"density":"信息密度","warmth":"冷暖","vividness":"鲜明度","scheme":"明暗偏好"}`)
    // 明暗偏好默认不填
    expect(system.content).toContain(`除非文章明确要求暗黑、夜间、极客风`)
    expect(user.role).toBe(`user`)
    expect(user.content).toContain(`小节`)
  })

  it(`每个段落只给前 120 字`, () => {
    const text = `甲`.repeat(300)
    const user = buildProfileMessages(segmentContent(`## 小节\n\n${text}`))[1].content
    expect(user).toContain(`甲`.repeat(120))
    expect(user).not.toContain(`甲`.repeat(121))
  })

  it(`受保护单元不给内容`, () => {
    const user = buildProfileMessages(segmentContent(`![图](https://x.com/secret.png)\n\n正文。`))[1].content
    expect(user).not.toContain(`secret.png`)
    expect(user).toContain(`受保护`)
  })

  it(`总量不超过 4000 字，超出时截断并说明省略`, () => {
    const body = Array.from({ length: 80 }, (_, i) => `第${i}段${`乙`.repeat(200)}`).join(`\n\n`)
    const user = buildProfileMessages(segmentContent(body))[1].content
    expect(user.length).toBeLessThanOrEqual(4000)
    expect(user).toContain(`省略`)
  })

  it(`没超出时不说省略`, () => {
    expect(buildProfileMessages(shortUnits)[1].content).not.toContain(`省略`)
  })
})

describe(`requestProfile`, () => {
  it(`解析成功返回画像，请求带 layout-profile 任务代号`, async () => {
    const fetchImpl = vi.fn(async () => reply(JSON.stringify({ genre: [`技术方案`], tone: [`克制`], density: `适中` })))
    const profile = await requestProfile(config, midUnits, { fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(profile.genre).toEqual([`技术方案`])
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(body.messages[0].content).toContain(`layout-profile`)
  })

  it(`解析失败抛 bad-output`, async () => {
    const fetchImpl = vi.fn(async () => reply(`不知道`))
    const error = await requestProfile(config, midUnits, { fetchImpl: fetchImpl as unknown as typeof fetch }).catch(e => e)
    expect(error).toBeInstanceOf(AiRequestError)
    expect(error.kind).toBe(`bad-output`)
  })

  it(`取消信号已触发时抛 aborted`, async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.signal?.aborted)
        throw new DOMException(`aborted`, `AbortError`)
      return reply(`{}`)
    })
    await expect(requestProfile(config, midUnits, { signal: controller.signal, fetchImpl: fetchImpl as unknown as typeof fetch }))
      .rejects
      .toMatchObject({ kind: `aborted` })
  })
})
