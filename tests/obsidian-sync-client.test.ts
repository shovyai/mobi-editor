import type { AppMessage } from '@mobi/shared/utils/obsidian-protocol'
import { createAck, createChange, createInit, createPull, createUpdate } from '@mobi/shared/utils/obsidian-protocol'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ObsidianSyncClient } from '@/embed/sync-client'

const URI = `data:image/png;base64,AAAA`
const TOKEN = `mobi-asset:0a1b2c3d`

function setup(initial = `正文 ![a](${TOKEN})\n`) {
  const state = { content: ``, history: [] as string[] }
  const posted: AppMessage[] = []
  const conflicts: { reason: string, choose: (choice: `note` | `mobi`) => void }[] = []
  const infos: string[] = []
  const client = new ObsidianSyncClient({
    post: message => posted.push(message),
    getContent: () => state.content,
    setContent: (markdown) => { state.history.push(state.content); state.content = markdown },
    notifyConflict: (reason, choose) => conflicts.push({ reason, choose }),
    notifyInfo: text => infos.push(text),
  })
  const expanded = client.begin(createInit({ docId: `a.md`, title: `a`, path: `a.md`, markdown: initial, assets: { [TOKEN]: URI }, writeBack: true }))
  state.content = expanded
  return { client, state, posted, conflicts, infos }
}

beforeEach(() => vi.useFakeTimers())

describe(`令牌展开与压缩`, () => {
  it(`begin 把令牌展开成 data URI`, () => {
    const { state } = setup()
    expect(state.content).toBe(`正文 ![a](${URI})\n`)
  })

  it(`没有开 writeBack 时 begin 不启用同步，只展开`, () => {
    const client = new ObsidianSyncClient({ post: vi.fn(), getContent: () => ``, setContent: vi.fn(), notifyConflict: vi.fn(), notifyInfo: vi.fn() })
    const expanded = client.begin(createInit({ docId: `a.md`, title: `a`, path: `a.md`, markdown: `x ![a](${TOKEN})`, assets: { [TOKEN]: URI }, writeBack: false }))
    expect(expanded).toBe(`x ![a](${URI})`)
    expect(client.enabled).toBe(false)
  })
})

describe(`数据相同的两张图`, () => {
  it(`各自压缩回自己的令牌，删掉第一张后第二张仍是第二个令牌`, () => {
    const t1 = `mobi-asset:aaaaaaaa`
    const t2 = `mobi-asset:bbbbbbbb`
    const u1 = `data:image/png;mobi=aaaaaaaa;base64,AAAA`
    const u2 = `data:image/png;mobi=bbbbbbbb;base64,AAAA`
    const state = { content: `` }
    const posted: AppMessage[] = []
    const client = new ObsidianSyncClient({
      post: message => posted.push(message),
      getContent: () => state.content,
      setContent: vi.fn(),
      notifyConflict: vi.fn(),
      notifyInfo: vi.fn(),
    })
    state.content = client.begin(createInit({ docId: `a.md`, title: `a`, path: `a.md`, markdown: `![a](${t1})\n![b](${t2})\n`, assets: { [t1]: u1, [t2]: u2 }, writeBack: true }))
    expect(state.content).toBe(`![a](${u1})\n![b](${u2})\n`)
    state.content = `![b](${u2})\n`
    client.onContentChanged()
    vi.advanceTimersByTime(1500)
    expect(posted).toEqual([createChange({ docId: `a.md`, revision: 1, markdown: `![b](${t2})\n`, force: false })])
  })
})

describe(`发送 change`, () => {
  it(`改动后 1.5 秒发一条 change，图片压缩回令牌`, () => {
    const { client, state, posted } = setup()
    state.content = `${state.content}新增一行\n`
    client.onContentChanged()
    vi.advanceTimersByTime(1499)
    expect(posted).toEqual([])
    vi.advanceTimersByTime(1)
    expect(posted).toEqual([createChange({ docId: `a.md`, revision: 1, markdown: `正文 ![a](${TOKEN})\n新增一行\n`, force: false })])
  })

  it(`连续改动只发最后一次`, () => {
    const { client, state, posted } = setup()
    state.content = `一`
    client.onContentChanged()
    vi.advanceTimersByTime(1000)
    state.content = `一二`
    client.onContentChanged()
    vi.advanceTimersByTime(1500)
    expect(posted).toHaveLength(1)
    expect(posted[0]).toMatchObject({ markdown: `一二` })
  })

  it(`内容改回基线就不发`, () => {
    const { client, state, posted } = setup()
    const original = state.content
    state.content = `临时`
    client.onContentChanged()
    state.content = original
    client.onContentChanged()
    vi.advanceTimersByTime(3000)
    expect(posted).toEqual([])
  })
})

describe(`收到 update`, () => {
  it(`墨笔里没有未同步改动：应用并 ack，旧内容进历史`, () => {
    const { client, state, posted } = setup()
    client.applyUpdate(createUpdate({ docId: `a.md`, markdown: `笔记里的新正文\n`, assets: {}, force: false }))
    expect(state.content).toBe(`笔记里的新正文\n`)
    expect(state.history).toHaveLength(1)
    expect(posted).toEqual([createAck(`a.md`)])
  })

  it(`update 里的新图片令牌被展开`, () => {
    const { client, state } = setup()
    client.applyUpdate(createUpdate({ docId: `a.md`, markdown: `![b](mobi-asset:deadbeef)\n`, assets: { 'mobi-asset:deadbeef': `data:image/png;base64,BBBB` }, force: false }))
    expect(state.content).toBe(`![b](data:image/png;base64,BBBB)\n`)
  })

  it(`墨笔里有未同步改动：不应用，弹冲突`, () => {
    const { client, state, posted, conflicts } = setup()
    state.content = `${state.content}我的改动\n`
    client.applyUpdate(createUpdate({ docId: `a.md`, markdown: `笔记里的\n`, assets: {}, force: false }))
    expect(state.content).toContain(`我的改动`)
    expect(posted).toEqual([])
    expect(conflicts.map(item => item.reason)).toEqual([`note_changed`])
  })

  it(`冲突里选「用笔记版本」：发 pull`, () => {
    const { client, state, posted, conflicts } = setup()
    state.content = `改动`
    client.applyUpdate(createUpdate({ docId: `a.md`, markdown: `笔记里的\n`, assets: {}, force: false }))
    conflicts[0].choose(`note`)
    expect(posted).toEqual([createPull(`a.md`)])
  })

  it(`冲突里选「用墨笔版本」：发强制 change`, () => {
    const { client, state, posted, conflicts } = setup()
    state.content = `墨笔里的`
    client.applyUpdate(createUpdate({ docId: `a.md`, markdown: `笔记里的\n`, assets: {}, force: false }))
    conflicts[0].choose(`mobi`)
    expect(posted).toEqual([createChange({ docId: `a.md`, revision: 1, markdown: `墨笔里的`, force: true })])
  })

  it(`强制 update 无视未同步改动`, () => {
    const { client, state, posted } = setup()
    state.content = `墨笔里的`
    client.applyUpdate(createUpdate({ docId: `a.md`, markdown: `笔记里的\n`, assets: {}, force: true }))
    expect(state.content).toBe(`笔记里的\n`)
    expect(posted).toEqual([createAck(`a.md`)])
  })

  it(`docId 不匹配的 update 被忽略`, () => {
    const { client, state, posted } = setup()
    client.applyUpdate(createUpdate({ docId: `别的.md`, markdown: `x`, assets: {}, force: true }))
    expect(posted).toEqual([])
    expect(state.content).toContain(`正文`)
  })
})

describe(`收到 conflict`, () => {
  it(`note_changed：弹冲突让用户选`, () => {
    const { client, conflicts } = setup()
    client.onConflict({ source: `mobi-obsidian`, protocol: 1, type: `conflict`, docId: `a.md`, reason: `note_changed` })
    expect(conflicts.map(item => item.reason)).toEqual([`note_changed`])
  })

  it(`note_dirty：不弹窗，3、6、12 秒后重发最新内容，最多三次`, () => {
    const { client, state, posted } = setup()
    state.content = `改了`
    client.onContentChanged()
    vi.advanceTimersByTime(1500)
    posted.length = 0
    const dirty = { source: `mobi-obsidian`, protocol: 1, type: `conflict`, docId: `a.md`, reason: `note_dirty` } as const
    client.onConflict(dirty)
    vi.advanceTimersByTime(3000)
    expect(posted).toHaveLength(1)
    client.onConflict(dirty)
    vi.advanceTimersByTime(6000)
    expect(posted).toHaveLength(2)
    client.onConflict(dirty)
    vi.advanceTimersByTime(12000)
    expect(posted).toHaveLength(3)
    client.onConflict(dirty)
    vi.advanceTimersByTime(60000)
    expect(posted).toHaveLength(3)
  })

  it(`被拒绝的 change 不算已同步：随后到达的 update 触发冲突，不会静默覆盖墨笔里的改动`, () => {
    const { client, state, posted, conflicts } = setup()
    state.content = `${state.content}我的改动\n`
    client.onContentChanged()
    vi.advanceTimersByTime(1500)
    posted.length = 0
    client.onConflict({ source: `mobi-obsidian`, protocol: 1, type: `conflict`, docId: `a.md`, reason: `note_dirty` })
    client.applyUpdate(createUpdate({ docId: `a.md`, markdown: `笔记里保存后的内容\n`, assets: {}, force: false }))
    expect(state.content).toContain(`我的改动`)
    expect(posted).toEqual([])
    expect(conflicts.map(item => item.reason)).toEqual([`note_changed`])
  })

  it(`note_changed 冲突之后，墨笔里的改动仍算未同步`, () => {
    const { client, state, conflicts } = setup()
    state.content = `${state.content}我的改动\n`
    client.onContentChanged()
    vi.advanceTimersByTime(1500)
    client.onConflict({ source: `mobi-obsidian`, protocol: 1, type: `conflict`, docId: `a.md`, reason: `note_changed` })
    client.applyUpdate(createUpdate({ docId: `a.md`, markdown: `别处的\n`, assets: {}, force: false }))
    expect(conflicts).toHaveLength(2)
    expect(state.content).toContain(`我的改动`)
  })

  it(`note_missing 与 unsupported：提示并停止同步`, () => {
    const { client, state, posted, infos } = setup()
    client.onConflict({ source: `mobi-obsidian`, protocol: 1, type: `conflict`, docId: `a.md`, reason: `note_missing` })
    expect(infos).toHaveLength(1)
    expect(client.enabled).toBe(false)
    state.content = `之后的改动`
    client.onContentChanged()
    vi.advanceTimersByTime(5000)
    expect(posted).toEqual([])
  })
})
