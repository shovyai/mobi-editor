import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HEIC_MESSAGE, UNSUPPORTED_MESSAGE } from '../apps/web/src/services/images/normalize'

// store 源码靠 unplugin-auto-import 注入 ref / computed / defineStore，测试里手动补上
const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const { createPinia, defineStore, setActivePinia } = requireFromWeb(`pinia`) as typeof import('pinia')
const { computed, ref, shallowRef } = requireFromWeb(`vue`) as typeof import('vue')
vi.stubGlobal(`defineStore`, defineStore)
vi.stubGlobal(`ref`, ref)
vi.stubGlobal(`computed`, computed)
vi.stubGlobal(`shallowRef`, shallowRef)

const upload = vi.fn()
vi.mock('../apps/web/src/composables/useImageUploader', () => ({ useImageUploader: () => ({ upload }) }))
const trackEvent = vi.fn()
vi.mock('../apps/web/src/utils/telemetry', () => ({ trackEvent }))
const ownerState = vi.hoisted(() => ({ owner: { publicSlug: `abc` } as { publicSlug: string } | null }))
vi.mock('../apps/web/src/stores/owner', () => ({ useOwnerStore: () => ownerState }))

const { useImageTransferStore } = await import('../apps/web/src/stores/imageTransfer')

beforeEach(() => {
  setActivePinia(createPinia())
  upload.mockReset()
  trackEvent.mockReset()
  ownerState.owner = { publicSlug: `abc` }
  vi.stubEnv(`VITE_IMG_ORIGIN`, `https://img.editor.example.com`)
})

describe(`imageTransfer store`, () => {
  it(`scan 只把需要转存的地址放进队列`, async () => {
    upload.mockImplementation(async (url: string) => `https://img.editor.example.com/u/abc/2026/10/${url.length}.png`)
    const store = useImageTransferStore()
    const replaced: Array<[string, string]> = []
    store.bind(doc => doc, (from, to) => replaced.push([from, to]))
    store.scan(`![](https://a.com/1.png)\n![](https://img.editor.example.com/u/abc/2026/10/x.png)\n![](./local.png)`)
    await store.queue.idle()
    expect(upload).toHaveBeenCalledTimes(1)
    expect(replaced).toEqual([[`https://a.com/1.png`, `https://img.editor.example.com/u/abc/2026/10/19.png`]])
  })

  it(`owner 还没恢复时，扫描含空间地址的稿子不产生任何队列项`, async () => {
    ownerState.owner = null
    const store = useImageTransferStore()
    store.bind(doc => doc, () => {})
    const doc = `![](https://img.editor.example.com/u/abc/2026/10/x.png)\n![](https://img.editor.example.com/u/abc/2026/10/y.png)`
    store.scan(doc)
    await store.queue.idle()
    expect(upload).not.toHaveBeenCalled()
    expect(store.queue.entries().length).toBe(0)
    expect(store.summary).toEqual({ pending: 0, failed: 0, done: 0 })
    expect(store.untracked(doc)).toBe(0)
  })

  it(`summary 反映失败数，failedUrls 按出现顺序`, async () => {
    upload.mockRejectedValue(Object.assign(new Error(`x`), { code: `FETCH_FORBIDDEN` }))
    const store = useImageTransferStore()
    store.bind(doc => doc, () => {})
    store.scan(`![](https://a.com/2.png)\n![](https://a.com/1.png)`)
    await store.queue.idle()
    expect(store.summary.failed).toBe(2)
    expect(store.failedUrls).toEqual([`https://a.com/2.png`, `https://a.com/1.png`])
  })

  it(`稿子里已经删掉的图从队列里忘掉`, async () => {
    upload.mockRejectedValue(Object.assign(new Error(`x`), { code: `FETCH_FORBIDDEN` }))
    const store = useImageTransferStore()
    store.bind(doc => doc, () => {})
    store.scan(`![](https://a.com/1.png)`)
    await store.queue.idle()
    store.scan(`没有图了`)
    expect(store.summary.failed).toBe(0)
  })

  it(`reset 清空，用于切换稿子`, async () => {
    upload.mockRejectedValue(Object.assign(new Error(`x`), { code: `FETCH_FORBIDDEN` }))
    const store = useImageTransferStore()
    store.bind(doc => doc, () => {})
    store.scan(`![](https://a.com/1.png)`)
    await store.queue.idle()
    store.reset()
    expect(store.summary).toEqual({ pending: 0, failed: 0, done: 0 })
  })

  it(`被拒收的 HEIC 带上 HEIC 错误码，队列不再多试一次`, async () => {
    // 规范化拒收的错误自带 HEIC 码，useImageUploader 原样带出
    upload.mockRejectedValue(Object.assign(new Error(HEIC_MESSAGE), { code: `HEIC` }))
    const store = useImageTransferStore()
    store.bind(doc => doc, () => {})
    store.scan(`![](https://a.com/1.heic)`)
    await store.queue.idle()
    expect(upload).toHaveBeenCalledTimes(1)
    expect(store.statusOf(`https://a.com/1.heic`)).toMatchObject({ status: `failed`, code: `HEIC`, message: HEIC_MESSAGE })
  })

  it(`格式不支持时带上 UNSUPPORTED 错误码，队列不再多试一次`, async () => {
    upload.mockRejectedValue(Object.assign(new Error(UNSUPPORTED_MESSAGE), { code: `UNSUPPORTED` }))
    const store = useImageTransferStore()
    store.bind(doc => doc, () => {})
    store.scan(`![](https://a.com/1.bmp)`)
    await store.queue.idle()
    expect(upload).toHaveBeenCalledTimes(1)
    expect(store.statusOf(`https://a.com/1.bmp`)).toMatchObject({ status: `failed`, code: `UNSUPPORTED` })
  })

  it(`其他没有错误码的失败仍然会自动重试一次`, async () => {
    upload.mockRejectedValue(Object.assign(new Error(`断网`), { code: `UPLOAD_FAILED` }))
    const store = useImageTransferStore()
    store.bind(doc => doc, () => {})
    store.scan(`![](https://a.com/1.png)`)
    await store.queue.idle()
    expect(upload).toHaveBeenCalledTimes(2)
    expect(store.statusOf(`https://a.com/1.png`)).toMatchObject({ status: `failed`, code: `UPLOAD_FAILED` })
  })

  it(`untracked 数出还没进队列的待转存图：已在队列的、空间内的、相对路径的都不算，重复地址只算一次`, () => {
    const store = useImageTransferStore()
    store.bind(doc => doc, () => {})
    upload.mockReturnValue(new Promise(() => {}))
    store.scan(`![](https://a.com/queued.png)`)
    const doc = [
      `![](https://a.com/queued.png)`,
      `![](https://a.com/new.png)`,
      `![](https://a.com/new.png)`,
      `![](https://img.editor.example.com/u/abc/2026/10/x.png)`,
      `![](./local.png)`,
      `![](data:image/png;base64,AAAA)`,
    ].join(`\n`)
    expect(store.untracked(doc)).toBe(2)
    store.scan(doc)
    expect(store.untracked(doc)).toBe(0)
  })

  it(`untracked 跟着队列变化，reset 之后又全部算作还没进队列`, () => {
    const store = useImageTransferStore()
    store.bind(doc => doc, () => {})
    upload.mockReturnValue(new Promise(() => {}))
    const doc = `![](https://a.com/1.png)`
    store.scan(doc)
    store.reset()
    expect(store.untracked(doc)).toBe(1)
  })

  it(`requestJump 默认关着，供发布页请求编辑器跳到没存好的图`, () => {
    const store = useImageTransferStore()
    expect(store.requestJump).toBe(false)
    store.requestJump = true
    expect(store.requestJump).toBe(true)
  })

  describe(`埋点`, () => {
    it(`每张存好的图记一次 ok，只带来源和结果，不带地址`, async () => {
      upload.mockResolvedValue(`https://img.editor.example.com/u/abc/2026/10/x.png`)
      const store = useImageTransferStore()
      store.bind(doc => doc, () => {})
      store.scan(`![](https://a.com/1.png)\n![](https://b.com/secret-name.png)`)
      await store.queue.idle()
      expect(trackEvent).toHaveBeenCalledTimes(2)
      expect(trackEvent).toHaveBeenNthCalledWith(1, `image_transfer`, { source: `scan`, outcome: `ok` })
      expect(trackEvent).toHaveBeenNthCalledWith(2, `image_transfer`, { source: `scan`, outcome: `ok` })
    })

    it(`失败只记一次，带错误码枚举；自动重试那一次不单独记`, async () => {
      upload.mockRejectedValue(Object.assign(new Error(`断网 https://a.com/1.png`), { code: `NETWORK` }))
      const store = useImageTransferStore()
      store.bind(doc => doc, () => {})
      store.scan(`![](https://a.com/1.png)`)
      await store.queue.idle()
      expect(upload).toHaveBeenCalledTimes(2)
      expect(trackEvent).toHaveBeenCalledTimes(1)
      expect(trackEvent).toHaveBeenCalledWith(`image_transfer`, { source: `scan`, outcome: `error`, code: `NETWORK` })
    })

    it(`没见过的错误码记为 other，错误信息和地址不进事件`, async () => {
      upload.mockRejectedValue(Object.assign(new Error(`https://a.com/1.png 出错了`), { code: `UPLOAD_FAILED` }))
      const store = useImageTransferStore()
      store.bind(doc => doc, () => {})
      store.scan(`![](https://a.com/1.png)`)
      await store.queue.idle()
      expect(trackEvent).toHaveBeenCalledWith(`image_transfer`, { source: `scan`, outcome: `error`, code: `other` })
      expect(JSON.stringify(trackEvent.mock.calls)).not.toMatch(/a\.com|出错了/)
    })

    it(`手动重试后又存好，会再记一次 ok`, async () => {
      upload.mockRejectedValueOnce(Object.assign(new Error(`x`), { code: `FETCH_FORBIDDEN` }))
      upload.mockResolvedValueOnce(`https://img.editor.example.com/u/abc/2026/10/x.png`)
      const store = useImageTransferStore()
      store.bind(doc => doc, () => {})
      store.scan(`![](https://a.com/1.png)`)
      await store.queue.idle()
      store.retry(`https://a.com/1.png`)
      await store.queue.idle()
      expect(trackEvent.mock.calls.map(call => call[1])).toEqual([
        { source: `scan`, outcome: `error`, code: `FETCH_FORBIDDEN` },
        { source: `scan`, outcome: `ok` },
      ])
    })
  })

  describe(`切换稿子（reset）之后`, () => {
    function deferred() {
      let resolve!: (url: string) => void
      let reject!: (error: unknown) => void
      const promise = new Promise<string>((res, rej) => {
        resolve = res
        reject = rej
      })
      return { promise, resolve, reject }
    }

    it(`旧队列在途的上传完成时，不再替换地址，也不动当前汇总`, async () => {
      const first = deferred()
      upload.mockReturnValueOnce(first.promise)
      const store = useImageTransferStore()
      const replaced: Array<[string, string]> = []
      store.bind(doc => doc, (from, to) => replaced.push([from, to]))
      store.scan(`![](https://a.com/1.png)`)
      await vi.waitFor(() => expect(upload).toHaveBeenCalledTimes(1))

      store.reset()
      const versionAfterReset = store.version
      first.resolve(`https://img.editor.example.com/u/abc/2026/10/old.png`)
      await new Promise(resolve => setTimeout(resolve, 0))

      expect(replaced).toEqual([])
      expect(store.summary).toEqual({ pending: 0, failed: 0, done: 0 })
      expect(store.version).toBe(versionAfterReset)
    })

    it(`旧队列在途的上传失败时，也不会弄脏新队列的汇总`, async () => {
      const first = deferred()
      upload.mockReturnValueOnce(first.promise)
      const store = useImageTransferStore()
      store.bind(doc => doc, () => {})
      store.scan(`![](https://a.com/1.png)`)
      await vi.waitFor(() => expect(upload).toHaveBeenCalledTimes(1))

      store.reset()
      first.reject(Object.assign(new Error(`x`), { code: `FETCH_FORBIDDEN` }))
      await new Promise(resolve => setTimeout(resolve, 0))

      expect(store.summary).toEqual({ pending: 0, failed: 0, done: 0 })
      expect(store.failedUrls).toEqual([])
    })

    it(`新稿子里同一个外链照常入新队列、照常替换；旧队列的结果不抢在前面`, async () => {
      const oldRun = deferred()
      upload.mockReturnValueOnce(oldRun.promise)
      upload.mockResolvedValueOnce(`https://img.editor.example.com/u/abc/2026/10/new.png`)
      const store = useImageTransferStore()
      const replaced: Array<[string, string]> = []
      store.bind(doc => doc, (from, to) => replaced.push([from, to]))
      store.scan(`![](https://a.com/1.png)`)
      await vi.waitFor(() => expect(upload).toHaveBeenCalledTimes(1))

      store.reset()
      store.scan(`![](https://a.com/1.png)`)
      await store.queue.idle()
      expect(replaced).toEqual([[`https://a.com/1.png`, `https://img.editor.example.com/u/abc/2026/10/new.png`]])

      oldRun.resolve(`https://img.editor.example.com/u/abc/2026/10/old.png`)
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(replaced).toHaveLength(1)
      expect(store.summary).toEqual({ pending: 0, failed: 0, done: 1 })
    })
  })
})
