import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { firstDraftHeading, followsDraftHeading } from '@/utils/draft-title'

const Vue = createRequire(resolve(`apps/web/package.json`))(`vue`) as typeof import('vue')
vi.mock(`@/utils`, () => ({ addPrefix: (key: string) => key }))
vi.mock(`@/utils/storage`, () => ({ store: { reactive: (_key: string, value: unknown) => Vue.ref(value) } }))

beforeEach(() => {
  vi.stubGlobal(`defineStore`, (_id: string, setup: () => unknown) => setup)
  vi.stubGlobal(`computed`, Vue.computed)
  vi.stubGlobal(`onBeforeMount`, (fn: () => void) => fn())
})
afterEach(() => vi.unstubAllGlobals())

describe(`草稿标题跟随`, () => {
  it(`只读取代码块外第一个一级标题`, () => {
    expect(firstDraftHeading(`\`\`\`md\n# 代码\n\`\`\`\n## 小节\n# 正文标题 ###\n# 后续`)).toBe(`正文标题`)
    expect(firstDraftHeading(`## 小节`)).toBeNull()
    expect(followsDraftHeading({ title: `用户原名`, content: `# 正文标题` })).toBe(false)
  })
  it(`编辑标题跟随，重命名后停下，重新加载仍保持`, async () => {
    const { usePostStore } = await import('@/stores/post')
    const store = usePostStore()
    const post = store.addPost(`未命名`)
    store.updatePostContent(post.id, `# 第一版\n正文`)
    expect(post.title).toBe(`第一版`)
    store.updatePostContent(post.id, `# 第二版`)
    expect(post.title).toBe(`第二版`)
    store.renamePost(post.id, `我取的名字`)
    store.updatePostContent(post.id, `# 第三版`)
    expect(post.title).toBe(`我取的名字`)
    expect(followsDraftHeading(JSON.parse(JSON.stringify(post)))).toBe(false)
  })
})
