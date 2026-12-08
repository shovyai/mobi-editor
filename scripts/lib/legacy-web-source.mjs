import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

function replaceRequired(source, before, after) {
  if (!source.includes(before))
    throw new Error(`旧版源码补丁未匹配：${before.slice(0, 100)}`)
  return source.replace(before, after)
}

/** 保留旧界面，移除桌面入口，并接入当前匿名统计协议。 */
export function prepareLegacyWeb(root, temporary, base) {
  const web = join(temporary, `apps/web/src`)
  for (const file of [`utils/editor-version.ts`, `utils/telemetry.ts`, `utils/telemetry-channel.ts`, `utils/editor-content-edit.ts`])
    cpSync(join(root, `apps/web/src`, file), join(web, file))
  // 当前统计模块依赖的诊断白名单也需进入旧版临时工作区。
  for (const file of [`feedback-diagnostics.js`, `feedback-diagnostics.d.ts`, `telemetry-origin.js`, `telemetry-origin.d.ts`])
    cpSync(join(root, `packages/shared/src/utils`, file), join(temporary, `packages/shared/src/utils`, file))
  const sharedPackageFile = join(temporary, `packages/shared/package.json`)
  const sharedPackage = JSON.parse(readFileSync(sharedPackageFile, `utf8`))
  sharedPackage.exports[`./utils/feedback-diagnostics.js`] = `./src/utils/feedback-diagnostics.js`
  sharedPackage.exports[`./utils/telemetry-origin.js`] = `./src/utils/telemetry-origin.js`
  writeFileSync(sharedPackageFile, `${JSON.stringify(sharedPackage, null, 2)}\n`)

  // 旧版保留给老用户用，但不该和新版抢同一批搜索词。
  // 用 noindex 而不是 robots.txt Disallow：被 Disallow 的页面爬虫读不到 noindex。
  const entryFile = join(temporary, `apps/web/index.html`)
  const entry = replaceRequired(readFileSync(entryFile, `utf8`), `    <title>`, `    <meta name="robots" content="noindex, follow" />\n    <title>`)
  writeFileSync(entryFile, entry)

  const headerFile = join(web, `components/editor/editor-header/index.vue`)
  let header = readFileSync(headerFile, `utf8`)
  header = replaceRequired(header, `, MonitorDown`, ``)
  header = replaceRequired(header, `import { isDesktopRuntime } from '@/services/desktop/bridge'\n`, ``)
  header = replaceRequired(header, `import { openDesktopDownload } from '@/utils/desktop-download'\n`, ``)
  header = replaceRequired(header, `const isDesktopApp = isDesktopRuntime()\n`, ``)
  header = header.replace(/\s*<button\s+v-if="!isDesktopApp"[\s\S]*?<\/button>/, ``)
    .replace(/\s*<MenubarItem v-if="!isDesktopApp"[\s\S]*?<\/MenubarItem>/, ``)
  if (header.includes(`下载桌面版`) || header.includes(`openDesktopDownload`))
    throw new Error(`旧版桌面下载入口未完全移除`)
  writeFileSync(headerFile, header)

  const helpFile = join(web, `components/editor/editor-header/HelpDropdown.vue`)
  let help = readFileSync(helpFile, `utf8`)
  help = replaceRequired(help, `<script setup lang="ts">`, `<script setup lang="ts">\nimport { navigateEditorVersion } from '@/utils/editor-version'\nconst currentEditorUrl = ${JSON.stringify(base)}\n`)
  help = help.replaceAll(`<MenubarItem @click="openReleases()">`, `<MenubarItem @click="navigateEditorVersion(currentEditorUrl)">`)
    .replaceAll(`{{ versionHistoryLabel }}`, `返回新版 v3.0.0`)
    .replace(/^import \{ formatVersionHistoryLabel.*\n/gm, ``)
    .replace(/^const REPO_URL.*\n/gm, ``)
    .replace(/^const appVersion.*\n/gm, ``)
    .replace(/^const versionHistoryLabel.*\n/gm, ``)
    .replace(/\nfunction openReleases\(\) \{[\s\S]*?\n\}/, ``)
  writeFileSync(helpFile, help)

  const appFile = join(web, `App.vue`)
  let app = readFileSync(appFile, `utf8`)
  app = replaceRequired(app, `import { trackAppOpen }`, `import { applyTelemetrySwitchFromUrl, trackAppOpen }`)
  app = replaceRequired(app, `onMounted(() => {`, `onMounted(() => {\n  applyTelemetrySwitchFromUrl()`)
  app = replaceRequired(app, `  <DesktopUpdateDialog />\n`, ``)
  writeFileSync(appFile, app)

  const editorFile = join(web, `views/CodemirrorEditor.vue`)
  let editor = readFileSync(editorFile, `utf8`)
  editor = replaceRequired(editor, `<script setup lang="ts">`, `<script setup lang="ts">\nimport { resolveUserContentEdit } from '@/utils/editor-content-edit'\nimport { trackContentEdit } from '@/utils/telemetry'\n`)
  editor = replaceRequired(editor, `        if (update.docChanged) {`, `        if (update.docChanged) {\n          const userEdit = resolveUserContentEdit(update.transactions)\n          if (userEdit)\n            trackContentEdit(userEdit.kind, userEdit.chars)`)
  writeFileSync(editorFile, editor)

  const exportFile = join(web, `stores/export.ts`)
  let exports = readFileSync(exportFile, `utf8`)
  const downloads = {
    "html": `await exportHTML(currentPost.title)`,
    'pure-html': `exportPureHTML(content, currentPost.title)`,
    "png": `downloadFile(result.dataUrl, result.fileName, \`image/png\`)`,
    "md": `downloadMD(content, currentPost.title)`,
  }
  for (const [format, call] of Object.entries(downloads)) {
    exports = replaceRequired(exports, `    trackEvent(\`export\`, { format: \`${format}\` })\n`, ``)
    exports = replaceRequired(exports, call, `${call}\n    trackEvent(\`export\`, { format: \`${format}\`, ok: true })`)
  }
  exports = replaceRequired(exports, `trackEvent(\`export\`, { format: \`pdf\` })`, `trackEvent(\`export\`, { format: \`pdf\`, ok: false })`)
  writeFileSync(exportFile, exports)
}
