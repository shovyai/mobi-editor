// @vitest-environment node
import http from 'node:http'
import { brotliCompressSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { ARCHIVE_MAGIC, encodeArchive, encodeArchiveBody, unpackOfflineArchive as unpackFromScript } from '../apps/obsidian/scripts/offline-archive.mjs'
import { readOfflineVersion, unpackOfflineArchive } from '../apps/obsidian/src/offline-archive'
import { createStaticServer, memoryPathOf } from '../apps/obsidian/src/static-server'

describe(`离线归档`, () => {
  it(`打包后再解开得到相同文件`, () => {
    const archive = encodeArchive([
      { path: `index.html`, data: Buffer.from(`<h1>ok</h1>`) },
      { path: `VERSION.json`, data: Buffer.from(JSON.stringify({ appVersion: `4.1.0`, telemetry: false })) },
    ])
    const files = unpackOfflineArchive(archive)
    expect(Buffer.from(files.get(`index.html`)!).toString(`utf8`)).toBe(`<h1>ok</h1>`)
    expect(readOfflineVersion(files)?.appVersion).toBe(`4.1.0`)
    expect(unpackFromScript(archive).size).toBe(2)
  })

  it(`同样的输入得到同样的字节（发布产物可复现）`, () => {
    const input = [{ path: `a.txt`, data: Buffer.from(`a`.repeat(1000)) }, { path: `b.txt`, data: Buffer.from(`b`) }]
    expect(encodeArchive(input).equals(encodeArchive(input))).toBe(true)
  })

  it(`拒绝路径穿越`, () => {
    const body = encodeArchiveBody([{ path: `../secret`, data: Buffer.from(`x`) }])
    const archive = Buffer.concat([ARCHIVE_MAGIC, brotliCompressSync(body)])
    expect(() => unpackOfflineArchive(archive)).toThrow(/路径无效/)
  })

  it(`拒绝旧格式和乱码`, () => {
    expect(() => unpackOfflineArchive(Buffer.from(`MOBIOL1\nxxxx`))).toThrow(/格式无效/)
    expect(() => unpackOfflineArchive(Buffer.from(`hello`))).toThrow(/格式无效/)
  })

  it(`拒绝截断的归档`, () => {
    const body = encodeArchiveBody([{ path: `index.html`, data: Buffer.from(`<h1>ok</h1>`) }])
    const archive = Buffer.concat([ARCHIVE_MAGIC, brotliCompressSync(body.subarray(0, body.length - 3))])
    expect(() => unpackOfflineArchive(archive)).toThrow(/截断/)
  })
})

describe(`内存静态服务`, () => {
  it(`memoryPathOf 映射根路径`, () => {
    expect(memoryPathOf(`/`)).toBe(`index.html`)
    expect(memoryPathOf(`/static/a.js`)).toBe(`static/a.js`)
    expect(memoryPathOf(`/../x`)).toBeNull()
  })

  it(`从内存 map 提供文件`, async () => {
    const files = new Map<string, Uint8Array>([
      [`index.html`, new TextEncoder().encode(`<h1>mem</h1>`)],
      [`static/a.js`, new TextEncoder().encode(`1`)],
    ])
    const server = await createStaticServer({ files, port: 0 })
    try {
      const body = await new Promise<string>((resolve, reject) => {
        http.get({ host: `127.0.0.1`, port: server.port, path: `/`, headers: { host: `127.0.0.1:${server.port}` } }, (res) => {
          let text = ``
          res.on(`data`, chunk => (text += chunk))
          res.on(`end`, () => resolve(text))
        }).on(`error`, reject)
      })
      expect(body).toBe(`<h1>mem</h1>`)
    }
    finally {
      await server.close()
    }
  })
})
