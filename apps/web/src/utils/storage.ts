/**
 * 现代化存储抽象层 - 完全异步化设计
 * 支持本地存储和 RESTful API 存储，便于后续扩展
 */

import type { Ref } from 'vue'
import { getCurrentScope, onScopeDispose, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { trackError } from './telemetry'

const STORAGE_NEAR_FULL_BYTES = 4 * 1024 * 1024
const STORAGE_NEAR_FULL_RATIO = 0.8
const WRITE_FAILURE_TOAST = `存稿失败，浏览器本地空间可能不够了。导出一份再删旧稿。`

let hasWarnedStorageNearFull = false
let lastWriteFailureToastAt = 0

function notifyStorageWriteFailure() {
  const now = Date.now()
  if (now - lastWriteFailureToastAt < 1500)
    return
  lastWriteFailureToastAt = now
  toast.error(WRITE_FAILURE_TOAST)
  trackError(`storage_write`)
}

async function warnIfStorageNearFull() {
  if (hasWarnedStorageNearFull)
    return
  if (typeof navigator === `undefined` || typeof navigator.storage?.estimate !== `function`)
    return

  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate()
    if (usage > STORAGE_NEAR_FULL_BYTES || (quota > 0 && usage / quota > STORAGE_NEAR_FULL_RATIO)) {
      hasWarnedStorageNearFull = true
      toast.warning(`本地存稿空间快满了。导出一份再删旧稿，以免写不进去。`)
      trackError(`storage_near_full`)
    }
  }
  catch {
    // 容量探测失败时不要再打扰用户
  }
}

/**
 * 存储引擎接口 - 完全异步化
 */
export interface StorageEngine {
  get: (key: string) => Promise<string | null>
  set: (key: string, value: string) => Promise<void>
  remove: (key: string) => Promise<void>
  has: (key: string) => Promise<boolean>
  clear: () => Promise<void>
  keys: () => Promise<string[]>
}

/**
 * 本地存储引擎 - 使用 localStorage
 */
export class LocalStorageEngine implements StorageEngine {
  async get(key: string): Promise<string | null> {
    try {
      return localStorage.getItem(key)
    }
    catch (error) {
      console.error(`[Storage] Failed to get item:`, key, error)
      return null
    }
  }

  async set(key: string, value: string): Promise<void> {
    try {
      localStorage.setItem(key, value)
    }
    catch (error) {
      console.error(`[Storage] Failed to set item:`, key, error)
      notifyStorageWriteFailure()
      throw error
    }

    void warnIfStorageNearFull()
  }

  async remove(key: string): Promise<void> {
    try {
      localStorage.removeItem(key)
    }
    catch (error) {
      console.error(`[Storage] Failed to remove item:`, key, error)
    }
  }

  async has(key: string): Promise<boolean> {
    try {
      return localStorage.getItem(key) !== null
    }
    catch {
      return false
    }
  }

  async clear(): Promise<void> {
    try {
      localStorage.clear()
    }
    catch (error) {
      console.error(`[Storage] Failed to clear storage:`, error)
    }
  }

  async keys(): Promise<string[]> {
    try {
      return Object.keys(localStorage)
    }
    catch {
      return []
    }
  }
}

/**
 * RESTful API 存储引擎 - 用于远程存储
 */
export class RestfulStorageEngine implements StorageEngine {
  constructor(
    private baseURL: string,
    private getAuthToken?: () => string | null,
  ) {}

  private async request(method: string, endpoint: string, data?: any): Promise<any> {
    const headers: HeadersInit = {
      'Content-Type': `application/json`,
    }

    const token = this.getAuthToken?.()
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }

    const response = await fetch(`${this.baseURL}${endpoint}`, {
      method,
      headers,
      body: data ? JSON.stringify(data) : undefined,
    })

    if (!response.ok) {
      throw new Error(`Storage API error: ${response.statusText}`)
    }

    return response.json()
  }

  async get(key: string): Promise<string | null> {
    try {
      const result = await this.request(`GET`, `/storage/${encodeURIComponent(key)}`)
      return result.value ?? null
    }
    catch {
      return null
    }
  }

  async set(key: string, value: string): Promise<void> {
    await this.request(`PUT`, `/storage/${encodeURIComponent(key)}`, { value })
  }

  async remove(key: string): Promise<void> {
    await this.request(`DELETE`, `/storage/${encodeURIComponent(key)}`)
  }

  async has(key: string): Promise<boolean> {
    try {
      await this.request(`HEAD`, `/storage/${encodeURIComponent(key)}`)
      return true
    }
    catch {
      return false
    }
  }

  async clear(): Promise<void> {
    await this.request(`DELETE`, `/storage`)
  }

  async keys(): Promise<string[]> {
    const result = await this.request(`GET`, `/storage/keys`)
    return result.keys ?? []
  }
}

/**
 * 统一存储管理器
 */
class StorageManager {
  private engine: StorageEngine = new LocalStorageEngine()

  /**
   * 切换存储引擎
   */
  setEngine(engine: StorageEngine): void {
    this.engine = engine
  }

  /**
   * 获取当前引擎
   */
  getEngine(): StorageEngine {
    return this.engine
  }

  /**
   * 获取字符串值
   */
  async get(key: string): Promise<string | null> {
    return this.engine.get(key)
  }

  /**
   * 设置字符串值
   */
  async set(key: string, value: string): Promise<void> {
    return this.engine.set(key, value)
  }

  /**
   * 获取 JSON 值（带默认值重载）
   */
  async getJSON<T>(key: string, defaultValue: T): Promise<T>
  async getJSON<T>(key: string): Promise<T | null>
  async getJSON<T>(key: string, defaultValue?: T): Promise<T | null> {
    const value = await this.engine.get(key)
    if (!value) {
      return (defaultValue ?? null) as T | null
    }

    try {
      return JSON.parse(value) as T
    }
    catch (error) {
      console.error(`[Storage] Failed to parse JSON for key:`, key, error)
      return (defaultValue ?? null) as T | null
    }
  }

  /**
   * 设置 JSON 值
   */
  async setJSON<T>(key: string, value: T): Promise<void> {
    try {
      const jsonString = JSON.stringify(value)
      return this.engine.set(key, jsonString)
    }
    catch (error) {
      console.error(`[Storage] Failed to stringify JSON for key:`, key, error)
      throw error
    }
  }

  /**
   * 删除值
   */
  async remove(key: string): Promise<void> {
    return this.engine.remove(key)
  }

  /**
   * 检查键是否存在
   */
  async has(key: string): Promise<boolean> {
    return this.engine.has(key)
  }

  /**
   * 清空所有存储
   */
  async clear(): Promise<void> {
    return this.engine.clear()
  }

  /**
   * 获取所有键
   */
  async keys(): Promise<string[]> {
    return this.engine.keys()
  }

  /**
   * 创建响应式存储引用
   * - 对于 LocalStorageEngine：同步读取初始值，确保首次渲染正确
   * - 对于其他引擎：异步加载，加载完成后更新
   * - 自动监听变化并保存到存储
   */
  reactive<T>(key: string, defaultValue: T): Ref<T> {
    const isStringType = typeof defaultValue === `string`
    const engine = this.engine
    const isLocal = engine instanceof LocalStorageEngine
    const browserWindow = typeof window === `undefined` ? undefined : window
    const serialize = (value: T) => isStringType ? value as string : JSON.stringify(value)
    const deserialize = (value: string): T => isStringType ? value as T : this.parseJSON(value, defaultValue)
    let local: Storage | undefined
    let initialValue = defaultValue

    if (isLocal && browserWindow) {
      try {
        local = browserWindow.localStorage
        const stored = local.getItem(key)
        if (stored !== null)
          initialValue = deserialize(stored)
      }
      catch (error) {
        console.error(`[Storage] Failed to read initial value:`, key, error)
      }
    }

    const data = ref<T>(initialValue) as Ref<T>
    let receivedSnapshot: string | undefined
    let changed = false
    let disposed = false

    function applyStoredValue(value: T) {
      receivedSnapshot = serialize(value)
      data.value = value
    }

    watch(data, async (value) => {
      try {
        const snapshot = serialize(value)
        if (snapshot === receivedSnapshot)
          return
        receivedSnapshot = undefined
        changed = true
        await engine.set(key, snapshot)
      }
      catch (error) {
        console.error(`[Storage] Failed to save reactive data:`, key, error)
        notifyStorageWriteFailure()
      }
    }, { deep: true })

    if (!isLocal) {
      void engine.get(key).then((stored) => {
        if (!disposed && !changed && stored !== null)
          applyStoredValue(deserialize(stored))
      }).catch((error) => {
        console.error(`[Storage] Failed to load reactive data:`, key, error)
      })
    }

    // Keep a fresh default for external remove/clear events, even after nested edits.
    const defaultSnapshot = local ? serialize(defaultValue) : undefined
    function onStorage(event: StorageEvent) {
      if (!local || event.storageArea !== local || (event.key !== null && event.key !== key))
        return

      const stored = local.getItem(key)
      // Storage events are queued. Ignore older events if this key has since changed.
      if (stored !== event.newValue)
        return
      const snapshot = stored ?? defaultSnapshot
      applyStoredValue(snapshot === undefined ? defaultValue : deserialize(snapshot))
    }

    if (local)
      browserWindow?.addEventListener(`storage`, onStorage)
    if (getCurrentScope()) {
      onScopeDispose(() => {
        disposed = true
        browserWindow?.removeEventListener(`storage`, onStorage)
      })
    }

    return data
  }

  /**
   * 解析 JSON 字符串的辅助方法
   */
  private parseJSON<T>(value: string, fallback: T): T {
    try {
      return JSON.parse(value) as T
    }
    catch {
      console.warn(`[Storage] Failed to parse JSON, using fallback`)
      return fallback
    }
  }
}

/**
 * 全局存储实例 - 统一通过 store.xxx 调用
 */
export const store = new StorageManager()
