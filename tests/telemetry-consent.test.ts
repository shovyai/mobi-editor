import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`匿名统计同意`, () => {
  it(`独立网页默认开启；Obsidian 嵌入默认关闭；明确存下的选择优先`, () => {
    const telemetry = readSource(`apps/web/src/utils/telemetry.ts`)
    expect(telemetry).toContain(`独立网页默认开启`)
    expect(telemetry).toContain(`Obsidian 嵌入`)
    expect(telemetry).toContain(`return channel === \`web\``)
    expect(telemetry).toContain(`setTelemetryConsent(value === \`on\`)`)
  })

  it(`平台由渠道决定（默认 web，嵌入 Obsidian 时是 obsidian / obsidian-offline），不再检测桌面运行时`, () => {
    const telemetry = readSource(`apps/web/src/utils/telemetry.ts`)
    const channel = readSource(`apps/web/src/utils/telemetry-channel.ts`)

    expect(telemetry).toContain(`platform: channel`)
    expect(telemetry).not.toContain(`isDesktopRuntime`)
    expect(channel).toContain("return `web`")
  })

  it(`从构建环境读取观测台地址，源码不写死个人标识`, () => {
    const telemetryConfig = readSource(`apps/web/src/config/telemetry.ts`)
    expect(telemetryConfig).toContain(`import.meta.env.VITE_TELEMETRY_ENDPOINT`)

    const privateIdentifiers = [
      /\b[0-9a-f]{32}\b/i,
      /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/i,
      /\b[\w-]+\.[\w-]+\.workers\.dev\b/i,
    ]

    for (const path of [`apps/web/src/config/telemetry.ts`]) {
      for (const pattern of privateIdentifiers)
        expect(readSource(path), path).not.toMatch(pattern)
    }
  })

  it(`设置和关于界面都不显示匿名统计开关`, () => {
    const settings = readSource(`apps/web/src/components/editor/editor-header/SettingsDropdown.vue`)
    const about = readSource(`apps/web/src/components/editor/editor-header/AboutDialog.vue`)

    expect(settings).not.toContain(`匿名使用统计`)
    expect(settings).not.toContain(`setTelemetryConsent`)
    expect(about).not.toContain(`setTelemetryConsent`)
    expect(about).not.toContain(`匿名使用统计`)
  })

  it(`三类 Issue 模板都要求主题、两张截图、是否配图床`, () => {
    const files = [
      `paste-mismatch.yml`,
      `image-lost.yml`,
      `theme-block.yml`,
    ]

    for (const name of files) {
      const text = readSource(`.github/ISSUE_TEMPLATE/${name}`)
      expect(text).toContain(`id: theme`)
      expect(text).toContain(`id: image-host`)
      expect(text).toContain(`id: preview-shot`)
      expect(text).toContain(`id: editor-shot`)
      expect(text.split(`required: true`).length).toBeGreaterThan(4)
    }
  })
})
