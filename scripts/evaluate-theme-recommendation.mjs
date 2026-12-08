// 离线调用 TypeSafe，对 24 条合成短稿做一次主题排序。
// 不打印 key、Authorization 或正文。结果只写到仓库外的路径。
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildThemeEvalReport,
  buildThemeRecommendationRequest,
  DEFAULT_THEME_EVAL_OUTPUT,
  describeThemeRecommendationRequest,
  extractRecommendationInput,
  isPathInsideRoot,
  parseThemeEvalArgs,
  readThemeEvalCase,
  responseKeySummary,
  scrubEvalText,
  systemOneShapeError,
  themeRecommendationCatalog,
  themeRecommendationCatalogError,
  TYPESAFE_SYSTEMONE_ENDPOINT,
} from '../apps/web/src/utils/theme-recommendation.ts'

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))

async function main() {
  const args = parseThemeEvalArgs(process.argv.slice(2))
  const catalogError = themeRecommendationCatalogError()
  if (catalogError)
    throw new Error(catalogError)
  const cases = loadCases()
  const selected = selectCases(cases, args.caseId)
  if (args.dryRun) {
    printDryRun(selected, args.repeat)
    return
  }
  const secret = process.env.TYPESAFE_API_KEY
  if (!secret || !secret.trim())
    throw new Error('TYPESAFE_API_KEY 缺失')
  const outPath = resolve(args.outPath || DEFAULT_THEME_EVAL_OUTPUT)
  if (isPathInsideRoot(outPath, repoRoot))
    throw new Error('评测输出不能写进仓库。请使用 /tmp 或仓库外的路径。')

  const rows = []
  let stopped = null
  for (const item of selected) {
    for (let repeat = 1; repeat <= args.repeat; repeat++) {
      if (stopped)
        break
      console.error(`eval ${rows.length + 1} ${item.id} repeat ${repeat}`)
      const row = await evaluateCase(item, repeat, secret)
      rows.push(row.caseResult)
      if (row.stop)
        stopped = row.stop
    }
  }

  const report = buildThemeEvalReport({
    evaluatedAt: new Date().toISOString(),
    repeat: args.repeat,
    stopped,
    cases: rows,
    secret,
  })
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 })
  printReport(report)
  console.error(`wrote ${outPath}`)
  if (stopped && /响应字段|不是 JSON/.test(stopped))
    process.exitCode = 2
  else if (report.summary.errors > 0)
    process.exitCode = 1
}

function loadCases() {
  const file = fileURLToPath(new URL('../tests/fixtures/theme-recommendation-cases.json', import.meta.url))
  const cases = JSON.parse(readFileSync(file, 'utf8'))
  if (!Array.isArray(cases))
    throw new Error('fixture 不是数组')
  const themeIds = new Set(themeRecommendationCatalog.map(entry => entry.id))
  for (const item of cases) {
    if (!item || typeof item.id !== 'string' || typeof item.markdown !== 'string' || !Array.isArray(item.acceptableTop3))
      throw new Error('fixture 缺少 id、markdown 或 acceptableTop3')
    if (item.acceptableTop3.length < 1 || item.acceptableTop3.length > 5)
      throw new Error(`${item.id} 的 acceptableTop3 必须是 1 到 5 个主题`)
    for (const themeId of item.acceptableTop3) {
      if (!themeIds.has(themeId))
        throw new Error(`${item.id} 含未知主题 ${themeId}`)
    }
  }
  return cases
}

function selectCases(cases, caseId) {
  if (!caseId)
    return cases
  const selected = cases.filter(item => item.id === caseId)
  if (selected.length !== 1)
    throw new Error(`找不到 case ${caseId}`)
  return selected
}

function printDryRun(cases, repeat) {
  const described = cases.map(item => describeThemeRecommendationRequest(item.markdown))
  const payload = {
    dryRun: true,
    network: false,
    repeat,
    endpoint: described[0]?.endpoint ?? null,
    model: described[0]?.model ?? null,
    questionIds: described[0]?.questions.map(question => question.id) ?? [],
    cases: cases.map((item, index) => ({
      id: item.id,
      stateKeys: described[index].stateKeys,
      titleChars: described[index].titleChars,
      paragraphCount: described[index].paragraphCount,
      paragraphChars: described[index].paragraphChars,
      totalTextChars: described[index].totalTextChars,
      structure: described[index].structure,
      themeCriteriaCount: described[index].themeCriteriaCount,
      questions: described[index].questions,
    })),
  }
  console.log(JSON.stringify(payload, null, 2))
}

async function evaluateCase(item, repeat, secret) {
  const input = extractRecommendationInput(item.markdown)
  const request = buildThemeRecommendationRequest(input)
  const posted = await postSystemOne(request, secret)
  if (posted.error) {
    const stop = posted.error.startsWith('HTTP 401')
      || posted.error.startsWith('HTTP 422')
      || posted.error === '响应不是 JSON'
    if (posted.detail)
      console.error(scrubEvalText(`${item.id} ${posted.error} ${posted.detail}`, secret))
    return {
      stop: stop ? posted.error : null,
      caseResult: readThemeEvalCase({
        id: item.id,
        repeat,
        attempts: posted.attempts,
        acceptableTop3: item.acceptableTop3,
        latencyMs: posted.latencyMs,
        error: posted.error,
        secret,
      }),
    }
  }
  const shapeError = systemOneShapeError(posted.body)
  if (shapeError) {
    console.error(`${item.id} 响应字段与文档不一致：${shapeError}`)
    console.error(responseKeySummary(posted.body))
    return {
      stop: `响应字段与文档不一致：${shapeError}`,
      caseResult: readThemeEvalCase({
        id: item.id,
        repeat,
        attempts: posted.attempts,
        acceptableTop3: item.acceptableTop3,
        latencyMs: posted.latencyMs,
        error: `响应字段与文档不一致：${shapeError}`,
        secret,
      }),
    }
  }
  return {
    stop: null,
    caseResult: readThemeEvalCase({
      id: item.id,
      repeat,
      attempts: posted.attempts,
      acceptableTop3: item.acceptableTop3,
      latencyMs: posted.latencyMs,
      body: posted.body,
      secret,
    }),
  }
}

async function postSystemOne(request, secret) {
  let lastError = 'fetch failed'
  let attempts = 0
  const started = Date.now()
  for (let attempt = 1; attempt <= 3; attempt++) {
    attempts = attempt
    let response
    try {
      response = await fetch(TYPESAFE_SYSTEMONE_ENDPOINT, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${secret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(45000),
      })
    }
    catch (error) {
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
      lastError = timedOut ? 'timeout' : 'fetch failed'
      break
    }
    if (response.status === 429 || response.status === 529) {
      lastError = `HTTP ${response.status}`
      if (attempt < 3) {
        await delay(retryDelayMs(response, attempt))
        continue
      }
      break
    }
    const text = await response.text()
    if (!response.ok) {
      return {
        attempts,
        latencyMs: Date.now() - started,
        error: `HTTP ${response.status}`,
        detail: safeErrorDetail(text, request, secret),
        body: null,
      }
    }
    try {
      return {
        attempts,
        latencyMs: Date.now() - started,
        error: null,
        detail: '',
        body: JSON.parse(text),
      }
    }
    catch {
      return {
        attempts,
        latencyMs: Date.now() - started,
        error: '响应不是 JSON',
        detail: '',
        body: null,
      }
    }
  }
  return {
    attempts,
    latencyMs: Date.now() - started,
    error: lastError,
    detail: '',
    body: null,
  }
}

function retryDelayMs(response, attempt) {
  const header = Number(response.headers.get('retry-after'))
  if (Number.isFinite(header) && header >= 0 && header <= 30)
    return header * 1000
  return attempt === 1 ? 1000 : 3000
}

function safeErrorDetail(text, request, secret) {
  let message = ''
  try {
    const parsed = JSON.parse(text)
    const candidate = parsed?.message ?? parsed?.error ?? parsed?.detail
    if (typeof candidate === 'string')
      message = candidate
    else if (candidate && typeof candidate === 'object')
      message = JSON.stringify(candidate)
  }
  catch {
    message = text.slice(0, 180)
  }
  message = scrubEvalText(message, secret).slice(0, 240)
  const blobs = [request.state?.title, ...(request.state?.paragraphs ?? [])].filter(item => typeof item === 'string' && item.length >= 12)
  if (blobs.some(blob => message.includes(blob)))
    return ''
  return message
}

function printReport(report) {
  console.log(JSON.stringify(report.summary, null, 2))
  for (const row of report.cases) {
    const top = row.top3.map(item => `${item.id}:${item.probability.toFixed(3)}`).join(' ')
    console.log([
      row.id,
      row.top3Hit == null ? 'error' : row.top3Hit ? 'hit' : 'miss',
      top || '-',
      `c=${formatNumber(row.confidence, 3)}`,
      `s=${formatNumber(row.hasEnoughSignal, 3)}`,
      row.genre ?? '-',
      `f=${formatNumber(row.formality, 2)}`,
      `in=${row.inputTokens ?? '-'}`,
      `${row.latencyMs ?? '-'}ms`,
      row.model ?? '-',
      row.error ?? '',
    ].join('\t'))
  }
}

function formatNumber(value, digits) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '-'
}

function delay(ms) {
  return new Promise(resolveDelay => setTimeout(resolveDelay, ms))
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : 'eval failed'
  console.error(scrubEvalText(message))
  process.exitCode = 1
})
