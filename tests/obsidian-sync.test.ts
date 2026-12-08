import type { ImageData } from '../apps/obsidian/src/convert'
import type { NoteIo, NoteSnapshot } from '../apps/obsidian/src/sync'
import { createChange, createConflict, createUpdate } from '@mobi/shared/utils/obsidian-protocol'
import { describe, expect, it } from 'vitest'
import { SyncSession } from '../apps/obsidian/src/sync'

const PNG: ImageData = { mime: `image/png`, base64: `AAAA` }

/** 内存里的笔记；write 模拟 vault.process（回调同步执行） */
function fakeNote(initial: string | null) {
  const state = { text: initial as string | null, dirty: false, writes: 0 }
  const io: NoteIo = {
    read: async (): Promise<NoteSnapshot | null> => (state.text === null ? null : { text: state.text, dirty: state.dirty }),
    write: async (updater) => {
      if (state.text === null)
        return false
      const next = updater(state.text)
      if (next === null)
        return false
      state.text = next
      state.writes++
      return true
    },
  }
  return { state, io }
}

function setup(initial: string | null = `---\ntitle: T\n---\n\n正文\n`) {
  const note = fakeNote(initial)
  const sent: unknown[] = []
  const status: string[] = []
  const session = new SyncSession({
    docId: `a.md`,
    fileName: `a.md`,
    io: note.io,
    readImage: async (): Promise<ImageData | null> => PNG,
    send: (message) => { sent.push(message); return true },
    onStatus: text => status.push(text),
  })
  return { note, sent, status, session }
}

async function opened(initial?: string) {
  const ctx = setup(initial)
  const init = await ctx.session.open()
  if (!init || `unsupported` in init)
    throw new Error(`应当可以打开`)
  return { ...ctx, init }
}

describe(`打开`, () => {
  it(`返回带 writeBack 的 init，正文不含 frontmatter`, async () => {
    const { init } = await opened()
    expect(init).toMatchObject({ type: `init`, docId: `a.md`, title: `T`, markdown: `\n正文\n`, writeBack: true })
  })

  it(`笔记不存在返回 null`, async () => {
    const { session } = setup(null)
    expect(await session.open()).toBeNull()
  })

  it(`混合换行返回 unsupported 和原因`, async () => {
    const { session } = setup(`a\r\nb\nc`)
    expect(await session.open()).toEqual({ unsupported: `mixed_eol` })
  })
})

describe(`写回`, () => {
  it(`墨笔改了正文：只替换正文，frontmatter 保持`, async () => {
    const { session, note, sent } = await opened()
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `\n新正文\n`, force: false }))
    expect(note.state.text).toBe(`---\ntitle: T\n---\n\n新正文\n`)
    expect(sent).toEqual([])
  })

  it(`写回后紧跟的 modify 事件被当成回声忽略`, async () => {
    const { session, sent } = await opened()
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `\n新\n`, force: false }))
    await session.handleExternalModify()
    expect(sent).toEqual([])
  })

  it(`连续两次写回都成功（基线跟着推进）`, async () => {
    const { session, note } = await opened()
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `\n一\n`, force: false }))
    await session.handleChange(createChange({ docId: `a.md`, revision: 2, markdown: `\n二\n`, force: false }))
    expect(note.state.text).toBe(`---\ntitle: T\n---\n\n二\n`)
  })

  it(`内容没变化不写盘`, async () => {
    const { session, note } = await opened()
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `\n正文\n`, force: false }))
    expect(note.state.writes).toBe(0)
  })

  it(`docId 不匹配的消息被忽略`, async () => {
    const { session, note, sent } = await opened()
    await session.handleChange(createChange({ docId: `别的.md`, revision: 1, markdown: `x`, force: false }))
    expect(note.state.writes).toBe(0)
    expect(sent).toEqual([])
  })

  it(`笔记在编辑器里有未保存改动时拒写并报 note_dirty`, async () => {
    const { session, note, sent } = await opened()
    note.state.dirty = true
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `\n新\n`, force: false }))
    expect(note.state.writes).toBe(0)
    expect(sent).toEqual([createConflict(`a.md`, `note_dirty`)])
  })

  it(`笔记已被删除时报 note_missing`, async () => {
    const { session, note, sent } = await opened()
    note.state.text = null
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `x`, force: false }))
    expect(sent).toEqual([createConflict(`a.md`, `note_missing`)])
  })

  it(`磁盘内容与基线不一致时不覆盖，报 note_changed`, async () => {
    const { session, note, sent } = await opened()
    note.state.text = `---\ntitle: T\n---\n\n在 Obsidian 里改过\n`
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `\n墨笔的\n`, force: false }))
    expect(note.state.text).toContain(`在 Obsidian 里改过`)
    expect(sent).toEqual([createConflict(`a.md`, `note_changed`)])
  })

  it(`强制写回无视基线与未保存状态`, async () => {
    const { session, note } = await opened()
    note.state.text = `---\ntitle: T\n---\n\n别处改的\n`
    note.state.dirty = true
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `\n墨笔的\n`, force: true }))
    expect(note.state.text).toBe(`---\ntitle: T\n---\n\n墨笔的\n`)
  })
})

describe(`外部修改`, () => {
  it(`笔记在 Obsidian 里变了：发非强制 update`, async () => {
    const { session, note, sent } = await opened()
    note.state.text = `---\ntitle: T\n---\n\nObsidian 里的新正文\n`
    await session.handleExternalModify()
    expect(sent).toEqual([createUpdate({ docId: `a.md`, markdown: `\nObsidian 里的新正文\n`, assets: {}, force: false })])
  })

  it(`没变化的 modify 事件被忽略`, async () => {
    const { session, sent } = await opened()
    await session.handleExternalModify()
    expect(sent).toEqual([])
  })

  it(`同一份外部内容不重复发 update`, async () => {
    const { session, note, sent } = await opened()
    note.state.text = `改了\n`
    await session.handleExternalModify()
    await session.handleExternalModify()
    expect(sent).toHaveLength(1)
  })

  it(`等 ack 期间，非强制的 change 被拒绝`, async () => {
    const { session, note, sent } = await opened()
    note.state.text = `---\ntitle: T\n---\n\n外部\n`
    await session.handleExternalModify()
    sent.length = 0
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `\n墨笔的\n`, force: false }))
    expect(sent).toEqual([createConflict(`a.md`, `note_changed`)])
    expect(note.state.text).toContain(`外部`)
  })

  it(`ack 之后基线推进，后续 change 可以写`, async () => {
    const { session, note } = await opened()
    note.state.text = `---\ntitle: T\n---\n\n外部\n`
    await session.handleExternalModify()
    await session.handleAck()
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `\n外部加墨笔\n`, force: false }))
    expect(note.state.text).toBe(`---\ntitle: T\n---\n\n外部加墨笔\n`)
  })

  it(`外部改了 frontmatter，用户选「用墨笔版本」时 frontmatter 取外部的新值`, async () => {
    const { session, note } = await opened()
    note.state.text = `---\ntitle: 新标题\n---\n\n外部\n`
    await session.handleExternalModify()
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `\n墨笔的\n`, force: true }))
    expect(note.state.text).toBe(`---\ntitle: 新标题\n---\n\n墨笔的\n`)
  })

  it(`外部把笔记改成不可准备：提示并停止写回`, async () => {
    const { session, note, sent, status } = await opened()
    note.state.text = `a\r\nb\nc`
    await session.handleExternalModify()
    expect(sent).toEqual([])
    expect(status.at(-1)).toContain(`CRLF`)
    await session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `x`, force: false }))
    expect(note.state.text).toBe(`a\r\nb\nc`)
  })
})

describe(`pull`, () => {
  it(`重新送一份强制的 update`, async () => {
    const { session, note, sent } = await opened()
    note.state.text = `---\ntitle: T\n---\n\n笔记里的\n`
    await session.handlePull()
    expect(sent).toEqual([createUpdate({ docId: `a.md`, markdown: `\n笔记里的\n`, assets: {}, force: true })])
  })

  it(`笔记不存在时报 note_missing`, async () => {
    const { session, note, sent } = await opened()
    note.state.text = null
    await session.handlePull()
    expect(sent).toEqual([createConflict(`a.md`, `note_missing`)])
  })
})

describe(`串行`, () => {
  it(`并发进来的两个 change 按顺序处理`, async () => {
    const { session, note } = await opened()
    await Promise.all([
      session.handleChange(createChange({ docId: `a.md`, revision: 1, markdown: `\n一\n`, force: false })),
      session.handleChange(createChange({ docId: `a.md`, revision: 2, markdown: `\n二\n`, force: false })),
    ])
    expect(note.state.text).toBe(`---\ntitle: T\n---\n\n二\n`)
  })
})
