import type { FastifyRequest } from 'fastify'
import type { Db } from './db'
import type { ObjectStorage } from './storage'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { ApiError } from './accounts'
import { isLocalDiskStorage, isMutableStorage, PUBLIC_OBJECT_KEY } from './storage'

interface UploadGrant {
  objectKey: string
  ownerId: string
  maxSize: number
  mime: string
  exp: number
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

function sign(policy: string, secret: string) {
  return createHmac(`sha256`, secret).update(`mobi-local-upload:${policy}`).digest()
}

export function createLocalUploadForm(origin: string, route: string, secret: string, grant: UploadGrant) {
  const policy = Buffer.from(JSON.stringify(grant)).toString(`base64url`)
  return {
    url: `${origin}${route}`,
    fields: {
      "key": grant.objectKey,
      'Content-Type': grant.mime,
      policy,
      'x-oss-signature': sign(policy, secret).toString(`hex`),
    },
  }
}

function verify(fields: Map<string, string>, secret: string, now: Date): UploadGrant {
  const invalid = () => new ApiError(403, `UPLOAD_GRANT`, `上传签名无效或已过期`)
  const policy = fields.get(`policy`) ?? ``
  const signature = fields.get(`x-oss-signature`) ?? ``
  if (!/^[\da-f]{64}$/.test(signature) || !policy || !timingSafeEqual(sign(policy, secret), Buffer.from(signature, `hex`)))
    throw invalid()
  const grant = JSON.parse(Buffer.from(policy, `base64url`).toString()) as UploadGrant
  if (grant.exp <= now.getTime() || !PUBLIC_OBJECT_KEY.test(grant.objectKey)
    || fields.get(`key`) !== grant.objectKey) {
    throw invalid()
  }
  return grant
}

export async function receiveLocalUpload(input: {
  request: FastifyRequest
  db: Db
  storage: ObjectStorage
  secret: string
  now: () => Date
  matchesMagic: (mime: string, bytes: Buffer) => boolean
}) {
  const fields = new Map<string, string>()
  let file: Buffer | undefined
  let grant: UploadGrant | undefined
  for await (const part of input.request.parts()) {
    if (part.type === `field`) {
      if (file || fields.has(part.fieldname) || part.valueTruncated || part.fieldnameTruncated)
        throw new ApiError(400, `BAD_FORM`, `上传表单格式不正确`)
      fields.set(part.fieldname, String(part.value))
      continue
    }

    grant = verify(fields, input.secret, input.now())
    if (part.fieldname !== `file` || file || part.mimetype !== grant.mime || fields.get(`Content-Type`) !== grant.mime)
      throw new ApiError(415, `BAD_MIME`, `图片类型与签名不符`)
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of part.file) {
      size += chunk.length
      if (size > grant.maxSize)
        throw new ApiError(413, `BAD_SIZE`, `图片大小超过上传限额`)
      chunks.push(chunk)
    }
    if (part.file.truncated || !size)
      throw new ApiError(413, `BAD_SIZE`, `图片大小超出允许范围`)
    const bytes = Buffer.concat(chunks, size)
    if (!input.matchesMagic(grant.mime, bytes))
      throw new ApiError(415, `BAD_IMAGE`, `图片内容与类型不符`)
    file = bytes
  }
  if (!file || !grant) {
    verify(fields, input.secret, input.now())
    throw new ApiError(400, `BAD_FORM`, `上传表单缺少图片`)
  }

  const { objectKey, ownerId, mime, maxSize } = verify(fields, input.secret, input.now())
  const bytes = file
  const { db, storage } = input
  await db.transaction(async (tx) => {
    const pending = await tx.query(
      `select id from assets where object_key = $1 and user_id = $2 and mime = $3
       and size_bytes = $4 and status = 'pending' and purged_at is null for update`,
      [objectKey, ownerId, mime, maxSize],
    )
    if (!pending.rows.length || await storage.head(objectKey))
      throw new ApiError(409, `BAD_STATE`, `上传预约已使用或失效`)
    if (isLocalDiskStorage(storage)) {
      try {
        await storage.put(objectKey, bytes, mime, { exclusive: true })
      }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === `EEXIST`)
          throw new ApiError(409, `BAD_STATE`, `图片已上传`)
        throw error
      }
    }
    else if (isMutableStorage(storage)) {
      storage.put(objectKey, { size: bytes.length, mime, body: bytes })
    }
  })
}
