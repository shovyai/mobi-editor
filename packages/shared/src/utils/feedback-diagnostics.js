/** 客户端与 Worker 共用的反馈诊断白名单。内容、地址、异常正文均不进入快照。 */
const EVENT_KEYS = {
  content_edit: ['kind', 'chars'],
  workflow_step: ['step', 'from'],
  theme_change: ['theme'],
  block_select: ['preset', 'category'],
  block_apply: ['preset', 'category'],
  image_layout_apply: ['preset'],
  style_adjust: ['control', 'surface', 'value'],
  style_preset_apply: ['preset'],
  copy_stage: ['attempt', 'stage', 'mode', 'theme', 'font', 'fontSize', 'reason', 'fontInline'],
  copy: ['mode', 'theme', 'blocks', 'images', 'unsafeImages', 'chars', 'mpConfigured'],
  copy_verdict: ['verdict', 'theme'],
  error: ['kind'],
}

export function sanitizeDiagnosticStep(input) {
  if (!input || typeof input !== 'object' || !Object.hasOwn(EVENT_KEYS, input.event))
    return null
  const props = {}
  for (const key of EVENT_KEYS[input.event]) {
    const value = input.props?.[key]
    if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)))
      props[key] = value
    else if (typeof value === 'string' && value.length <= 120 && !/[\r\n<>]/u.test(value))
      props[key] = value
  }
  // 样式事件仅保留字体/字号的选项值；其他控件只记录操作名。
  if (input.event === 'style_adjust' && !['font_family', 'font_size'].includes(props.control))
    delete props.value
  return { event: input.event, props }
}

export function sanitizeFeedbackDiagnostics(input) {
  if (!input || input.schema !== 1 || typeof input !== 'object')
    return undefined
  const cleanStep = (step) => {
    const safe = sanitizeDiagnosticStep(step)
    if (!safe || !Number.isFinite(step.agoMs) || step.agoMs < 0 || step.agoMs > 900000)
      return null
    return { ...safe, agoMs: Math.round(step.agoMs) }
  }
  const steps = (Array.isArray(input.steps) ? input.steps : []).slice(-30).map(cleanStep).filter(Boolean)
  const lastCopy = cleanStep(input.lastCopy)
  return {
    schema: 1,
    ...(Number.isFinite(input.capturedAt) && input.capturedAt > 0 ? { capturedAt: Math.round(input.capturedAt) } : {}),
    ...(typeof input.sessionId === 'string' && /^[\w-]{1,40}$/u.test(input.sessionId) ? { sessionId: input.sessionId } : {}),
    steps,
    ...(lastCopy?.event === 'copy_stage' ? { lastCopy } : {}),
  }
}
