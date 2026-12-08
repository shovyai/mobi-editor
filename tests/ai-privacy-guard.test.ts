import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const srcRoot = path.resolve(__dirname, `../apps/web/src`)
/** 唯一允许引用遥测的 AI 文件：只上报改写 / 审阅的次数和结果，见下面的专项断言 */
const TELEMETRY_EXCEPTION = `composables/useAiRewrite.ts`

function listFiles(dir: string): string[] {
  if (!existsSync(dir))
    return []
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? listFiles(full) : [full]
  })
}

function aiFiles() {
  const dirs = [`services/ai`, `utils/ai`, `components/ai`].flatMap(dir => listFiles(path.join(srcRoot, dir)))
  const composables = listFiles(path.join(srcRoot, `composables`)).filter(file => path.basename(file).startsWith(`useAi`))
  return [...dirs, ...composables]
}

describe(`隐私守卫`, () => {
  it(`代码不引用遥测，也不写日志（避免正文和 key 被带出去）；唯一例外见下一条`, () => {
    for (const file of aiFiles()) {
      const source = readFileSync(file, `utf8`)
      if (path.relative(srcRoot, file) !== TELEMETRY_EXCEPTION)
        expect(source, `${file} 引用了遥测`).not.toMatch(/telemetry|trackEvent/iu)
      expect(source, `${file} 里有 console 调用`).not.toMatch(/console\./u)
    }
  })

  it(`2026-10-17 起 useAiRewrite 只能上报「次数和结果」：事件限定为 ai_rewrite / ai_review，属性只走枚举构造函数`, () => {
    const source = readFileSync(path.join(srcRoot, TELEMETRY_EXCEPTION), `utf8`)
    const calls = [...source.matchAll(/trackEvent\(([^,]+),[ \t]*(\S[^\n]*)\)[ \t]*$/gmu)]
    expect(calls.length).toBeGreaterThan(0)
    for (const [, event, props] of calls) {
      expect([`\`ai_rewrite\``, `\`ai_review\``]).toContain(event.trim())
      expect(props, `${event} 的属性必须来自枚举构造函数`).toMatch(/^ai(?:Rewrite|Review)Props\(/u)
    }
    expect(source.match(/trackEvent\(/gu)?.length).toBe(calls.length)
    const imports = [...source.matchAll(/from '(@\/utils\/telemetry[^']*)'/gu)].map(match => match[1]).sort()
    expect(imports).toEqual([`@/utils/telemetry`, `@/utils/telemetry-events`])
    const builders = readFileSync(path.join(srcRoot, `utils/telemetry-events.ts`), `utf8`)
    for (const banned of [`model`, `prompt`, `apiKey`, `baseUrl`, `provider`, `text`, `content`])
      expect(builders, `埋点构造函数里不能出现 ${banned}`).not.toMatch(new RegExp(`\\b${banned}\\b`, `iu`))
  })

  it(`保存 key 的存储键只出现在 config-store.ts`, () => {
    const holders = listFiles(srcRoot)
      .filter(file => /\.(?:ts|vue)$/u.test(file))
      .filter(file => readFileSync(file, `utf8`).includes(`MOBI__ai_config`))
      .map(file => path.relative(srcRoot, file))
    expect(holders).toEqual([`services/ai/config-store.ts`])
  })

  it(`网络调用标识只允许在 services/ai/client.ts 里`, () => {
    for (const file of aiFiles()) {
      const source = readFileSync(file, `utf8`)
      const relativePath = path.relative(srcRoot, file)
      if (relativePath !== `services/ai/client.ts`) {
        expect(source, `${file} 里有 fetch`).not.toMatch(/\bfetch\b/u)
        expect(source, `${file} 里有 sendBeacon`).not.toMatch(/\bsendBeacon\b/u)
        expect(source, `${file} 里有 XMLHttpRequest`).not.toMatch(/\bXMLHttpRequest\b/u)
        expect(source, `${file} 里有 WebSocket`).not.toMatch(/\bWebSocket\b/u)
      }
    }
  })

  it(`localStorage 只允许在 services/ai/config-store.ts 里`, () => {
    for (const file of aiFiles()) {
      const source = readFileSync(file, `utf8`)
      const relativePath = path.relative(srcRoot, file)
      if (relativePath !== `services/ai/config-store.ts`) {
        expect(source, `${file} 里有 localStorage`).not.toMatch(/\blocalstorage\b/iu)
      }
    }
  })
})
