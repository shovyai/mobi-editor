import { createHmac } from 'node:crypto'

export function hmacSha256(key: string | Buffer, data: string) {
  return createHmac(`sha256`, key).update(data, `utf8`).digest()
}

export function ossSigningKey(accessKeySecret: string, dateStamp: string, region: string) {
  const dateKey = hmacSha256(`aliyun_v4${accessKeySecret}`, dateStamp)
  const regionKey = hmacSha256(dateKey, region)
  const serviceKey = hmacSha256(regionKey, `oss`)
  return hmacSha256(serviceKey, `aliyun_v4_request`)
}

export function signOssPostPolicy(input: {
  accessKeySecret: string
  dateStamp: string
  region: string
  policy: Record<string, unknown>
}) {
  const policyJson = JSON.stringify(input.policy)
  const stringToSign = Buffer.from(policyJson, `utf8`).toString(`base64`)
  const signature = createHmac(`sha256`, ossSigningKey(input.accessKeySecret, input.dateStamp, input.region))
    .update(stringToSign, `utf8`)
    .digest(`hex`)
  return { policyJson, stringToSign, signature }
}

export interface PostObjectForm {
  url: string
  fields: {
    "key": string
    "policy": string
    'x-oss-signature-version': `OSS4-HMAC-SHA256`
    'x-oss-credential': string
    'x-oss-date': string
    'x-oss-signature': string
    'Content-Type': string
    'Cache-Control': string
    'Content-Disposition': string
    "success_action_status": `201`
  }
}

function compactTimestamp(now: Date) {
  return now.toISOString().replace(/[-:]/g, ``).replace(/\.\d{3}/, ``)
}

export function createPostObjectForm(input: {
  accessKeyId: string
  accessKeySecret: string
  region: string
  bucket: string
  key: string
  mime: string
  maxBytes: number
  now?: Date
}): PostObjectForm {
  const now = input.now ?? new Date()
  const amzDate = compactTimestamp(now)
  const dateStamp = amzDate.slice(0, 8)
  const region = input.region.replace(/^oss-/, ``)
  const credential = `${input.accessKeyId}/${dateStamp}/${region}/oss/aliyun_v4_request`
  const expiration = new Date(now.getTime() + 10 * 60 * 1000).toISOString()
  const policy = {
    expiration,
    conditions: [
      { bucket: input.bucket },
      { 'x-oss-signature-version': `OSS4-HMAC-SHA256` },
      { 'x-oss-credential': credential },
      { 'x-oss-date': amzDate },
      [`eq`, `$key`, input.key],
      [`content-length-range`, 1, input.maxBytes],
      [`eq`, `$Content-Type`, input.mime],
      [`eq`, `$Cache-Control`, `public, max-age=31536000, immutable`],
      [`eq`, `$Content-Disposition`, `inline`],
      [`eq`, `$success_action_status`, `201`],
    ],
  }
  const signed = signOssPostPolicy({
    accessKeySecret: input.accessKeySecret,
    dateStamp,
    region,
    policy,
  })
  return {
    url: `https://${input.bucket}.oss-${region}.aliyuncs.com`,
    fields: {
      "key": input.key,
      "policy": signed.stringToSign,
      'x-oss-signature-version': `OSS4-HMAC-SHA256`,
      'x-oss-credential': credential,
      'x-oss-date': amzDate,
      'x-oss-signature': signed.signature,
      'Content-Type': input.mime,
      'Cache-Control': `public, max-age=31536000, immutable`,
      'Content-Disposition': `inline`,
      "success_action_status": `201`,
    },
  }
}
