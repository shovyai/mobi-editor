import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const read = (path: string) => readFileSync(resolve(root, path), `utf8`)

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const sources = walk(resolve(root, `apps/web/src`))
  .filter(path => /\.(?:vue|ts|css|less)$/.test(path))
  .map(path => ({ rel: relative(root, path), text: readFileSync(path, `utf8`) }))

describe(`radix-vue 已迁到 reka-ui`, () => {
  it(`源码里不再引用 radix-vue，也不再用 --radix-* 变量和 data-radix-* 属性`, () => {
    const bad = sources.flatMap(({ rel, text }) =>
      text.split(`\n`)
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => /radix-vue|--radix-|data-radix-/.test(line))
        .map(({ index }) => `${rel}:${index + 1}`))
    expect(bad).toEqual([])
  })

  it(`apps/web 的依赖里没有 radix-vue，锁文件里也没有`, () => {
    const pkg = JSON.parse(read(`apps/web/package.json`))
    expect(Object.keys(pkg.dependencies)).not.toContain(`radix-vue`)
    expect(Object.keys(pkg.dependencies)).toContain(`reka-ui`)
    expect(read(`pnpm-lock.yaml`)).not.toMatch(/radix-vue/)
  })

  it(`switch 用 reka-ui 的 v-model / update:modelValue，不再写 checked / update:checked`, () => {
    const bad = sources
      .filter(({ rel }) => rel.endsWith(`.vue`))
      .flatMap(({ rel, text }) => [...text.matchAll(/<Switch\b(?:[^>"']|"[^"]*"|'[^']*')*>/g)]
        .filter(m => /(?:^|\s)(?::checked|v-model:checked|@update:checked)\b/.test(m[0]))
        .map(m => `${rel}: ${m[0].replace(/\s+/g, ` `).slice(0, 90)}`))
    expect(bad).toEqual([])
  })
})
