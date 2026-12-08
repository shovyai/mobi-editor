<script setup lang="ts">
import { AlertTriangle, Check, Copy, ExternalLink, Eye, EyeOff, Lock, Plus, X } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { MobiIcon } from '@/components/ui/icon'
import { usePublishPrefs } from '@/composables/usePublishPrefs'
import { accountCaption } from '@/services/wechat-draft/accounts'
import { checkAccount, deleteAccount, listAccounts } from '@/services/wechat-draft/api'
import { userActionMessage, visibleErrorText } from '@/services/wechat-draft/guard'
import { accountCheckNotice, copyableIp, writeCopyableIp } from '@/services/wechat-draft/ip'
import { DEVICE_WARNING, HELP_STEPS } from '@/services/wechat-draft/visibility'
import { useUIStore } from '@/stores/ui'
import { useWechatDraftStore } from '@/stores/wechatDraft'
import { lookupBrowserPublicIp } from '@/utils/browser-public-ip'
import { copyPlain } from '@/utils/clipboard'

const store = useWechatDraftStore()
const uiStore = useUIStore()
const { setSkipConnect } = usePublishPrefs()

const open = computed({
  get: () => store.accountOpen,
  set: (value: boolean) => {
    store.accountOpen = value
  },
})

type CheckState = `idle` | `running` | `ok` | `ip` | `failed`

const appid = ref(``)
const secret = ref(``)
const adding = ref(false)
const replacingSecret = ref(false)
const showSecret = ref(false)
const editRemember = ref(false)
const formError = ref(``)
const checkState = ref<CheckState>(`idle`)
const checkText = ref(``)
const busy = computed(() => store.phase === `running`)

// 没有保存过号，或者正在添加另一个号时，是「首次连接」；否则是「管理」。
const isSetup = computed(() => adding.value || !store.savedAccounts.length)
const title = computed(() => isSetup.value ? (adding.value ? `添加公众号` : `连接你的公众号`) : `公众号推送账号`)
const subtitle = computed(() => isSetup.value ? `只需要设置一次。之后推送就是一个按钮。` : `换号、改密钥、删除都在这里。`)
const secretReadonly = computed(() => !isSetup.value && !replacingSecret.value)
const primaryLabel = computed(() => store.pushAfterSave ? `保存并推送` : `保存`)

function resetForm() {
  formError.value = ``
  checkState.value = `idle`
  checkText.value = ``
  replacingSecret.value = false
  showSecret.value = false
  editRemember.value = false
  adding.value = false
  const current = store.pushAccount
  appid.value = current?.appid ?? ``
  secret.value = current?.secret ?? ``
  if (!store.savedAccounts.length) {
    appid.value = ``
    secret.value = ``
  }
}

const egressFromBrowser = ref(false)

// immediate：抽屉第一次被打开时才挂载，挂载时开关已经是 true，不补一次就收不到这次打开
watch(open, (value) => {
  if (!value) {
    store.pushAfterSave = false
    return
  }
  store.reloadDevice()
  resetForm()
  egressFromBrowser.value = false
  listAccounts()
    .then((body) => {
      store.egressIp = copyableIp(body.egressIp) ?? ``
      store.egressHint = body.egressHint === `local` || body.egressHint === `server` || body.egressHint === `unknown`
        ? body.egressHint
        : ``
      // 本机 API 说不出自己的出口 IP：用浏览器查这台电脑的公网 IP，好让人去加白名单
      if (store.egressHint === `local` && !store.egressIp) {
        void lookupBrowserPublicIp().then((ip) => {
          if (ip && store.egressHint === `local` && !store.egressIp) {
            store.egressIp = ip
            egressFromBrowser.value = true
          }
        })
      }
    })
    .catch(() => {})
}, { immediate: true })

function startAdding() {
  adding.value = true
  appid.value = ``
  secret.value = ``
  replacingSecret.value = false
  checkState.value = `idle`
  checkText.value = ``
  formError.value = ``
}

function useAccount(account: { appid: string, secret: string }) {
  adding.value = false
  store.selectAccount(account.appid)
  appid.value = account.appid
  secret.value = account.secret
  replacingSecret.value = false
  checkState.value = `idle`
  checkText.value = ``
  formError.value = ``
}

function startReplacingSecret() {
  replacingSecret.value = true
  secret.value = ``
  showSecret.value = false
}

function validate() {
  const current = appid.value.trim()
  if (!/^wx[0-9a-f]{16}$/i.test(current)) {
    formError.value = `AppID 格式不对`
    return null
  }
  if (secret.value.length < 16 || secret.value.length > 64) {
    formError.value = `AppSecret 长度需要在 16 到 64 之间`
    return null
  }
  formError.value = ``
  return current
}

async function runCheck() {
  const current = validate()
  if (!current)
    return false
  checkState.value = `running`
  checkText.value = ``
  let passed = false
  const message = await userActionMessage(async () => {
    const result = await checkAccount({ appid: current, secret: secret.value })
    const notice = accountCheckNotice(result)
    if (notice.openHelp) {
      store.accountHelpOpen = true
      checkState.value = `ip`
      checkText.value = notice.message
      return
    }
    const text = visibleErrorText(notice.message) || (result.ok ? `这个公众号可以推送` : `检查失败`)
    checkText.value = text
    checkState.value = result.ok ? `ok` : `failed`
    passed = Boolean(result.ok)
  })
  if (message) {
    checkState.value = `failed`
    checkText.value = message
  }
  return passed
}

function save() {
  const current = validate()
  if (!current)
    return
  store.rememberAccount({ appid: current, secret: secret.value })
  setSkipConnect(false)
  const goPush = store.pushAfterSave
  store.pushAfterSave = false
  open.value = false
  if (goPush) {
    uiStore.step = `publish`
    store.composerOpen = true
  }
}

function skip() {
  setSkipConnect(true)
  store.pushAfterSave = false
  open.value = false
}

function removeLocal() {
  const current = appid.value.trim()
  if (!current)
    return
  if (!window.confirm(`只会删除这台浏览器里保存的这个号，不影响公众号本身。确定删除吗？`))
    return
  store.forgetAccount(current)
  resetForm()
  if (!store.savedAccounts.length)
    open.value = false
}

async function removeServerRecord() {
  const current = appid.value.trim()
  if (!/^wx[0-9a-f]{16}$/i.test(current)) {
    formError.value = `AppID 格式不对`
    return
  }
  if (!window.confirm(`会删除这个公众号在墨笔服务器上的记录。确定删除吗？`))
    return
  const message = await userActionMessage(async () => {
    await deleteAccount(current)
    store.forgetAccount(current.toLowerCase())
    resetForm()
  })
  if (message)
    formError.value = message
}

async function copyIp() {
  const message = await userActionMessage(() => writeCopyableIp(store.egressIp, copyPlain))
  if (message)
    formError.value = message
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40 bg-mobi-scrim" />
      <DialogContent
        class="account-drawer fixed inset-y-0 right-0 z-50 flex h-full w-full max-w-none flex-col border-l border-mobi-line bg-mobi-surface text-mobi-text shadow-mobi-overlay outline-none md:max-w-[520px]"
      >
        <header class="flex items-start gap-3 px-6 pb-2 pt-6 md:px-8 md:pt-7">
          <div class="min-w-0 flex-1">
            <DialogTitle class="font-serif-cn text-mobi-page">
              {{ title }}
            </DialogTitle>
            <DialogDescription class="mt-1 text-sm text-mobi-t2">
              {{ subtitle }}
            </DialogDescription>
          </div>
          <DialogClose class="inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-mobi-press md:size-9" aria-label="关闭">
            <MobiIcon :icon="X" :size="20" />
          </DialogClose>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-6 pb-6 md:px-8">
          <section v-if="!isSetup" class="mt-5">
            <p class="mb-2 text-sm text-mobi-t2">
              已保存的号
            </p>
            <ul class="overflow-hidden rounded-xl border border-mobi-line bg-mobi-surface-raised">
              <li
                v-for="account in store.savedAccounts"
                :key="account.appid"
                class="flex items-center gap-3 border-b border-mobi-line px-4 py-3 last:border-b-0"
                :class="account.appid === appid ? 'bg-mobi-fill-selected' : ''"
              >
                <span class="size-6 shrink-0 rounded-full bg-mobi-surface-sunken" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-medium">{{ accountCaption(account) }}</span>
                  <span class="block truncate font-mono text-xs text-mobi-t2">{{ account.appid.slice(0, 6) }}…{{ account.appid.slice(-4) }}</span>
                </span>
                <template v-if="account.appid === appid">
                  <span class="size-1.5 rounded-xs bg-mobi-primary" aria-hidden="true" />
                  <span class="text-xs text-mobi-t2">当前</span>
                </template>
                <button v-else type="button" class="text-sm underline underline-offset-4" @click="useAccount(account)">
                  切换
                </button>
              </li>
              <li>
                <button type="button" class="flex min-h-11 w-full items-center gap-2 px-4 py-3 text-left text-sm text-mobi-t2 hover:bg-mobi-press" @click="startAdding">
                  <MobiIcon :icon="Plus" /> 添加另一个号
                </button>
              </li>
            </ul>
          </section>

          <ol class="mt-7 space-y-6">
            <li class="flex gap-3">
              <span class="w-6 shrink-0 pt-0.5 font-mono text-xs text-mobi-t2">01</span>
              <div class="min-w-0 flex-1">
                <h3 class="text-base font-medium">
                  填写 AppID 和 AppSecret
                </h3>
                <p class="mt-1 text-sm text-mobi-t2">
                  在公众号后台：设置与开发 → 基本配置。
                  <a class="inline-flex items-center gap-1 text-mobi-text underline underline-offset-4" href="https://mp.weixin.qq.com" target="_blank" rel="noopener noreferrer">
                    打开公众号后台 <MobiIcon :icon="ExternalLink" :size="14" />
                  </a>
                </p>
                <div class="mt-3 space-y-3">
                  <div class="space-y-1.5">
                    <Label for="wx-draft-appid" class="text-sm text-mobi-t2">AppID</Label>
                    <Input id="wx-draft-appid" v-model="appid" class="border-mobi-line-strong bg-mobi-surface-raised font-mono" autocomplete="off" placeholder="wx 开头，共 18 位" :disabled="busy || (!isSetup)" />
                    <p v-if="!isSetup" class="text-sm text-mobi-t2">
                      要换 AppID，请用上面的「添加另一个号」。
                    </p>
                  </div>
                  <div class="space-y-1.5">
                    <Label for="wx-draft-secret" class="text-sm text-mobi-t2">AppSecret</Label>
                    <div class="relative">
                      <Input
                        id="wx-draft-secret"
                        v-model="secret"
                        class="border-mobi-line-strong bg-mobi-surface-raised pr-24 font-mono"
                        :type="showSecret && !secretReadonly ? 'text' : 'password'"
                        autocomplete="off"
                        :disabled="busy || secretReadonly"
                        :placeholder="replacingSecret ? '输入新的 AppSecret' : ''"
                      />
                      <button
                        v-if="secretReadonly"
                        type="button"
                        class="absolute right-3 top-1/2 -translate-y-1/2 text-sm underline underline-offset-4"
                        @click="startReplacingSecret"
                      >
                        更换密钥
                      </button>
                      <button
                        v-else
                        type="button"
                        class="absolute right-2 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center text-mobi-t2"
                        :aria-label="showSecret ? '隐藏密钥' : '显示密钥'"
                        @click="showSecret = !showSecret"
                      >
                        <MobiIcon v-if="showSecret" :icon="EyeOff" />
                        <MobiIcon v-else :icon="Eye" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </li>

            <li class="flex gap-3">
              <span class="w-6 shrink-0 pt-0.5 font-mono text-xs text-mobi-t2">02</span>
              <div class="min-w-0 flex-1">
                <h3 class="text-base font-medium">
                  把这个 IP 加进白名单
                </h3>
                <p class="mt-1 text-sm text-mobi-t2">
                  同一页的「IP 白名单」里点修改，粘贴后保存。不加的话，公众号会拒绝推送。
                </p>
                <details class="mt-2 text-sm" :open="store.accountHelpOpen">
                  <summary class="cursor-pointer text-mobi-t2">
                    设置帮助
                  </summary>
                  <ol class="mt-2 list-decimal space-y-1 pl-5 text-sm text-mobi-t2">
                    <li v-for="step in HELP_STEPS" :key="step">
                      {{ step }}
                    </li>
                  </ol>
                </details>
                <p v-if="store.egressHint === 'local'" class="mt-2 text-sm text-mobi-t2">
                  API 在本机运行：请把这台电脑的公网 IP 加入白名单<template v-if="egressFromBrowser">
                    。下面的 IP 是浏览器查到的；如果你开了代理，以 API 实际出口为准。
                  </template>
                </p>
                <div v-if="copyableIp(store.egressIp)" class="mt-3 flex items-center gap-2">
                  <code class="flex h-10 flex-1 items-center rounded-lg bg-mobi-surface-sunken px-3 font-mono text-sm">{{ store.egressIp }}</code>
                  <Button type="button" variant="outline" class="shrink-0 whitespace-nowrap" @click="copyIp">
                    <MobiIcon :icon="Copy" class="mr-1.5" /> 复制 IP
                  </Button>
                </div>
                <p v-else class="mt-3 text-sm text-mobi-t2">
                  暂时没取到出口 IP，稍后重新打开这里再试。
                </p>
              </div>
            </li>

            <li class="flex gap-3">
              <span class="w-6 shrink-0 pt-0.5 font-mono text-xs text-mobi-t2">03</span>
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-3">
                  <h3 class="flex-1 text-base font-medium">
                    检查连接
                  </h3>
                  <Button type="button" variant="outline" size="sm" class="whitespace-nowrap" aria-label="检查这个公众号能不能推送" :disabled="busy || checkState === 'running'" @click="runCheck">
                    {{ checkState === 'running' ? '检查中…' : '检查连接' }}
                  </Button>
                </div>
                <p v-if="checkState === 'ok'" class="mt-3 flex items-start gap-2 text-sm" role="status">
                  <MobiIcon :icon="Check" class="mt-0.5 shrink-0 text-mobi-ok" /> {{ checkText }}
                </p>
                <p v-else-if="checkState === 'ip' || checkState === 'failed'" class="mt-3 flex items-start gap-2 rounded-lg bg-mobi-caution-soft px-3 py-2.5 text-sm text-mobi-caution" role="alert">
                  <MobiIcon :icon="AlertTriangle" class="mt-0.5 shrink-0" /> <span>{{ checkText }}<span v-if="checkState === 'ip'">加好后再点一次「检查连接」。</span></span>
                </p>
              </div>
            </li>
          </ol>

          <section class="mt-7 border-t border-mobi-line pt-5">
            <template v-if="isSetup || editRemember">
              <fieldset class="space-y-2.5">
                <legend class="mb-2 text-sm text-mobi-t2">
                  记住这个号
                </legend>
                <label class="flex items-start gap-2.5 text-sm">
                  <input v-model="store.remember" type="radio" value="session" class="mt-1" :disabled="busy">
                  <span>只在这次打开时记住</span>
                </label>
                <label class="flex items-start gap-2.5 text-sm">
                  <input v-model="store.remember" type="radio" value="device" class="mt-1" :disabled="busy">
                  <span>
                    记住在这台设备
                    <span class="mt-0.5 block text-sm text-mobi-t2">{{ DEVICE_WARNING }}。公共电脑请不要选。</span>
                  </span>
                </label>
              </fieldset>
            </template>
            <div v-else class="flex items-center gap-3 text-sm">
              <span class="text-sm text-mobi-t2">记住方式</span>
              <span>{{ store.remember === 'device' ? '记住在这台设备' : '只在这次打开时记住' }}</span>
              <button type="button" class="ml-auto text-sm underline underline-offset-4" @click="editRemember = true">
                更改
              </button>
            </div>
            <p class="mt-4 flex items-start gap-1.5 text-sm text-mobi-t2">
              <MobiIcon :icon="Lock" :size="14" class="mt-0.5 shrink-0" /> AppID 和密钥只留在你的浏览器里，墨笔服务器不保存。
            </p>
            <button v-if="!isSetup" type="button" class="mt-3 text-sm text-mobi-t2 underline underline-offset-4" :disabled="busy" @click="removeServerRecord">
              同时删除这个公众号在墨笔服务器上的记录
            </button>
          </section>

          <p v-if="formError" class="mt-4 text-sm text-mobi-danger" role="alert">
            {{ formError }}
          </p>
        </div>

        <footer class="flex items-center gap-2 border-t border-mobi-line px-6 py-4 md:px-8">
          <button v-if="!isSetup" type="button" class="mr-auto min-h-11 text-sm text-mobi-danger md:min-h-9" @click="removeLocal">
            删除这个号
          </button>
          <Button v-if="isSetup" type="button" variant="ghost" class="ml-auto" @click="skip">
            暂不连接
          </Button>
          <Button v-else type="button" variant="ghost" @click="open = false">
            取消
          </Button>
          <Button type="button" :disabled="busy" @click="save">
            {{ primaryLabel }}
          </Button>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.account-drawer {
  animation: mobi-account-in var(--mobi-dur-base) var(--mobi-ease-standard);
}

@keyframes mobi-account-in {
  from { transform: translateX(16px); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .account-drawer {
    animation: none;
  }
}
</style>
