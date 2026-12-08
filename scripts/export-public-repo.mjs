#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)))
const ignoredParts = new Set(['.git', '.agents', '.claude', 'dist-releases', 'node_modules', 'data', 'skills-lock.json'])
const excludedPaths = new Set(['docs/miniprogram-design.md', 'docs/layout-acceptance-test.md'])
const excludedDirectories = [
  ['docs', 'block-library-new'].join('/'),
  'apps/web/public/legacy',
]
const privateFile = /^(?:\.env(?!\.example$).*|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|.*\.(?:pem|key|crt|cer|cert|p12|pfx|jks|keystore|der))$/i

const privatePatterns = [
  ['ICP registration', /[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼]ICP\s*备\s*\d{6,}/u],
  ['Cloudflare identifier', /(?:cloudflare[_-]?(?:account|zone|database)[_-]?id|account_id|zone_id|database_id)["']?\s*[:=]\s*["']?[\da-f]{8}[\da-f-]{24,28}\b/i],
  ['local home path', /(?<!:)\/Users\/[^/\s<>"'`]+\//i],
  ['private directory', /Documents\/安全(?:[/\s]|$)/u],
  ['Workers deployment', /\b[\w-]+(?:\.[\w-]+)*\.workers\.dev\b/i],
  ['private key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/],
]

function git(args, options = {}) {
  return execFileSync('git', args, {
    cwd: root,
    maxBuffer: 128 * 1024 * 1024,
    ...options,
  })
}

function statIfExists(path) {
  try {
    return lstatSync(path)
  }
  catch (error) {
    if (error.code !== 'ENOENT')
      throw error
  }
}

function contains(parent, path) {
  const difference = relative(parent, path)
  return difference === '' || (!isAbsolute(difference) && difference !== '..' && !difference.startsWith(`..${sep}`))
}

function canonicalPath(path) {
  if (statIfExists(path))
    return realpathSync(path)
  return join(canonicalPath(dirname(path)), relative(dirname(path), path))
}

function outputState(out, force) {
  const stat = statIfExists(out)
  if (!stat)
    return false
  if (!stat.isDirectory() || statIfExists(join(out, '.git')))
    throw new Error('输出路径必须是普通目录，且不能包含 Git 仓库元数据')
  if (!force && readdirSync(out).length > 0)
    throw new Error('输出目录非空。请选择新目录，或明确传入 --force 替换')
  return true
}

function textContent(bytes) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE)
    return bytes.toString('utf16le')
  if (bytes[0] === 0xFE && bytes[1] === 0xFF && bytes.length % 2 === 0)
    return Buffer.from(bytes).swap16().toString('utf16le')
  return bytes.includes(0) ? '' : bytes.toString('utf8')
}

function untrackedRecords() {
  return git(['ls-files', '-z', '--others', '--exclude-standard'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
    .map((path) => {
      const stat = statIfExists(join(root, path))
      const mode = stat?.isFile() && (stat.mode & 0o111) ? '100755' : stat?.isFile() ? '100644' : '120000'
      return `H ${mode} - 0\t${path}`
    })
}

function exportFiles(stage, includeUntracked, blocklist) {
  const records = [
    ...git(['ls-files', '-z', '-t', '--stage'], { encoding: 'utf8' }).split('\0').filter(Boolean),
    ...(includeUntracked ? untrackedRecords() : []),
  ]
  const findings = []
  let copied = 0
  for (const record of records) {
    const tab = record.indexOf('\t')
    const [state, mode, object, mergeStage] = record.slice(0, tab).split(' ')
    const path = record.slice(tab + 1)
    const parts = path.split('/')
    if (excludedPaths.has(path)
      || excludedDirectories.some(directory => path.startsWith(`${directory}/`))
      || parts.some(part => ignoredParts.has(part) || privateFile.test(part))
      || path.includes(['Documents', '安全'].join('/'))) {
      continue
    }
    if (mergeStage !== '0')
      throw new Error(`请先解决 Git 索引冲突：${path}`)
    if (mode !== '100644' && mode !== '100755')
      throw new Error(`快照只支持 Git 跟踪的普通文件：${path}`)

    const source = join(root, path)
    const sourceStat = statIfExists(source)
    if (!sourceStat && state !== 'S')
      continue
    if (sourceStat && (!sourceStat.isFile() || realpathSync(source) !== source))
      throw new Error(`拒绝读取指向其他路径的文件：${path}`)

    const bytes = sourceStat ? readFileSync(source) : git(['cat-file', 'blob', object])
    const content = `${path}\n${textContent(bytes)}`
    const lower = content.toLowerCase()
    const matches = [
      ...(blocklist.some(value => lower.includes(value)) ? ['private identifier'] : []),
      ...privatePatterns.filter(([, pattern]) => pattern.test(content)).map(([label]) => label),
    ]
    if (matches.length) {
      findings.push(`${path} (${[...new Set(matches)].join(', ')})`)
      continue
    }

    if (stage) {
      const target = join(stage, path)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, bytes, { flag: 'wx' })
      if (mode === '100755')
        chmodSync(target, 0o755)
    }
    copied++
  }
  if (findings.length)
    throw new Error(`隐私审计失败。命中 ${findings.length} 个文件：\n${findings.map(path => `  ${path}`).join('\n')}`)
  return copied
}

function main() {
  const { values } = parseArgs({
    options: {
      "out": { type: 'string' },
      "force": { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      'include-untracked': { type: 'boolean' },
      'blocklist-file': { type: 'string' },
      "help": { type: 'boolean' },
    },
  })
  if (values.help) {
    console.log('用法：node scripts/export-public-repo.mjs --out <仓库外目录> [--force] [--dry-run] [--include-untracked] [--blocklist-file <path>]\n默认只导出已被 Git 跟踪的文件；新增文件须先 git add，或加 --include-untracked（会排除 docs/miniprogram-design.md 与 .gitignore 已忽略的文件）。')
    return
  }
  if (!values.out?.trim())
    throw new Error('请传入 --out <仓库外目录>')
  const requested = resolve(values.out)
  if (statIfExists(requested)?.isSymbolicLink())
    throw new Error('输出目录不能是符号链接')
  const out = canonicalPath(requested)
  if (contains(out, root) || contains(root, out))
    throw new Error('输出目录必须位于源仓库外，且不能是源仓库的上级目录')
  outputState(out, values.force)

  const blocklistFile = values['blocklist-file'] ?? process.env.MOBI_EXPORT_BLOCKLIST
  const blocklist = blocklistFile
    ? readFileSync(blocklistFile, 'utf8').split(/\r?\n/).map(value => value.trim().toLowerCase()).filter(Boolean)
    : []

  if (values['dry-run']) {
    console.log(`隐私审计通过。可导出 ${exportFiles(undefined, values['include-untracked'], blocklist)} 个文件。`)
    return
  }

  const parent = dirname(out)
  mkdirSync(parent, { recursive: true })
  const temporary = mkdtempSync(join(parent, '.mobi-export-'))
  const stage = join(temporary, 'snapshot')
  const previous = join(temporary, 'previous')
  let previousMoved = false
  try {
    mkdirSync(stage)
    const copied = exportFiles(stage, values['include-untracked'], blocklist)
    if (outputState(out, values.force)) {
      renameSync(out, previous)
      previousMoved = true
    }
    try {
      renameSync(stage, out)
    }
    catch (error) {
      if (previousMoved) {
        renameSync(previous, out)
        previousMoved = false
      }
      throw error
    }
    previousMoved = false
    console.log(`已导出 ${copied} 个文件，隐私审计通过。`)
    console.log(`请检查目录 ${out}，确认后在该目录中运行 git init。`)
  }
  finally {
    if (!previousMoved)
      rmSync(temporary, { recursive: true, force: true })
    else
      console.error(`原目录保存在 ${previous}`)
  }
}

try {
  main()
}
catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
