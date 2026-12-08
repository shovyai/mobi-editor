// @vitest-environment node
import type { PackStorage } from '../apps/obsidian/src/offline-pack'
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { encodeArchive } from '../apps/obsidian/scripts/offline-archive.mjs'
import { loadOfflinePack, matchesExpected, offlinePackUrl, sha256Hex } from '../apps/obsidian/src/offline-pack'

function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
}

const pack = encodeArchive([
  { path: `index.html`, data: Buffer.from(`<h1>ok</h1>`) },
  { path: `VERSION.json`, data: Buffer.from(JSON.stringify({ appVersion: `4.1.0`, telemetry: false })) },
])
const packBytes = toArrayBuffer(pack)
const expected = { sha256: createHash(`sha256`).update(pack).digest(`hex`), size: pack.length }

function memoryStorage(initial: Record<string, ArrayBuffer> = {}) {
  const files = new Map(Object.entries(initial))
  const storage: PackStorage = {
    exists: async path => files.has(path),
    readBinary: async path => files.get(path)!,
    writeBinary: async (path, data) => { files.set(path, data) },
    remove: async (path) => { files.delete(path) },
  }
  return { storage, files }
}

describe(`离线包下载与校验`, () => {
  it(`下载地址指向本插件自己的 Release，使用 obsidian-v 标签`, () => {
    expect(offlinePackUrl(`0.1.1`)).toBe(`https://github.com/shovyai/mobi-editor/releases/download/obsidian-v0.1.1/mobi-offline.bin`)
  })

  it(`sha256Hex 与 node:crypto 一致`, async () => {
    expect(await sha256Hex(packBytes)).toBe(expected.sha256)
  })

  it(`本地没有：下载、校验通过、写入插件目录`, async () => {
    const { storage, files } = memoryStorage()
    const loaded = await loadOfflinePack({ storage, path: `p/mobi-offline.bin`, expected, download: async () => packBytes })
    expect(loaded.downloaded).toBe(true)
    expect(loaded.info.appVersion).toBe(`4.1.0`)
    expect(files.has(`p/mobi-offline.bin`)).toBe(true)
  })

  it(`本地有且校验通过：不再下载`, async () => {
    const path = `.obsidian/plugins/mobi/mobi-offline.bin`
    const { storage } = memoryStorage({ [path]: packBytes })
    const download = vi.fn(async () => packBytes)
    const loaded = await loadOfflinePack({ storage, path, expected, download })
    expect(loaded.downloaded).toBe(false)
    expect(loaded.files.has(`index.html`)).toBe(true)
    expect(download).not.toHaveBeenCalled()
  })

  it(`本地文件被改过：删掉并重新下载`, async () => {
    const tampered = toArrayBuffer(Buffer.from(`not the pack`))
    const { storage, files } = memoryStorage({ 'p/mobi-offline.bin': tampered })
    const loaded = await loadOfflinePack({ storage, path: `p/mobi-offline.bin`, expected, download: async () => packBytes })
    expect(loaded.downloaded).toBe(true)
    expect(files.get(`p/mobi-offline.bin`)).toBe(packBytes)
  })

  it(`下载内容校验失败：丢弃，不落盘`, async () => {
    const { storage, files } = memoryStorage()
    const evil = encodeArchive([{ path: `index.html`, data: Buffer.from(`<script>evil</script>`) }])
    await expect(loadOfflinePack({ storage, path: `p/mobi-offline.bin`, expected, download: async () => toArrayBuffer(evil) })).rejects.toThrow(/校验失败/)
    expect(files.size).toBe(0)
  })

  it(`大小对但内容不同也拒绝`, async () => {
    const sameSize = toArrayBuffer(Buffer.alloc(pack.length, 1))
    expect(await matchesExpected(sameSize, expected)).toBe(false)
  })

  it(`构建时没带离线包：直接报错，不联网`, async () => {
    const { storage } = memoryStorage()
    let downloads = 0
    await expect(loadOfflinePack({ storage, path: `p`, expected: { sha256: ``, size: 0 }, download: async () => { downloads++; return packBytes } })).rejects.toThrow(/没有附带离线包/)
    expect(downloads).toBe(0)
  })
})
