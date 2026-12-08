import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { aiReviewProps, aiRewriteProps, draftsSectionProps, imageTransferProps } from '../apps/web/src/utils/telemetry-events'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`v4 事件属性构造`, () => {
  it(`ai_rewrite 只带意图、结果和耗时分桶`, () => {
    expect(aiRewriteProps(`fresh`, `ok`, 12_000)).toEqual({ intent: `fresh`, outcome: `ok`, seconds: `<30` })
    expect(aiRewriteProps(`regenerate`, `cancel`, 95_000)).toEqual({ intent: `regenerate`, outcome: `cancel`, seconds: `30-120` })
    expect(aiRewriteProps(`continue`, `error`, 4_000_000)).toEqual({ intent: `continue`, outcome: `error`, seconds: `1800+` })
  })

  it(`ai_review 和 drafts_section 只带枚举`, () => {
    expect(aiReviewProps(`keep_all`)).toEqual({ action: `keep_all` })
    expect(draftsSectionProps(`images`)).toEqual({ section: `images` })
  })
})

describe(`image_transfer 属性构造`, () => {
  it(`image_transfer 只带枚举和分桶`, () => {
    expect(imageTransferProps(`paste`, false, `FETCH_FORBIDDEN`)).toEqual({ source: `paste`, outcome: `error`, code: `FETCH_FORBIDDEN` })
    expect(imageTransferProps(`link`, true)).toEqual({ source: `link`, outcome: `ok` })
    expect(imageTransferProps(`paste`, false, `SOMETHING_NEW`)).toEqual({ source: `paste`, outcome: `error`, code: `other` })
  })

  it(`成功时即使误传了错误码也不带 code；错误码缺省记为 other`, () => {
    expect(imageTransferProps(`scan`, true, `FETCH_FORBIDDEN`)).toEqual({ source: `scan`, outcome: `ok` })
    expect(imageTransferProps(`scan`, false)).toEqual({ source: `scan`, outcome: `error`, code: `other` })
  })

  it(`错误码里夹带的地址、文件名、域名一律记为 other，不会原样带出`, () => {
    for (const leaked of [`https://a.com/secret.png`, `我的私密稿.png`, `a.com`, `FETCH_FORBIDDEN https://a.com`, `fetch_forbidden`]) {
      const props = imageTransferProps(`scan`, false, leaked)
      expect(props).toEqual({ source: `scan`, outcome: `error`, code: `other` })
      expect(JSON.stringify(props)).not.toContain(`a.com`)
    }
  })

  it(`属性只有 source / outcome / code 三个键，值都是短枚举`, () => {
    for (const props of [imageTransferProps(`scan`, true), imageTransferProps(`scan`, false, `TIMEOUT`), imageTransferProps(`scan`, false, `https://x.y/z.png`)]) {
      expect(Object.keys(props).every(key => [`source`, `outcome`, `code`].includes(key))).toBe(true)
      for (const value of Object.values(props))
        expect(String(value)).toMatch(/^[a-z_-]+$/i)
    }
  })
})

describe(`客户端接线`, () => {
  it(`转存队列的成功与失败各有一处埋点`, () => {
    const store = readSource(`apps/web/src/stores/imageTransfer.ts`)
    expect(store).toContain(`trackEvent(\`image_transfer\``)
  })

  it(`改写、审阅、稿子页分区各有埋点`, () => {
    const rewrite = readSource(`apps/web/src/composables/useAiRewrite.ts`)
    expect(rewrite).toContain(`trackEvent(\`ai_rewrite\``)
    expect(rewrite).toContain(`trackEvent(\`ai_review\``)
    const drafts = readSource(`apps/web/src/views/DraftsView.vue`)
    expect(drafts).toContain(`trackEvent(\`drafts_section\``)
  })

  it(`不把服务商、模型名、提示词带进埋点`, () => {
    const events = readSource(`apps/web/src/utils/telemetry-events.ts`)
    for (const banned of [`model`, `prompt`, `apiKey`, `baseUrl`, `provider`])
      expect(events).not.toContain(banned)
  })
})
