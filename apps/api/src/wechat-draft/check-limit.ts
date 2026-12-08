const WINDOW_MS = 60 * 60 * 1000
const checks = new Map<string, number[]>()
let limit = 30

export function resetCheckSlotsForTests() {
  checks.clear()
  limit = 30
}

export function setCheckLimitForTests(value: number) {
  limit = value
}

export function takeCheckSlot(ownerId: string, nowMs: number) {
  const recent = (checks.get(ownerId) ?? []).filter(at => nowMs - at < WINDOW_MS)
  if (recent.length >= limit) {
    checks.set(ownerId, recent)
    return false
  }
  recent.push(nowMs)
  checks.set(ownerId, recent)
  return true
}
