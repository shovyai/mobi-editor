import type { Readable } from 'node:stream'
import type { AppConfig } from './config'
import { randomUUID } from 'node:crypto'
import { link, mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import OSS from 'ali-oss'

export const PUBLIC_OBJECT_KEY = /^u\/[\w-]+\/\d{4}\/\d{2}\/[\w-]{22}\.(?:jpg|png|gif)$/

export interface StoredObject {
  size: number
  mime: string
  body?: Buffer
  etag?: string
}

export interface ObjectStorage {
  getStream?: (key: string) => Promise<Readable>
  head: (key: string) => Promise<StoredObject | null>
  getRange: (key: string, start: number, end: number) => Promise<Buffer | null>
  delete: (key: string) => Promise<void>
  list: (prefix: string) => Promise<string[]>
}

export interface MutableObjectStorage extends ObjectStorage {
  put: (key: string, meta: StoredObject) => void
}

export function createMemoryStorage(): MutableObjectStorage {
  const objects = new Map<string, StoredObject>()
  return {
    async head(key) {
      const found = objects.get(key)
      if (!found)
        return null
      return { size: found.size, mime: found.mime, body: found.body }
    },
    async getRange(key, start, end) {
      const found = objects.get(key)
      if (!found?.body)
        return null
      return Buffer.from(found.body.subarray(start, end + 1))
    },
    async delete(key) {
      objects.delete(key)
    },
    async list(prefix) {
      return [...objects.keys()].filter(key => key.startsWith(prefix)).sort()
    },
    put(key, meta) {
      objects.set(key, { ...meta })
    },
  }
}

export interface LocalDiskStorage extends ObjectStorage {
  getStream: (key: string) => Promise<Readable>
  put: (key: string, body: Buffer, mime: string, options?: { exclusive: boolean }) => Promise<void>
}

export function isLocalDiskStorage(storage: ObjectStorage): storage is LocalDiskStorage {
  return !!storage.getStream && `put` in storage
}

export function isMutableStorage(storage: ObjectStorage): storage is MutableObjectStorage {
  return `put` in storage && !isLocalDiskStorage(storage)
}

function storedPath(root: string, key: string) {
  if (!key.split(`/`).every(part => /^[\w-]+(?:\.[\w-]+)*$/.test(part)) || key.endsWith(`.mime`))
    throw new Error(`Invalid storage key`)
  return join(root, ...key.split(`/`))
}

function missing(error: unknown) {
  return (error as NodeJS.ErrnoException).code === `ENOENT`
}

export function createLocalDiskStorage(root: string): LocalDiskStorage {
  const base = resolve(root)

  async function listFiles(dir: string, prefix: string, keys: string[]) {
    const entries = await readdir(dir, { withFileTypes: true }).catch((error: unknown) => {
      if (missing(error))
        return []
      throw error
    })
    for (const entry of entries) {
      const key = prefix + entry.name
      if (entry.isDirectory())
        await listFiles(join(dir, entry.name), `${key}/`, keys)
      else if (entry.isFile() && !entry.name.startsWith(`.`) && !key.endsWith(`.mime`))
        keys.push(key)
    }
  }

  return {
    async head(key) {
      const path = storedPath(base, key)
      try {
        const info = await stat(path, { bigint: true })
        if (!info.isFile())
          return null
        const inferred = key.endsWith(`.jpg`) ? `image/jpeg` : key.endsWith(`.png`) ? `image/png` : key.endsWith(`.gif`) ? `image/gif` : `application/octet-stream`
        const mime = await readFile(`${path}.mime`, `utf8`).catch((error: unknown) => {
          if (missing(error))
            return inferred
          throw error
        })
        return { size: Number(info.size), mime: mime.trim(), etag: `${info.ino}-${info.size}-${info.mtimeNs}` }
      }
      catch (error) {
        if (missing(error))
          return null
        throw error
      }
    },
    async getRange(key, start, end) {
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start)
        return null
      const path = storedPath(base, key)
      try {
        const file = await open(path, `r`)
        try {
          const { size } = await file.stat()
          const length = Math.min(end + 1, size) - start
          if (length <= 0)
            return Buffer.alloc(0)
          const buffer = Buffer.allocUnsafe(length)
          let offset = 0
          while (offset < length) {
            const { bytesRead } = await file.read(buffer, offset, length - offset, start + offset)
            if (!bytesRead)
              break
            offset += bytesRead
          }
          return buffer.subarray(0, offset)
        }
        finally {
          await file.close()
        }
      }
      catch (error) {
        if (missing(error))
          return null
        throw error
      }
    },
    async getStream(key) {
      const file = await open(storedPath(base, key), `r`)
      return file.createReadStream()
    },
    async put(key, body, mime, options) {
      const path = storedPath(base, key)
      const directory = dirname(path)
      await mkdir(directory, { recursive: true })
      const temporary = join(directory, `.${randomUUID()}.tmp`)
      try {
        await writeFile(temporary, body, { flag: `wx` })
        await writeFile(`${temporary}.mime`, mime, { flag: `wx` })
        if (options?.exclusive)
          await link(temporary, path)
        else
          await rename(temporary, path)
        await rename(`${temporary}.mime`, `${path}.mime`)
      }
      finally {
        await Promise.all([rm(temporary, { force: true }), rm(`${temporary}.mime`, { force: true })])
      }
    },
    async delete(key) {
      const path = storedPath(base, key)
      await Promise.all([rm(path, { force: true }), rm(`${path}.mime`, { force: true })])
    },
    async list(prefix) {
      const keys: string[] = []
      const directory = prefix.slice(0, prefix.lastIndexOf(`/`) + 1)
      const path = directory ? storedPath(base, directory.slice(0, -1)) : base
      await listFiles(path, directory, keys)
      return keys.filter(key => key.startsWith(prefix)).sort()
    },
  }
}

function errorStatus(error: unknown) {
  if (!error || typeof error !== `object`)
    return 0
  const record = error as { status?: number, statusCode?: number }
  return record.status ?? record.statusCode ?? 0
}

export function createAliyunStorage(config: AppConfig): ObjectStorage {
  const client = new OSS({
    region: `oss-${config.ossRegion}`,
    accessKeyId: config.ossAccessKeyId,
    accessKeySecret: config.ossAccessKeySecret,
    bucket: config.ossBucket,
    authorizationV4: true,
  })

  return {
    async getRange(key, start, end) {
      try {
        const result = await client.get(key, {
          headers: { Range: `bytes=${start}-${end}` },
        })
        const content = result.content
        if (!content)
          return null
        return Buffer.isBuffer(content) ? content : Buffer.from(content)
      }
      catch (error) {
        const status = errorStatus(error)
        if (status === 404 || status === 416)
          return null
        throw new Error(`读取对象内容失败`)
      }
    },
    async head(key) {
      try {
        const result = await client.head(key)
        const headers = result.res.headers
        const mime = String(headers[`content-type`] ?? ``).split(`;`)[0].trim()
        return {
          size: Number(headers[`content-length`] ?? 0),
          mime,
        }
      }
      catch (error) {
        if (errorStatus(error) === 404)
          return null
        throw new Error(`读取对象信息失败`)
      }
    },
    async delete(key) {
      try {
        await client.delete(key)
      }
      catch (error) {
        if (errorStatus(error) === 404)
          return
        throw new Error(`删除对象失败`)
      }
    },
    async list(prefix) {
      const keys: string[] = []
      let marker: string | undefined
      do {
        const page = await client.list({
          prefix,
          marker,
          'max-keys': 1000,
        }, {})
        for (const item of page.objects ?? [])
          keys.push(item.name)
        marker = page.isTruncated ? page.nextMarker : undefined
      } while (marker)
      return keys
    },
  }
}
