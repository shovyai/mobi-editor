import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import { formatVersionHistoryLabel } from '../apps/web/src/utils/version-label'

describe('version history label', () => {
  it('shows the current version after the menu title', () => {
    expect(formatVersionHistoryLabel('2.2.0')).toBe('版本历史 v2.2.0')
  })

  it('private repository releases are absent from the public help menu', () => {
    const source = readFileSync(resolve(process.cwd(), `apps/web/src/components/editor/editor-header/HelpDropdown.vue`), `utf8`)
    expect(source).not.toContain(`github.com`)
    expect(source).not.toContain(`RELEASES_URL`)
  })
})
