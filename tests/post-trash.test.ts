import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { draftExcerpt } from '@/utils/draft-excerpt'

const Vue = createRequire(resolve(`apps/web/package.json`))(`vue`) as typeof import('vue')
vi.mock(`@/utils`, () => ({ addPrefix: (key: string) => key }))
vi.mock(`@/utils/storage`, () => ({ store: { reactive: (_key: string, value: unknown) => Vue.ref(value) } }))

beforeEach(() => {
  vi.stubGlobal(`defineStore`, (_id: string, setup: () => unknown) => setup)
  vi.stubGlobal(`computed`, Vue.computed)
  vi.stubGlobal(`onBeforeMount`, (fn: () => void) => fn())
})
afterEach(() => vi.unstubAllGlobals())

describe(`稿子最近删除与收藏`, () => {
  it(`删除的稿子进最近删除，能恢复成原样并成为当前稿`, async () => {
    const { usePostStore } = await import('@/stores/post')
    const store = usePostStore()
    const keep = store.addPost(`保留`)
    const gone = store.addPost(`要删的`)
    store.updatePostContent(gone.id, `# 要删的\n正文`)
    store.delPost(gone.id)
    expect(store.posts.value.some(post => post.id === gone.id)).toBe(false)
    expect(store.trash.value.map(item => item.id)).toEqual([gone.id])
    expect(store.currentPostId.value).toBe(keep.id)

    const restored = store.restorePost(gone.id)
    expect(restored?.content).toBe(`# 要删的\n正文`)
    expect(store.trash.value).toHaveLength(0)
    expect(store.currentPostId.value).toBe(gone.id)
  })

  it(`彻底删除和清空只动最近删除，不碰现有稿子`, async () => {
    const { usePostStore } = await import('@/stores/post')
    const store = usePostStore()
    const a = store.addPost(`甲`)
    const b = store.addPost(`乙`)
    store.delPost(a.id)
    store.delPost(b.id)
    expect(store.trash.value).toHaveLength(2)
    store.purgePost(a.id)
    expect(store.trash.value.map(item => item.id)).toEqual([b.id])
    store.emptyTrash()
    expect(store.trash.value).toHaveLength(0)
    expect(store.posts.value.length).toBeGreaterThan(0)
  })

  it(`恢复时父文件夹已不在，就放回最外层`, async () => {
    const { usePostStore } = await import('@/stores/post')
    const store = usePostStore()
    const folder = store.addPost(`文件夹`)
    const child = store.addPost(`子稿`, folder.id)
    store.delPost(child.id)
    store.delPost(folder.id)
    expect(store.restorePost(child.id)?.parentId).toBeNull()
  })

  it(`收藏可以来回切换`, async () => {
    const { usePostStore } = await import('@/stores/post')
    const store = usePostStore()
    const post = store.addPost(`星标`)
    expect(store.toggleFavorite(post.id)).toBe(true)
    expect(post.favorite).toBe(true)
    expect(store.toggleFavorite(post.id)).toBe(false)
  })
})

describe(`稿子摘要`, () => {
  it(`摘要不重复第一行标题，也不带图片和记号`, () => {
    expect(draftExcerpt(`# 标题\n\n这是**正文**。\n![封面](https://a/b.png)\n> 引用`)).toBe(`这是正文。 引用`)
    expect(draftExcerpt(`没有标题的一段话`)).toBe(`没有标题的一段话`)
    // 正文里混进 HTML 板块时，摘要只留文字，不露标签
    expect(draftExcerpt(`# T\n<section class="a" data-x="1">\n<p>板块里的字</p>\n</section>\n后面一句`)).toBe(`板块里的字 后面一句`)
    expect(draftExcerpt(`# 只有标题`)).toBe(``)
    expect(draftExcerpt(`# T\n${`字`.repeat(60)}`, 10)).toBe(`${`字`.repeat(10)}…`)
  })
})
