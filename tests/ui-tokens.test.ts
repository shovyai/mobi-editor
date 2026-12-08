import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SCAN_ROOTS = [
  `apps/web/src/components/shell`,
  `apps/web/src/components/drawers`,
  `apps/web/src/components/publish`,
  `apps/web/src/components/layout`,
  `apps/web/src/views`,
]

const SKIP_FILES = new Set([
  `apps/web/src/views/CodemirrorEditor.vue`,
])

const SOURCE_EXTENSIONS = new Set([`.vue`, `.css`, `.less`, `.ts`])

const FORBIDDEN: Array<{ label: string, pattern: RegExp }> = [
  { label: `text-[`, pattern: /text-\[/ },
  { label: `rounded-[`, pattern: /rounded-\[/ },
  { label: `shadow-[`, pattern: /shadow-\[/ },
  { label: `hex color`, pattern: /#[0-9a-f]{3,8}/i },
  { label: `text size under 12px`, pattern: /text-\[1[01]px\]/ },
]

export function findUiSpecViolations(source: string) {
  return FORBIDDEN
    .filter(rule => rule.pattern.test(source))
    .map(rule => rule.label)
}

function walk(dir: string): string[] {
  if (!existsSync(dir))
    return []
  const found: string[] = []
  for (const entry of readdirSync(dir)) {
    const path = resolve(dir, entry)
    const stat = statSync(path)
    if (stat.isDirectory()) {
      found.push(...walk(path))
      continue
    }
    const ext = entry.includes(`.`) ? entry.slice(entry.lastIndexOf(`.`)) : ``
    if (SOURCE_EXTENSIONS.has(ext))
      found.push(path)
  }
  return found
}

function scannedFiles() {
  return SCAN_ROOTS
    .flatMap(root => walk(resolve(process.cwd(), root)))
    .filter((path) => {
      const relative = path.slice(resolve(process.cwd()).length + 1)
      return !SKIP_FILES.has(relative)
    })
}

describe(`ui spec scan`, () => {
  it(`flags arbitrary sizes, shadows, and hex colors`, () => {
    expect(findUiSpecViolations(`text-[10px] rounded-[3px] shadow-[0_1px_2px] #BD3F28`)).toEqual([
      `text-[`,
      `rounded-[`,
      `shadow-[`,
      `hex color`,
      `text size under 12px`,
    ])
    expect(findUiSpecViolations(`text-xs text-mobi-t2 rounded-md shadow-mobi-paper`)).toEqual([])
  })

  it(`new shell code stays on the token scale`, () => {
    const violations = scannedFiles().flatMap((path) => {
      const source = readFileSync(path, `utf8`)
      return findUiSpecViolations(source).map(label => `${path}: ${label}`)
    })
    expect(violations).toEqual([])
  })

  it(`tokens use :root and .dark, and preview paper stays light`, () => {
    const tokens = readFileSync(resolve(process.cwd(), `apps/web/src/assets/tokens.css`), `utf8`)
    expect(tokens).toContain(`:root`)
    expect(tokens).toContain(`.dark`)
    expect(tokens).not.toContain(`.phone`)
    expect(tokens).not.toMatch(/^\s*--bg:/m)
    const dark = tokens.slice(tokens.indexOf(`.dark`))
    expect(dark).toContain(`--mobi-paper: #FFFEFC`)
  })

  it(`button keeps old variants, adds ink, and has three heights`, () => {
    const button = readFileSync(resolve(process.cwd(), `apps/web/src/components/ui/button/index.ts`), `utf8`)
    for (const name of [`default:`, `ink:`, `destructive:`, `outline:`, `secondary:`, `ghost:`, `link:`])
      expect(button).toContain(name)
    for (const height of [`h-8`, `h-10`, `h-12`])
      expect(button).toContain(height)
    expect(button).not.toMatch(/\bxl:|\bxs:/)
    expect(button).toContain(`bg-mobi-primary-fill`)
    expect(findUiSpecViolations(button)).toEqual([])
  })
})
