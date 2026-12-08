/**
 * 复现公众号粘贴时的 line-height-overlapping 检测，测量「复制到公众号」的真实产物。
 *
 * 规则见 scripts/lib/wechat-line-height-detector.mjs：兜底规则（585px 量一次）
 * 加行内候选规则（585 / 677 / 375 三档，任一档重叠即报）。
 *
 * 墨笔页面只负责渲染并跑 processClipboardContent，拿到剪贴板 text/html。
 * 测量放在另一个空白的标准模式页面里，墨笔的全局样式不会漏进沙箱。
 * 沙箱 font-size 是 var(--articleFontsize)，公众号页面上这个变量没有赋值，
 * 所以实际继承宿主 body 的字号（约 14px）。宿主 body 的 line-height 与字体族未核实，
 * 用浏览器默认值；需要时用 MOBI_LH_HOST_CSS 追加宿主 body 样式。
 *
 * 报告默认写到系统临时目录，可用 MOBI_QA_DIR 改目录。
 *
 * 可用 MOBI_LH_ARTICLE 指定额外文章。
 * 可用 MOBI_LH_CALIBRATION_REF 指定含原校准样本的 Git 引用。
 *
 * 运行：node scripts/check-wechat-line-height.mjs
 */

import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { detectorSource, SCREEN_WIDTHS } from './lib/wechat-line-height-detector.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ARTICLE_PATH = process.env.MOBI_LH_ARTICLE
const IMAGE_PATH = resolve(ROOT, 'docs/wechat-paste-regression/fixtures/local-photo.png')
const REPORT_DIR = process.env.MOBI_QA_DIR || resolve(tmpdir(), `${localDate()}-wechat-line-height`)
const THEME_DIR = resolve(ROOT, 'packages/shared/src/configs/theme-css')
const DEBUG_PORT = Number(process.env.MD_CDP_PORT || 9346)
const HOST_BODY_CSS = `margin:0;font-size:14px;${process.env.MOBI_LH_HOST_CSS || ''}`
const MEASURE_URL = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html><head><meta charset="utf-8"><style>body{${HOST_BODY_CSS}}</style></head><body></body></html>`)}`

// 样本的 expected 是官方检测器报出的行高条目数。
const CALIBRATION_REF = process.env.MOBI_LH_CALIBRATION_REF
const CALIBRATION = [
  { path: 'docs/wechat-lineheight/W3-default-real.html', expected: 12 },
  { path: 'docs/wechat-lineheight/W3-blueprint-real.html', expected: 12 },
  { path: 'docs/wechat-lineheight/W4/blueprint-real.html', expected: 0 },
  { path: 'docs/wechat-lineheight/W4/column-real.html', expected: 0 },
  { path: 'docs/wechat-lineheight/W4/sequence-real.html', expected: 0 },
]

/** 用法错误：只打印提示，不打印调用栈。 */
class UsageError extends Error {}

function localDate() {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('-')
}

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    resolve(homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell'),
    resolve(homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'),
  ].filter(Boolean)
  const found = candidates.find(candidate => existsSync(candidate))
  if (!found)
    throw new Error('未找到系统 Chrome 或 Playwright Chromium')
  return found
}

function waitFor(probe, { timeout = 20000, interval = 200, label = '条件' } = {}) {
  const deadline = Date.now() + timeout
  return (async () => {
    while (Date.now() < deadline) {
      try {
        const result = await probe()
        if (result)
          return result
      }
      catch {
        // 继续重试
      }
      await new Promise(done => setTimeout(done, interval))
    }
    throw new Error(`等待${label}超时`)
  })()
}

function portOpen(port) {
  return fetch(`http://127.0.0.1:${port}/mobi/`, { redirect: 'manual' })
    .then(response => response.status > 0)
    .catch(() => false)
}

class CdpSession {
  constructor(socket) {
    this.socket = socket
    this.nextId = 1
    this.pending = new Map()
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      const handler = this.pending.get(message.id)
      if (!handler)
        return
      this.pending.delete(message.id)
      if (message.error)
        handler.reject(new Error(message.error.message || JSON.stringify(message.error)))
      else
        handler.resolve(message.result)
    })
  }

  send(method, params = {}, timeout = 120000) {
    const id = this.nextId++
    this.socket.send(JSON.stringify({ id, method, params }))
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        rej(new Error(`${method} 超时`))
      }, timeout)
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          res(value)
        },
        reject: (error) => {
          clearTimeout(timer)
          rej(error)
        },
      })
    })
  }

  async evaluate(expression, timeout = 120000) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    }, timeout)
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description || result.exceptionDetails.text
      throw new Error(detail || '页面执行失败')
    }
    return result.result.value
  }
}

function themeIds() {
  return readdirSync(THEME_DIR)
    .filter(name => name.endsWith('.css') && name !== 'base.css' && name !== 'skeleton.css')
    .map(name => name.replace(/\.css$/, ''))
    .sort()
}

function plainParagraph() {
  const sentence = '这是一段没有任何加粗、代码或链接的普通正文，用来观察纯段落在公众号行高公式下会不会被判重叠。'
  return sentence.repeat(8)
}

function boldParagraph() {
  const sentence = '这段正文只有一处加粗，其余都是普通汉字，用来观察行内加粗会不会把矩形个数抬高。'
  return `${sentence}这里是唯一的**加粗词**。${sentence.repeat(6)}`
}

function codeList() {
  return '- 这一条列表里有四个行内代码 `alpha`、`beta`、`gamma`、`delta`，后面继续写字，让窄屏下这一项自己换成多行，方便对照行内盒子和视觉行。'
}

// 多行代码块：复制产物里每行之间是 <br>，<br> 自己也算一枚 Range 矩形，2026-10-07 公众号实报的就是这类。
function codeBlocks() {
  return [
    '多行代码块夹具：下面两个代码块用来覆盖 br 断行。',
    '',
    '```text',
    'mobi/',
    '├── src/',
    '├── package.json',
    '├── README.md',
    '└── AGENTS.md',
    '```',
    '',
    '```markdown',
    '# Project Instructions',
    '',
    '- 第一条',
    '- 第二条',
    '4. 编号项',
    '```',
  ].join('\n')
}

function imageMarkdown(dataUri) {
  return `![红黄蓝夹具图注](${dataUri})`
}

/**
 * 判断预览已渲染用的标记文字。优先取第一行不带 Markdown 语法和链接的正文，
 * 标题会被不少主题加装饰或改写，拿来做标记会误判「没渲染出来」。
 */
function markerOf(markdown) {
  const plain = markdown.split('\n')
    .map(line => line.trim())
    .find(line => line.length >= 12 && !/^(?:[#>|!-]|\d+\.)/.test(line) && !/[`*_=~[\]()<]|https?:/.test(line))
  return (plain || markdown.replace(/[*`#>|[\]()!-]/g, '').trim()).slice(0, 12)
}

function buildCases(article, dataUri) {
  return [
    ...(article ? [{ fixture: '产品介绍', markdown: article }] : []),
    { fixture: '纯段落', markdown: plainParagraph() },
    { fixture: '单处加粗', markdown: boldParagraph() },
    { fixture: '四代码列表', markdown: codeList() },
    { fixture: '多行代码块', markdown: codeBlocks() },
    { fixture: '带图注的图', markdown: imageMarkdown(dataUri) },
  ]
}

async function connectPage(browser, url, readyExpression, readyLabel) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' })
  const target = await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)
    const list = await response.json()
    return list.find(item => item.id === targetId)
  }, { label: '页面 target' })
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((res, rej) => {
    socket.addEventListener('open', res, { once: true })
    socket.addEventListener('error', rej, { once: true })
  })
  const page = new CdpSession(socket)
  await page.send('Runtime.enable')
  await page.send('Page.enable')
  await page.send('Page.navigate', { url })
  await waitFor(() => page.evaluate(readyExpression), { timeout: 90000, label: readyLabel })
  return page
}

async function startBrowser() {
  const chrome = spawn(findChromeBinary(), [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=/tmp/md-wechat-lineheight-profile-${process.pid}`,
    `--remote-debugging-port=${DEBUG_PORT}`,
    'about:blank',
  ], { stdio: 'ignore' })
  try {
    const version = await waitFor(async () => {
      const response = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)
      return response.ok ? response.json() : null
    }, { label: 'Chrome 启动' })
    const browserSocket = new WebSocket(version.webSocketDebuggerUrl)
    await new Promise((res, rej) => {
      browserSocket.addEventListener('open', res, { once: true })
      browserSocket.addEventListener('error', rej, { once: true })
    })
    return { browser: new CdpSession(browserSocket), chrome }
  }
  catch (error) {
    chrome.kill()
    throw error
  }
}

async function openMeasurePage(browser) {
  const measurePage = await connectPage(browser, MEASURE_URL, `document.readyState === 'complete' && !!document.body`, '测量页就绪')
  await measurePage.evaluate(detectorSource())
  return measurePage
}

/** 先用官方实测过的样本对一遍数，对不上就停，免得把复现走样当成「0 命中」。 */
async function calibrate(measurePage) {
  if (!CALIBRATION_REF) {
    console.log(`跳过校准（可通过 MOBI_LH_CALIBRATION_REF 指定样本引用）`)
    return []
  }

  const results = []
  for (const sample of CALIBRATION) {
    let html
    try {
      html = execFileSync('git', ['show', `${CALIBRATION_REF}:${sample.path}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    }
    catch {
      throw new UsageError(`读不到校准样本：${CALIBRATION_REF}:${sample.path}`)
    }
    const measured = await measurePage.evaluate(`window.__wechatLineHeight(${JSON.stringify(html)})`)
    const group = summarizeRun({ themeId: '-', fixture: sample.path, htmlLength: html.length, ...measured })
    results.push({ path: sample.path, expected: sample.expected, actual: group.inlineHits + group.directHits })
  }
  const mismatched = results.filter(result => result.actual !== result.expected)
  if (mismatched.length) {
    const detail = mismatched.map(result => `${result.path} 官方 ${result.expected}，复现 ${result.actual}`).join('；')
    throw new Error(`校准没对上，检测复现与官方不一致：${detail}`)
  }
  console.log(`校准通过：${results.length} 份样本条目数与官方一致`)
  return results
}

function writeReport(report) {
  mkdirSync(REPORT_DIR, { recursive: true })
  writeFileSync(resolve(REPORT_DIR, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  writeFileSync(resolve(REPORT_DIR, 'report.md'), renderMarkdown(report))
  console.log(`报告：${REPORT_DIR}`)
}

/** 直接测量保存下来的剪贴板 text/html 文件，不启动 dev server。 */
async function measureHtmlFiles(files) {
  const { browser, chrome } = await startBrowser()
  try {
    const measurePage = await openMeasurePage(browser)
    const groups = []
    for (const file of files) {
      const measured = await measurePage.evaluate(`window.__wechatLineHeight(${JSON.stringify(readFileSync(file, 'utf8'))})`)
      const group = summarizeRun({ themeId: '-', fixture: file, htmlLength: 0, ...measured })
      groups.push(group)
      console.log(`${file}：官方条目数 ${group.inlineHits + group.directHits}（行内候选 ${group.inlineHits}，兜底 ${group.directHits}），去重后 ${group.unique}`)
    }
    const report = {
      generatedAt: new Date().toISOString(),
      devUrl: '（--html 模式，未用 dev server）',
      appDefaultTheme: '-',
      legend: '-',
      widths: SCREEN_WIDTHS,
      hostBodyCss: HOST_BODY_CSS,
      failures: [],
      productIntroDefault: null,
      groups,
    }
    writeReport(report)
    if (groups.some(group => group.unique > 0))
      process.exitCode = 1
  }
  finally {
    chrome.kill()
  }
}

async function main() {
  const htmlFlag = process.argv.indexOf('--html')
  if (htmlFlag !== -1) {
    const files = process.argv.slice(htmlFlag + 1)
    if (!files.length)
      throw new UsageError('--html 后面要跟至少一个 HTML 文件')
    const missing = files.filter(file => !existsSync(file))
    if (missing.length)
      throw new UsageError(`找不到这些 HTML 文件：${missing.join('、')}。先把剪贴板的 text/html 存成文件再传路径`)
    return measureHtmlFiles(files)
  }

  const article = ARTICLE_PATH && existsSync(ARTICLE_PATH) ? readFileSync(ARTICLE_PATH, 'utf8') : ''
  if (ARTICLE_PATH && !article)
    console.warn(`找不到产品介绍文章，跳过这一组（可用 MOBI_LH_ARTICLE 指定）：${ARTICLE_PATH}`)
  const dataUri = `data:image/png;base64,${readFileSync(IMAGE_PATH).toString('base64')}`
  const cases = buildCases(article, dataUri)
  const themes = themeIds()
  let devUrl = process.env.MOBI_DEV_URL || ''
  let devProcess = null

  if (!devUrl) {
    const busy = await portOpen(5173)
    const port = busy ? 5174 : 5173
    if (busy && await portOpen(5174))
      throw new Error('5173 与 5174 都已占用，无法为这个 worktree 启动 dev server')
    devUrl = `http://127.0.0.1:${port}/mobi/`
    const launch = busy
      ? ['--filter', '@mobi/web', 'exec', 'vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort']
      : ['--filter', '@mobi/web', 'start']
    devProcess = spawn('pnpm', launch, {
      cwd: ROOT,
      stdio: 'ignore',
      detached: true,
    })
    await waitFor(() => portOpen(port), { timeout: 90000, label: `dev server ${port}` })
  }

  let chrome = null
  const cleanup = () => {
    try { chrome?.kill() }
    catch {}
    // pnpm exec 起的 vite 是孙进程，按进程组一起结束，避免残留在端口上。
    try { devProcess && process.kill(-devProcess.pid) }
    catch {}
  }

  try {
    const started = await startBrowser()
    chrome = started.chrome
    const browser = started.browser
    const page = await connectPage(
      browser,
      devUrl,
      `!!(document.querySelector('#output') && document.querySelector('.cm-content'))`,
      '编辑器就绪',
    )
    const measurePage = await openMeasurePage(browser)
    const calibration = await calibrate(measurePage)

    const sharedThemeUrl = `/mobi/@fs${resolve(ROOT, 'packages/shared/src/configs/theme.ts')}`
    const setup = await page.evaluate(`(async () => {
      const app = document.querySelector('#app').__vue_app__
      const pinia = app.config.globalProperties.$pinia
      const editorStore = pinia._s.get('editor')
      const renderStore = pinia._s.get('render')
      const themeStore = pinia._s.get('theme')
      const themeDesignerStore = pinia._s.get('themeDesigner')
      const { getThemeDefaultPrimaryColor } = await import(${JSON.stringify(sharedThemeUrl)})
      if (!editorStore || !renderStore || !themeStore || !themeDesignerStore)
        throw new Error('页面里没有编辑器主题 store')
      window.__lhLoad = async (themeId, markdown, marker) => {
        if (!(themeStore.theme === themeId && !themeDesignerStore.draft.sourceId)) {
          themeDesignerStore.checkpoint()
          themeDesignerStore.replaceDraft({
            sourceId: null,
            name: '',
            baseTheme: themeId,
            tokens: {},
          }, false)
          themeStore.theme = themeId
          themeStore.restorePrimaryColorState(getThemeDefaultPrimaryColor(themeId), 'theme')
          themeStore.headingStyles = {}
          themeStore.rememberRecentTheme(themeId)
        }
        await themeStore.applyCurrentTheme()
        themeStore.updateCodeTheme()
        editorStore.importContent(markdown)
        // processClipboardContent 直接改写了 #output 的 DOM。同一篇稿换主题时 render 产出的字符串不变，
        // v-html 不会重新打补丁，上一轮处理过的 DOM 会被再处理一遍。先清空，等 DOM 跟着清掉再渲染。
        renderStore.output = ''
        const clearDeadline = Date.now() + 5000
        while (Date.now() < clearDeadline && (document.querySelector('#output')?.textContent || '').trim())
          await new Promise(resolve => setTimeout(resolve, 20))
        renderStore.render(markdown)
        const deadline = Date.now() + 20000
        let output = null
        while (Date.now() < deadline) {
          output = document.querySelector('#output')
          if (output && (output.textContent || '').includes(marker))
            break
          await new Promise(resolve => setTimeout(resolve, 50))
        }
        if (!output || !(output.textContent || '').includes(marker))
          throw new Error('预览未渲染出标记：' + marker)
        await document.fonts.ready
        const hljs = document.querySelector('#hljs')
        if (hljs && !hljs.sheet) {
          await new Promise((resolve) => {
            hljs.addEventListener('load', resolve, { once: true })
            hljs.addEventListener('error', resolve, { once: true })
          })
        }
        await Promise.all(Array.from(output.querySelectorAll('img')).map((image) => (
          image.complete
            ? null
            : new Promise((resolve) => {
                image.addEventListener('load', resolve, { once: true })
                image.addEventListener('error', resolve, { once: true })
              })
        )))
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const utils = await import('/mobi/src/utils/index.ts')
        await utils.processClipboardContent(themeStore.primaryColor)
        return {
          themeId: themeStore.theme,
          html: output.innerHTML,
          legend: themeStore.legend,
        }
      }
      return { appDefaultTheme: themeStore.theme, legend: themeStore.legend }
    })()`)

    const appDefaultTheme = setup.appDefaultTheme
    const orderedThemes = [appDefaultTheme, ...themes.filter(theme => theme !== appDefaultTheme)]
    const runs = []
    const failures = []

    for (const themeId of orderedThemes) {
      for (const item of cases) {
        if (item.fixture !== '产品介绍' && themeId !== appDefaultTheme)
          continue
        const marker = item.fixture === '带图注的图' ? '红黄蓝夹具图注' : markerOf(item.markdown)
        try {
          console.log(`测量 ${themeId} / ${item.fixture}`)
          // 后台标签页不跑 requestAnimationFrame，切换页面前先置前。
          await page.send('Page.bringToFront')
          const captured = await page.evaluate(`window.__lhLoad(${JSON.stringify(themeId)}, ${JSON.stringify(item.markdown)}, ${JSON.stringify(marker)})`)
          await measurePage.send('Page.bringToFront')
          const measured = await measurePage.evaluate(`window.__wechatLineHeight(${JSON.stringify(captured.html)})`)
          runs.push({
            themeId: captured.themeId,
            fixture: item.fixture,
            legend: captured.legend,
            htmlLength: captured.html.length,
            ...measured,
          })
        }
        catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          console.error(`失败 ${themeId} / ${item.fixture}: ${message}`)
          failures.push({ themeId, fixture: item.fixture, message })
        }
      }
    }

    const report = summarize({
      devUrl,
      appDefaultTheme,
      legend: setup.legend,
      runs,
      failures,
      themes,
      calibration,
    })
    writeReport(report)
    const hitTotal = report.groups.reduce((sum, group) => sum + group.unique, 0)
    console.log(JSON.stringify({
      appDefaultTheme,
      productIntro: report.productIntroDefault,
      fixtures: report.fixtureTotals,
      failed: failures,
      hitTotal,
    }, null, 2))
    if (hitTotal > 0 || failures.length)
      process.exitCode = 1
  }
  finally {
    cleanup()
  }
}

function round(value) {
  return value == null || !Number.isFinite(value) ? value : Number(value.toFixed(2))
}

function reasonOf(entry) {
  return entry.lineHeight === 0 ? 'line-height 为 0' : '平均行高小于 0.95 倍字号'
}

function summarizeRun(run) {
  const inlineHits = run.inline.filter(item => item.overlapping).map(item => ({
    rule: '行内候选',
    paragraphIndex: item.paragraphIndex,
    probe: item.probe,
    tag: item.tag,
    text: item.text,
    widths: item.widths.filter(entry => entry.overlapping).map(entry => entry.width),
    sample: item.widths.find(entry => entry.overlapping),
  }))
  const directHits = run.direct.filter(entry => entry.overlapping).map(entry => ({
    rule: '兜底（实测）',
    probe: entry.probe,
    tag: entry.tag,
    text: entry.text,
    widths: [entry.width],
    sample: entry,
  }))
  const unique = new Set([...inlineHits, ...directHits].map(hit => hit.probe)).size
  return {
    themeId: run.themeId,
    fixture: run.fixture,
    htmlLength: run.htmlLength,
    paragraphCount: run.paragraphCount,
    inlineChecked: run.inline.length,
    directChecked: run.direct.length,
    inlineHits: inlineHits.length,
    directHits: directHits.length,
    unique,
    hits: [...inlineHits, ...directHits],
  }
}

function summarize({ devUrl, appDefaultTheme, legend, runs, failures, themes, calibration }) {
  const groups = runs.map(summarizeRun)
  const pick = group => ({
    fixture: group.fixture,
    unique: group.unique,
    inlineHits: group.inlineHits,
    directHits: group.directHits,
  })
  const product = groups.find(group => group.fixture === '产品介绍' && group.themeId === appDefaultTheme)
  return {
    generatedAt: new Date().toISOString(),
    devUrl,
    appDefaultTheme,
    legend,
    widths: SCREEN_WIDTHS,
    hostBodyCss: HOST_BODY_CSS,
    calibration,
    themesRequested: [appDefaultTheme, ...themes.filter(theme => theme !== appDefaultTheme)],
    failures,
    productIntroDefault: product ? pick(product) : null,
    fixtureTotals: groups.filter(group => group.themeId === appDefaultTheme).map(pick),
    groups,
    runs,
  }
}

function renderMarkdown(report) {
  const lines = [
    '# 公众号 line-height-overlapping 检测复现',
    '',
    `生成时间：${report.generatedAt}`,
    `dev server：${report.devUrl}`,
    `应用当前默认主题：\`${report.appDefaultTheme}\``,
    `图注设置：\`${report.legend}\``,
    `宿主 body 样式：\`${report.hostBodyCss}\`（沙箱 font-size 为未赋值的 var(--articleFontsize)，继承这里）`,
    '',
    '两条规则：',
    `- 兜底（实测）：p/div/section/h1-6/li/td/a 且带非空直属文本，只在 ${report.widths[0]}px 量。`,
    `- 行内候选：每个通过关键字门槛的段落取广度优先最后一个带文字的元素，${report.widths.join(' / ')} 三档任一档重叠即报。`,
    '官方条目数 = 行内候选命中 + 兜底命中，和公众号提示里 line-height 的条目数口径一致（同一元素可能被两条规则各报一次）。',
    '去重后命中按元素去重，同一元素被两条规则都报只算一次。',
    '',
  ]
  if (report.calibration?.length) {
    lines.push('## 校准', '', '| 样本 | 官方条目数 | 复现条目数 |', '| --- | ---: | ---: |')
    for (const item of report.calibration)
      lines.push(`| ${item.path} | ${item.expected} | ${item.actual} |`)
    lines.push('')
  }
  lines.push('## 产品介绍 × 默认主题', '')
  const product = report.productIntroDefault
  if (!product)
    lines.push('这次没有产品介绍的结果。')
  else
    lines.push(`去重后命中 ${product.unique}。行内候选 ${product.inlineHits}，兜底 ${product.directHits}。`)

  lines.push('', '## 按主题汇总', '', '| 主题 | 夹具 | 段落 | 行内候选（查/中） | 兜底（查/中） | 官方条目数 | 去重后命中 |', '| --- | --- | ---: | ---: | ---: | ---: | ---: |')
  for (const group of report.groups)
    lines.push(`| ${group.themeId} | ${group.fixture} | ${group.paragraphCount} | ${group.inlineChecked} / ${group.inlineHits} | ${group.directChecked} / ${group.directHits} | ${group.inlineHits + group.directHits} | ${group.unique} |`)

  if (report.failures.length) {
    lines.push('', '## 未跑成', '')
    for (const failure of report.failures)
      lines.push(`- ${failure.themeId} / ${failure.fixture}：${failure.message}`)
  }

  lines.push('', '## 命中明细', '')
  const details = report.groups.flatMap(group => group.hits.map(hit => ({ ...hit, themeId: group.themeId, fixture: group.fixture })))
  if (!details.length) {
    lines.push('没有命中。')
  }
  else {
    lines.push('| 主题 | 夹具 | 规则 | 命中宽度 | 标签 | 前 40 字 | fontSize | lineHeight | 矩形数 | 包围盒高 | avg | 视觉行数 | 原因 |', '| --- | --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |')
    for (const hit of details) {
      const sample = hit.sample
      lines.push(`| ${hit.themeId} | ${hit.fixture} | ${hit.rule} | ${hit.widths.join('/')} | ${hit.tag} | ${hit.text.replace(/\|/g, '/')} | ${sample.fontSize} | ${round(sample.lineHeight)} | ${sample.rectCount} | ${round(sample.height)} | ${round(sample.avg) ?? ''} | ${sample.visualLineCount} | ${reasonOf(sample)} |`)
    }
  }
  lines.push('')
  return `${lines.join('\n')}\n`
}

main().catch((error) => {
  console.error(error instanceof UsageError ? error.message : error)
  process.exitCode = 1
})
