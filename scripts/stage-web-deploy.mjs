import { copyFileSync, mkdirSync, readdirSync, utimesSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// v1 的过滤规则不支持目录路径；用临时目录分离资源，避免重复上传或提前切换入口。
export function stageWebDeploy(source, stage, version) {
  mkdirSync(join(stage, `static`), { recursive: true })
  mkdirSync(join(stage, `resources`), { recursive: true })
  function visit(directory, prefix = ``) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const relative = join(prefix, entry.name)
      if (relative === `guide` || (entry.name === `index.html` && !relative.startsWith(`static/`)))
        continue
      const path = join(directory, entry.name)
      if (entry.isDirectory()) {
        visit(path, relative)
      }
      else if (entry.isFile()) {
        const immutable = relative.startsWith(`static/`)
        const target = join(stage, immutable ? relative : join(`resources`, relative))
        mkdirSync(dirname(target), { recursive: true })
        copyFileSync(path, target)
        // OSS 对象的 Last-Modified 晚于 epoch；v1 --update 因此跳过已有对象。
        if (immutable && version === 1)
          utimesSync(target, new Date(0), new Date(0))
      }
    }
  }
  visit(source)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  stageWebDeploy(resolve(process.argv[2]), resolve(process.argv[3]), Number(process.argv[4]))
