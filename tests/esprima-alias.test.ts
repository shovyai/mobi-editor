import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const viteConfig = readFileSync(resolve(root, `apps/web/vite.config.ts`), `utf8`)
const stubPath = resolve(root, `apps/web/src/utils/esprima-stub.ts`)
const stubError = `esprima 没有打进前端包：不支持 YAML 的 !!js/function 标签`

// front-matter 4 → js-yaml 3 是 CJS，vi.mock 拦不住它里面的 require('esprima')。
// 这里用 require.cache 各加载一份「真 esprima」和「桩 esprima」的 front-matter 来对比。
const requireFromCore = createRequire(resolve(root, `packages/core/package.json`))
const frontMatterPath = requireFromCore.resolve(`front-matter`)
const requireFromFrontMatter = createRequire(frontMatterPath)
const jsYamlPath = requireFromFrontMatter.resolve(`js-yaml`)
const esprimaPath = createRequire(jsYamlPath).resolve(`esprima`)

type FrontMatter = (text: string, options?: { allowUnsafe?: boolean }) => {
  attributes: Record<string, unknown>
  body: string
}

function loadFrontMatter(esprimaExports?: { parse: (...args: unknown[]) => unknown }) {
  const cache = requireFromCore.cache
  const touched = Object.keys(cache).filter(key =>
    key.includes(`/front-matter@`) || key.includes(`/js-yaml@`) || key === esprimaPath,
  )
  const saved = new Map(touched.map(key => [key, cache[key]]))
  for (const key of touched)
    delete cache[key]
  if (esprimaExports) {
    cache[esprimaPath] = {
      id: esprimaPath,
      filename: esprimaPath,
      loaded: true,
      exports: esprimaExports,
      children: [],
      paths: [],
    } as unknown as NodeJS.Module
  }
  try {
    const frontMatter = requireFromCore(`front-matter`) as FrontMatter
    const yaml = requireFromFrontMatter(`js-yaml`) as { load: (source: string) => unknown }
    return { frontMatter, yaml }
  }
  finally {
    for (const key of Object.keys(cache)) {
      if (key.includes(`/front-matter@`) || key.includes(`/js-yaml@`) || key === esprimaPath)
        delete cache[key]
    }
    for (const [key, value] of saved) {
      if (value)
        cache[key] = value
    }
  }
}

const samples: Record<string, string> = {
  没有头部: `# 标题\n\n正文`,
  空头部: `---\n---\n正文`,
  只有分隔线: `---\n正文没有结束分隔线`,
  中文键值: `---\ntitle: 你好\n作者: 墨笔\n---\n\n# 正文`,
  日期: `---\ndate: 2026-10-16\n---\n正文`,
  嵌套对象: `---\nauthor:\n  name: 墨笔\n  links:\n    home: https://editor.example.com\n---\n正文`,
  数组: `---\ntags:\n  - 公众号\n  - Markdown\nnums: [1, 2, 3]\n---\n正文`,
  带引号字符串: `---\ntitle: "他说: \\"你好\\""\nsubtitle: '单引号 # 不是注释'\n---\n正文`,
  Windows换行: `---\r\ntitle: 你好\r\ntags:\r\n  - a\r\n  - b\r\n---\r\n\r\n正文\r\n`,
  布尔和空值: `---\ndraft: false\nempty:\nn: 12.5\n---\n正文`,
  // renderer-impl 只用 parsed.attributes 和 parsed.body
  渲染器用到的字段: `---\ntitle: 墨笔\ndescription: 写完就能贴进公众号\ncover: https://example.com/a.png\n---\n\n# 正文\n\n段落`,
}

describe(`esprima 别名`, () => {
  it(`vite.config.ts 把 esprima 精确匹配到 esprima-stub`, () => {
    expect(viteConfig).toMatch(/find:\s*\/\^esprima\$\//)
    expect(viteConfig).toMatch(/esprima-stub/)
  })

  it(`桩文件存在，parse 被调用时抛出说明性错误`, async () => {
    expect(existsSync(stubPath)).toBe(true)
    const stub = await import(`../apps/web/src/utils/esprima-stub`)
    expect(() => stub.parse(`(function () {})`)).toThrow(stubError)
    expect(() => stub.default.parse(`(function () {})`)).toThrow(stubError)
  })

  describe(`front-matter 在桩 esprima 下与真 esprima 行为一致`, () => {
    for (const [name, text] of Object.entries(samples)) {
      it(`${name}`, async () => {
        const stub = await import(`../apps/web/src/utils/esprima-stub`)
        const real = loadFrontMatter().frontMatter
        const stubbed = loadFrontMatter({ parse: stub.parse }).frontMatter
        expect(stubbed(text)).toEqual(real(text))
      })
    }

    it(`渲染器取的 attributes / body 不是空壳`, async () => {
      const stub = await import(`../apps/web/src/utils/esprima-stub`)
      const stubbed = loadFrontMatter({ parse: stub.parse }).frontMatter
      const result = stubbed(samples.渲染器用到的字段)
      expect(result.attributes).toEqual({
        title: `墨笔`,
        description: `写完就能贴进公众号`,
        cover: `https://example.com/a.png`,
      })
      expect(result.body).toBe(`# 正文\n\n段落`)
    })
  })

  describe(`!!js/function`, () => {
    const text = `---\nfn: !!js/function "function () { return 1 }"\n---\n正文`

    it(`默认的 safeLoad 下本来就会抛错，真 esprima 和桩一样`, async () => {
      const stub = await import(`../apps/web/src/utils/esprima-stub`)
      const real = loadFrontMatter().frontMatter
      const stubbed = loadFrontMatter({ parse: stub.parse }).frontMatter
      expect(() => real(text)).toThrow()
      expect(() => stubbed(text)).toThrow()
      expect(() => stubbed(text)).toThrow(/js\/function/)
    })

    it(`只有显式 allowUnsafe 才会走到 esprima：真的能解析，桩下解析不了（这条路径仓库里没人用）`, async () => {
      const stub = await import(`../apps/web/src/utils/esprima-stub`)
      const real = loadFrontMatter().frontMatter
      const calls: unknown[] = []
      const stubbed = loadFrontMatter({
        parse: (...args: unknown[]) => {
          calls.push(args)
          return stub.parse(...(args as [string]))
        },
      }).frontMatter
      expect(typeof real(text, { allowUnsafe: true }).attributes.fn).toBe(`function`)
      expect(() => stubbed(text, { allowUnsafe: true })).toThrow()
      expect(calls.length).toBeGreaterThan(0)
    })
  })
})
