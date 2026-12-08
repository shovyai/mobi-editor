/**
 * 从模型的回复里取出 JSON。容忍代码围栏和前后多余的说明文字。
 * 取不出来返回 null（字面量 null 也当作取不出来，AI 流程里不需要它）。
 */
export function extractJson(raw: string): unknown {
  const text = raw.trim()
  if (!text)
    return null
  const candidates: string[] = [text]
  const fenced = text.match(/```(?:json)?\n?([\s\S]*?)\n?```/iu)
  if (fenced?.[1])
    candidates.push(fenced[1].trim())

  // 对每一个 { 或 [ 位置（最多 30 个）都生成候选
  const openBracketMatches = [...text.matchAll(/[[{]/gu)]
  for (let i = 0; i < Math.min(30, openBracketMatches.length); i++) {
    const start = openBracketMatches[i].index!
    const open = text[start]
    const close = open === `{` ? `}` : `]`
    const end = text.lastIndexOf(close)
    if (end > start)
      candidates.push(text.slice(start, end + 1))
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate)
    }
    catch {
      // 换下一个候选
    }
  }
  return null
}
