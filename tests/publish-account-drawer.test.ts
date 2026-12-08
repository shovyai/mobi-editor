import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePublishPrefs } from '@/composables/usePublishPrefs'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`发布页的推送账号抽屉`, () => {
  beforeEach(() => {
    localStorage.clear()
    usePublishPrefs().setSkipConnect(false)
  })

  it(`「暂不连接」的偏好写进本机，重新连接时清掉`, () => {
    const { skipConnect, setSkipConnect } = usePublishPrefs()
    expect(skipConnect.value).toBe(false)
    setSkipConnect(true)
    expect(skipConnect.value).toBe(true)
    expect(localStorage.getItem(`mobi_skip_wechat_push`)).toBe(`1`)
    setSkipConnect(false)
    expect(localStorage.getItem(`mobi_skip_wechat_push`)).toBeNull()
  })

  it(`没有账号时是首次连接，有账号时是管理，保存后接着推送`, () => {
    const drawer = readSource(`apps/web/src/components/publish/AccountDrawer.vue`)
    expect(drawer).toContain(`连接你的公众号`)
    expect(drawer).toContain(`公众号推送账号`)
    expect(drawer).toContain(`store.pushAfterSave`)
    expect(drawer).toContain(`store.composerOpen = true`)
    expect(drawer).toContain(`更换密钥`)
    expect(drawer).toContain(`添加另一个号`)
    expect(drawer).toContain(`AppID 和密钥只留在你的浏览器里，墨笔服务器不保存。`)
  })

  it(`已保存的密钥不回显，AppID 不能在管理模式里直接改`, () => {
    const drawer = readSource(`apps/web/src/components/publish/AccountDrawer.vue`)
    expect(drawer).toContain(`secretReadonly`)
    expect(drawer).toContain(`:disabled="busy || (!isSetup)"`)
    expect(drawer).toMatch(/:type="showSecret && !secretReadonly \? 'text' : 'password'"/)
  })

  it(`没开推送功能时，发布页不出现推送卡片，复制成为主按钮`, () => {
    const view = readSource(`apps/web/src/views/PublishView.vue`)
    expect(view).toContain(`pushEnabled && !skipped`)
    expect(view).toContain(`copyIsPrimary = computed(() => !pushEnabled || skipped.value)`)
  })
})
