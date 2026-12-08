import type { DraftAccount } from '@/services/wechat-draft/accounts'
import type { DraftJobImage } from '@/services/wechat-draft/api'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { readDeviceAccounts, upsertAccount, writeDeviceAccounts } from '@/services/wechat-draft/accounts'

export const useWechatDraftStore = defineStore(`wechatDraft`, () => {
  const remember = ref<`session` | `device`>(`session`)
  const sessionAccounts = ref<DraftAccount[]>([])
  const deviceAccounts = ref<DraftAccount[]>([])
  const phase = ref<`form` | `running` | `needs_attention` | `done` | `failed`>(`form`)
  const statusText = ref(``)
  const errorMessage = ref(``)
  const errorCode = ref(``)
  const errorAction = ref(``)
  const warnings = ref<string[]>([])
  const egressIp = ref(``)
  const egressHint = ref(``)
  const mediaId = ref(``)
  const jobId = ref(``)
  const images = ref<DraftJobImage[]>([])
  // 任务走到哪一步（preparing 是还没建任务），和 images 的进度一起给进度条用
  // 推送表单里当前选的封面图地址：发布前检查里的「封面」跟着它变
  const coverUrl = ref(``)
  const stage = ref(`preparing`)
  const progress = ref({ done: 0, total: 0 })
  const startedAt = ref(0)
  const deadlineAt = ref(0)
  const accountOpen = ref(false)
  // 从发布页点「推送」却还没连接公众号时置位：保存账号后接着打开推送表单
  const pushAfterSave = ref(false)
  const composerOpen = ref(false)
  const accountHelpOpen = ref(false)
  const selectedAppid = ref(``)

  const accounts = computed(() => remember.value === `device` ? deviceAccounts.value : sessionAccounts.value)
  const savedAccounts = computed(() => {
    const merged = [...sessionAccounts.value]
    for (const account of deviceAccounts.value) {
      if (!merged.some(item => item.appid === account.appid))
        merged.push(account)
    }
    return merged
  })
  const pushAccount = computed(() => {
    if (selectedAppid.value) {
      const found = savedAccounts.value.find(item => item.appid === selectedAppid.value)
      if (found)
        return found
    }
    return savedAccounts.value[0] ?? null
  })

  function reloadDevice() {
    deviceAccounts.value = readDeviceAccounts()
    if (!selectedAppid.value && deviceAccounts.value[0])
      selectedAppid.value = deviceAccounts.value[0].appid
  }

  function selectAccount(appid: string) {
    selectedAppid.value = appid
  }

  function rememberAccount(account: DraftAccount) {
    selectedAppid.value = account.appid
    if (remember.value === `session`) {
      sessionAccounts.value = upsertAccount(sessionAccounts.value, account)
      return
    }
    const next = upsertAccount(readDeviceAccounts(), account)
    writeDeviceAccounts(next)
    deviceAccounts.value = next
  }

  function forgetAccount(appid: string) {
    sessionAccounts.value = sessionAccounts.value.filter(item => item.appid !== appid)
    const next = readDeviceAccounts().filter(item => item.appid !== appid)
    writeDeviceAccounts(next)
    deviceAccounts.value = next
    if (selectedAppid.value === appid)
      selectedAppid.value = ``
  }

  function resetResult() {
    phase.value = `form`
    statusText.value = ``
    errorMessage.value = ``
    errorCode.value = ``
    errorAction.value = ``
    warnings.value = []
    mediaId.value = ``
    jobId.value = ``
    images.value = []
    stage.value = `preparing`
    progress.value = { done: 0, total: 0 }
    startedAt.value = 0
    deadlineAt.value = 0
  }

  return {
    remember,
    accounts,
    phase,
    statusText,
    errorMessage,
    errorCode,
    errorAction,
    warnings,
    egressIp,
    egressHint,
    mediaId,
    jobId,
    images,
    coverUrl,
    stage,
    progress,
    startedAt,
    deadlineAt,
    accountOpen,
    pushAfterSave,
    composerOpen,
    accountHelpOpen,
    savedAccounts,
    pushAccount,
    reloadDevice,
    selectAccount,
    rememberAccount,
    forgetAccount,
    resetResult,
  }
})
