let depth = 0
let externalBusy = false
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<(busy: boolean) => void>()

function publish() {
  const busy = depth > 0 || externalBusy
  for (const listener of listeners)
    listener(busy)
  publishCapture()
}

const captureListeners = new Set<(locked: boolean) => void>()

function publishCapture() {
  for (const listener of captureListeners)
    listener(depth > 0)
}

export function subscribeCaptureLock(listener: (locked: boolean) => void) {
  captureListeners.add(listener)
  listener(depth > 0)
  return () => {
    captureListeners.delete(listener)
  }
}

export function isCaptureLocked() {
  return depth > 0
}

export function subscribeOutputBusy(listener: (busy: boolean) => void) {
  listeners.add(listener)
  listener(depth > 0 || externalBusy)
  return () => {
    listeners.delete(listener)
  }
}

export function isOutputLocked() {
  return depth > 0 || externalBusy
}

export async function withOutputLock<T>(fn: () => Promise<T>) {
  if (depth > 0)
    throw new Error(`预览正在处理，请稍后再试`)
  depth += 1
  publish()
  try {
    return await fn()
  }
  finally {
    depth -= 1
    publish()
  }
}

export function noteExternalOutputMutation() {
  if (depth > 0)
    return
  externalBusy = true
  publish()
  if (timer)
    clearTimeout(timer)
  timer = setTimeout(() => {
    externalBusy = false
    timer = null
    publish()
  }, 800)
}

export function watchOutputElement(element: HTMLElement) {
  const observer = new MutationObserver(() => {
    noteExternalOutputMutation()
  })
  observer.observe(element, { childList: true, subtree: true, characterData: true })
  return () => observer.disconnect()
}

export function resetOutputLockForTests() {
  depth = 0
  externalBusy = false
  if (timer)
    clearTimeout(timer)
  timer = null
  publish()
}
