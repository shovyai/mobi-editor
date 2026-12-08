import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

interface TriggerConfig {
  branches?: string[]
}

interface StepConfig {
  name?: string
  uses?: string
  run?: string
  with?: Record<string, unknown>
}

interface JobConfig {
  'runs-on'?: string
  'timeout-minutes'?: number
  'steps'?: StepConfig[]
}

interface WorkflowConfig {
  on?: Record<string, TriggerConfig | null>
  permissions?: Record<string, string>
  jobs?: Record<string, JobConfig>
}

const requireFromPnpmStore = createRequire(resolve(process.cwd(), `node_modules/.pnpm/node_modules/package.json`))
const { parse } = requireFromPnpmStore(`yaml`) as { parse: (source: string) => unknown }
const workflowPath = resolve(process.cwd(), `.github/workflows/ci.yml`)
const workflow = existsSync(workflowPath) ? readFileSync(workflowPath, `utf8`) : ``
const config = parse(workflow) as WorkflowConfig

describe(`ci workflow`, () => {
  it(`只在 main 的 push 和以 main 为目标的 pull request 上运行`, () => {
    expect(workflow).not.toBe(``)
    expect(workflow).toMatch(/^name: CI$/m)

    const events = config.on ?? {}
    expect(Object.keys(events).sort()).toEqual([`pull_request`, `push`])
    expect(events.push?.branches).toEqual([`main`])
    expect(events.pull_request?.branches).toEqual([`main`])
  })

  it(`使用只读权限、按引用取消旧任务，并关闭主题推荐`, () => {
    expect(config.permissions).toEqual({ contents: `read` })
    expect(workflow).toContain(`group: \${{ github.workflow }}-\${{ github.ref }}`)
    expect(workflow).toMatch(/^ {2}cancel-in-progress: true$/m)
    expect(workflow).toMatch(/^env:\n {2}VITE_THEME_RECOMMENDATION_ENABLED: 'false'$/m)
  })

  it(`只运行固定的 Web 校验步骤`, () => {
    expect(Object.keys(config.jobs ?? {})).toEqual([`verify`])
    expect(config.jobs?.verify).toEqual({
      'runs-on': `ubuntu-latest`,
      'timeout-minutes': 30,
      'steps': [
        {
          name: `Check out repository`,
          uses: `actions/checkout@11d5960a326750d5838078e36cf38b85af677262`,
          with: { 'persist-credentials': false, 'fetch-depth': 0 },
        },
        {
          name: `Set up pnpm`,
          uses: `pnpm/action-setup@b906affcce14559ad1aafd4ab0e942779e9f58b1`,
        },
        {
          name: `Set up Node.js`,
          uses: `actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020`,
          with: {
            'node-version': 22,
            'cache': `pnpm`,
          },
        },
        { name: `Install dependencies`, run: `pnpm install --frozen-lockfile` },
        { name: `Lint`, run: `pnpm lint` },
        { name: `Type-check`, run: `pnpm type-check` },
        { name: `Test`, run: `pnpm test` },
        { name: `Build web app`, run: `pnpm build:web` },
      ],
    })
    expect(workflow).toContain(`uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0`)
    expect(workflow).toContain(`uses: pnpm/action-setup@b906affcce14559ad1aafd4ab0e942779e9f58b1 # v4.3.0`)
    expect(workflow).toContain(`uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0`)
  })

  it(`不读取密钥，也不部署、上传产物或扩展为矩阵`, () => {
    expect(workflow).not.toMatch(/\bsecrets?\b|deploy|upload-artifact|download-artifact|artifact|matrix:/i)
  })
})
