import type { ChangelogRelease } from './app-update'
import { parseChangelog } from './app-update'

/**
 * 按需加载打包进来的更新日志。动态导入让 CHANGELOG 单独成块，
 * 只有真的要弹更新提示、或用户点开「更新记录」时才下载。
 */
export async function loadReleases(): Promise<ChangelogRelease[]> {
  const { default: raw } = await import(`../../../../CHANGELOG.md?raw`)
  return parseChangelog(raw)
}
