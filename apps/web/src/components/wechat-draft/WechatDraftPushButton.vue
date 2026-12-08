<script setup lang="ts">
import { Send } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { useLazyMount } from '@/composables/useLazyMount'
import { subscribeCaptureLock } from '@/services/wechat-draft/output-lock'
import { PUSH_LABEL, shouldShowWechatDraftButton } from '@/services/wechat-draft/visibility'
import { useWechatDraftStore } from '@/stores/wechatDraft'
import { createAsyncDialog, loadAccountDrawer } from '@/views/lazy-dialogs'

const props = withDefaults(defineProps<{
  showButton?: boolean
}>(), {
  showButton: true,
})

const visible = shouldShowWechatDraftButton()
const store = useWechatDraftStore()
// 账号抽屉：第一次打开才挂载，代码走异步 chunk（见 lazy-dialogs.ts）。
// 标签名必须有显式绑定，否则 unplugin-vue-components 会把模板里的同名标签补成静态 import
const AccountDrawer = createAsyncDialog(loadAccountDrawer, () => { store.accountOpen = false }, () => store.accountOpen)
const accountDrawerMounted = useLazyMount(() => store.accountOpen)
const open = computed({
  get: () => store.composerOpen,
  set: (value: boolean) => {
    store.composerOpen = value
  },
})
const captureLocked = ref(false)
const disabled = computed(() => captureLocked.value || store.phase === `running` || store.phase === `needs_attention`)
let stopBusy: (() => void) | null = null

onMounted(() => {
  stopBusy = subscribeCaptureLock((locked) => {
    captureLocked.value = locked
  })
})

onUnmounted(() => {
  stopBusy?.()
})
</script>

<template>
  <template v-if="visible">
    <Button
      v-if="props.showButton"
      type="button"
      variant="outline"
      class="pl-3 pr-3.5"
      :aria-label="PUSH_LABEL"
      :disabled="disabled"
      @click="open = true"
    >
      <MobiIcon :icon="Send" class="mr-2" />
      <span>{{ PUSH_LABEL }}</span>
    </Button>
    <AccountDrawer v-if="accountDrawerMounted" />
  </template>
</template>
