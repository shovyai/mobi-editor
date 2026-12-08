import type { Post } from '@/stores/post'
import { createInit } from '@mobi/shared/utils/obsidian-protocol'
import { describe, expect, it, vi } from 'vitest'
import { HISTORY_LIMIT, loadObsidianNote } from '@/embed/load-note'

function makePost(id: string, content: string, obsidianPath?: string): Post {
  return {
    id,
    title: id,
    content,
    history: [],
    createDatetime: new Date(),
    updateDatetime: new Date(),
    obsidianPath,
  }
}

function setup(initialPosts: Post[] = []) {
  const posts = [...initialPosts]
  const deps = {
    posts,
    addPost: vi.fn((title: string) => {
      const post = makePost(`new-${posts.length}`, `# ${title}`)
      post.title = title
      posts.push(post)
      return post
    }),
    getPost: (id: string) => posts.find(post => post.id === id),
    updatePostContent: vi.fn((id: string, content: string) => {
      const post = posts.find(item => item.id === id)
      if (post)
        post.content = content
    }),
    setCurrentPost: vi.fn(),
    importContent: vi.fn(),
    profileId: `p1`,
    track: vi.fn(),
  }
  return { posts, deps }
}

const init = (path: string, markdown: string) => createInit({ docId: path, title: `标题`, path, markdown })

describe(`载入 Obsidian 笔记`, () => {
  it(`没有对应稿子时新建，并记住笔记路径`, () => {
    const { posts, deps } = setup()
    const result = loadObsidianNote(init(`a.md`, `# 正文`), deps)
    expect(result.reused).toBe(false)
    expect(deps.addPost).toHaveBeenCalledWith(`标题`, null, `p1`)
    expect(posts[0].content).toBe(`# 正文`)
    expect(posts[0].obsidianPath).toBe(`a.md`)
    expect(deps.importContent).toHaveBeenCalledWith(`# 正文`)
    expect(deps.track).toHaveBeenCalledWith(4)
  })

  it(`已有对应稿子时复用，旧内容先进历史`, () => {
    const existing = makePost(`x`, `旧内容`, `a.md`)
    const { posts, deps } = setup([existing])
    const result = loadObsidianNote(init(`a.md`, `新内容`), deps)
    expect(result).toEqual({ postId: `x`, reused: true })
    expect(posts).toHaveLength(1)
    expect(existing.content).toBe(`新内容`)
    expect(existing.history[0].content).toBe(`旧内容`)
    expect(deps.setCurrentPost).toHaveBeenCalledWith(`x`)
    expect(deps.addPost).not.toHaveBeenCalled()
  })

  it(`历史顶部已经是同样内容时不重复写入`, () => {
    const existing = makePost(`x`, `旧内容`, `a.md`)
    existing.history = [{ datetime: `t`, content: `旧内容` }]
    const { deps } = setup([existing])
    loadObsidianNote(init(`a.md`, `新内容`), deps)
    expect(existing.history).toHaveLength(1)
  })

  it(`历史最多保留 ${HISTORY_LIMIT} 条`, () => {
    const existing = makePost(`x`, `当前`, `a.md`)
    existing.history = Array.from({ length: HISTORY_LIMIT }, (_, index) => ({ datetime: `t`, content: `旧${index}` }))
    const { deps } = setup([existing])
    loadObsidianNote(init(`a.md`, `新内容`), deps)
    expect(existing.history).toHaveLength(HISTORY_LIMIT)
    expect(existing.history[0].content).toBe(`当前`)
  })

  it(`不同路径的笔记各自对应各自的稿子`, () => {
    const { posts, deps } = setup([makePost(`x`, `甲`, `a.md`)])
    loadObsidianNote(init(`b.md`, `乙`), deps)
    expect(posts).toHaveLength(2)
    expect(posts[1].obsidianPath).toBe(`b.md`)
  })
})
