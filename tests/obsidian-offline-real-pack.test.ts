// @vitest-environment node
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import http from 'node:http'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { loadOfflinePack } from '../apps/obsidian/src/offline-pack'
import { createStaticServer } from '../apps/obsidian/src/static-server'

const packFile = join(__dirname, `../apps/obsidian/assets/mobi-offline.bin`)

// assets/mobi-offline.bin 在 monorepo 里不入库（由 build:offline 生成），没有时跳过
describe.skipIf(!existsSync(packFile))(`真实离线包`, () => {
  it(`校验、解包后能经回环服务打开首页，且不含已剔除的 MathJax 朗读组件`, async () => {
    const bytes = readFileSync(packFile)
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    const path = `.obsidian/plugins/mobi/mobi-offline.bin`
    const stored = new Map([[path, buffer]])
    const download = vi.fn(async () => { throw new Error(`Unexpected network request`) })
    const loaded = await loadOfflinePack({
      storage: {
        exists: async path => stored.has(path),
        readBinary: async path => stored.get(path)!,
        writeBinary: async (path, data) => { stored.set(path, data) },
        remove: async (path) => { stored.delete(path) },
      },
      path,
      expected: { sha256: createHash(`sha256`).update(bytes).digest(`hex`), size: bytes.length },
      download,
    })
    expect(download).not.toHaveBeenCalled()
    expect(loaded.info.appVersion).toBeTruthy()
    const html = Buffer.from(loaded.files.get(`index.html`)!).toString(`utf8`)
    expect(html).not.toMatch(/href=["']\.?\/(?:guide|legacy)[/"']/)
    const scripts = [...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)].map(([, src]) => src)
    expect(scripts.length).toBeGreaterThan(0)
    const origin = `http://127.0.0.1`
    for (const src of scripts) {
      const url = new URL(src, origin)
      expect(url.origin).toBe(origin)
      expect(loaded.files.has(url.pathname.slice(1))).toBe(true)
    }
    expect(loaded.files.has(`THIRD_PARTY_NOTICES.md`)).toBe(true)
    expect([...loaded.files.keys()].some(path => path.startsWith(`static/mathjax/sre/`))).toBe(false)
    expect(loaded.files.has(`static/mathjax/tex-svg.js`)).toBe(true)

    const server = await createStaticServer({ files: loaded.files, port: 0 })
    try {
      const status = await new Promise<number>((resolve, reject) => {
        http.get({ host: `127.0.0.1`, port: server.port, path: `/`, headers: { host: `127.0.0.1:${server.port}` } }, (res) => {
          res.resume()
          res.on(`end`, () => resolve(res.statusCode ?? 0))
        }).on(`error`, reject)
      })
      expect(status).toBe(200)
    }
    finally {
      await server.close()
    }
  })
})
