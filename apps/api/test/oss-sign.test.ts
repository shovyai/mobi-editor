import { describe, expect, it } from 'vitest'
import { createPostObjectForm, signOssPostPolicy } from '../src/oss-sign'

describe(`oss PostObject V4 regression`, () => {
  it(`锁住派生顺序，避免签名实现自己漂掉`, () => {
    // 阿里云文档 https://help.aliyun.com/zh/oss/developer-reference/signature-version-4-recommend
    // 印出的 signature 来自环境变量里的 AccessKeySecret，页面没有给出可复现的密钥。
    // 因此这里只锁回归向量。真实上传见 infra/api/OSS-CDN.md 的所有者步骤。
    const credential = `AKIDEXAMPLE/20241203/cn-hangzhou/oss/aliyun_v4_request`
    const signed = signOssPostPolicy({
      accessKeySecret: `oss-post-v4-example-secret`,
      dateStamp: `20241203`,
      region: `cn-hangzhou`,
      policy: {
        expiration: `2024-12-03T13:00:00.000Z`,
        conditions: [
          { bucket: `examplebucket` },
          { 'x-oss-signature-version': `OSS4-HMAC-SHA256` },
          { 'x-oss-credential': credential },
          { 'x-oss-date': `20241203T121212Z` },
          [`content-length-range`, 1, 10],
          [`eq`, `$success_action_status`, `201`],
          [`starts-with`, `$key`, `user/eric/`],
        ],
      },
    })
    expect(signed.stringToSign).toBe(`eyJleHBpcmF0aW9uIjoiMjAyNC0xMi0wM1QxMzowMDowMC4wMDBaIiwiY29uZGl0aW9ucyI6W3siYnVja2V0IjoiZXhhbXBsZWJ1Y2tldCJ9LHsieC1vc3Mtc2lnbmF0dXJlLXZlcnNpb24iOiJPU1M0LUhNQUMtU0hBMjU2In0seyJ4LW9zcy1jcmVkZW50aWFsIjoiQUtJREVYQU1QTEUvMjAyNDEyMDMvY24taGFuZ3pob3Uvb3NzL2FsaXl1bl92NF9yZXF1ZXN0In0seyJ4LW9zcy1kYXRlIjoiMjAyNDEyMDNUMTIxMjEyWiJ9LFsiY29udGVudC1sZW5ndGgtcmFuZ2UiLDEsMTBdLFsiZXEiLCIkc3VjY2Vzc19hY3Rpb25fc3RhdHVzIiwiMjAxIl0sWyJzdGFydHMtd2l0aCIsIiRrZXkiLCJ1c2VyL2VyaWMvIl1dfQ==`)
    expect(signed.signature).toBe(`c9392ad782b9d6a73597ea9bf62e8321609a4eb8fff87103729edaac86adfe8b`)
  })

  it(`上传表单限制 key、类型、大小，并在 10 分钟后过期`, () => {
    const now = new Date(`2024-12-03T12:12:12.000Z`)
    const form = createPostObjectForm({
      accessKeyId: `AKIDEXAMPLE`,
      accessKeySecret: `oss-post-v4-example-secret`,
      region: `cn-hangzhou`,
      bucket: `example-img-bucket`,
      key: `u/slug/2024/12/abcdefghijklmnopqrstuv.png`,
      mime: `image/png`,
      maxBytes: 2048,
      now,
    })
    const policy = JSON.parse(Buffer.from(form.fields.policy, `base64`).toString(`utf8`)) as {
      expiration: string
      conditions: unknown[]
    }
    expect(form.url).toBe(`https://example-img-bucket.oss-cn-hangzhou.aliyuncs.com`)
    expect(form.fields[`x-oss-signature-version`]).toBe(`OSS4-HMAC-SHA256`)
    expect(form.fields[`x-oss-signature`]).toMatch(/^[a-f0-9]{64}$/)
    expect(form.fields.key).toBe(`u/slug/2024/12/abcdefghijklmnopqrstuv.png`)
    expect(policy.expiration).toBe(`2024-12-03T12:22:12.000Z`)
    expect(policy.conditions).toContainEqual([`eq`, `$key`, form.fields.key])
    expect(policy.conditions).toContainEqual([`content-length-range`, 1, 2048])
    expect(policy.conditions).toContainEqual([`eq`, `$Content-Type`, `image/png`])
    expect(policy.conditions).toContainEqual([`eq`, `$Cache-Control`, `public, max-age=31536000, immutable`])
    expect(policy.conditions).toContainEqual([`eq`, `$Content-Disposition`, `inline`])
    expect(form.fields[`Cache-Control`]).toBe(`public, max-age=31536000, immutable`)
    expect(policy.conditions).toContainEqual({ bucket: `example-img-bucket` })
  })
})
