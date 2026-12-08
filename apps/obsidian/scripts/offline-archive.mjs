import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib'

/** 自定义归档：MAGIC + brotli(重复条目：u32be pathLen + path + u32be dataLen + data) */
export const ARCHIVE_MAGIC = Buffer.from(`MOBIOL2\n`)

/**
 * @param {string} rootDir
 * @param {(relativePath: string) => boolean} [skip] 返回 true 的相对路径不进归档
 */
export async function collectFiles(rootDir, skip) {
  /** @type {{ path: string, data: Buffer }[]} */
  const files = []
  async function walk(dir) {
    for (const name of await readdir(dir)) {
      const full = join(dir, name)
      const info = await stat(full)
      if (info.isDirectory()) {
        await walk(full)
        continue
      }
      const rel = relative(rootDir, full).split(sep).join(`/`)
      if (skip?.(rel))
        continue
      files.push({ path: rel, data: await readFile(full) })
    }
  }
  await walk(rootDir)
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  return files
}

/**
 * @param {{ path: string, data: Buffer | Uint8Array }[]} files
 * @returns {Buffer}
 */
export function encodeArchiveBody(files) {
  const chunks = []
  for (const file of files) {
    const pathBuf = Buffer.from(file.path, `utf8`)
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data)
    const header = Buffer.alloc(8)
    header.writeUInt32BE(pathBuf.length, 0)
    header.writeUInt32BE(data.length, 4)
    chunks.push(header, pathBuf, data)
  }
  return Buffer.concat(chunks)
}

/** 条目已排好序、brotli 参数固定，同样的输入得到同样的字节 */
export function encodeArchive(files) {
  const body = encodeArchiveBody(files)
  const packed = brotliCompressSync(body, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_LGWIN]: 24,
      [constants.BROTLI_PARAM_SIZE_HINT]: body.length,
    },
  })
  return Buffer.concat([ARCHIVE_MAGIC, packed])
}

/**
 * @param {Buffer | Uint8Array} archive
 * @returns {Map<string, Uint8Array>}
 */
export function unpackOfflineArchive(archive) {
  const buf = Buffer.isBuffer(archive) ? archive : Buffer.from(archive)
  if (buf.length < ARCHIVE_MAGIC.length || !buf.subarray(0, ARCHIVE_MAGIC.length).equals(ARCHIVE_MAGIC))
    throw new Error(`离线包格式无效`)
  const body = brotliDecompressSync(buf.subarray(ARCHIVE_MAGIC.length))
  const files = new Map()
  let offset = 0
  while (offset < body.length) {
    if (offset + 8 > body.length)
      throw new Error(`离线包已截断`)
    const pathLen = body.readUInt32BE(offset)
    const dataLen = body.readUInt32BE(offset + 4)
    offset += 8
    if (offset + pathLen + dataLen > body.length)
      throw new Error(`离线包已截断`)
    const path = body.subarray(offset, offset + pathLen).toString(`utf8`)
    offset += pathLen
    if (!path || path.includes(`\0`) || path.startsWith(`/`) || path.split(`/`).includes(`..`))
      throw new Error(`离线包路径无效：${path}`)
    files.set(path, new Uint8Array(body.subarray(offset, offset + dataLen)))
    offset += dataLen
  }
  return files
}

/**
 * @param {string} rootDir
 * @param {string} outFile
 * @param {(relativePath: string) => boolean} [skip]
 */
export async function packOfflineDirectory(rootDir, outFile, skip) {
  const files = await collectFiles(rootDir, skip)
  const archive = encodeArchive(files)
  await mkdir(dirname(outFile), { recursive: true })
  await writeFile(outFile, archive)
  return { fileCount: files.length, bytes: archive.length }
}
