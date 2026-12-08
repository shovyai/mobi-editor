<script setup lang="ts">
import { aiConsentRequest, settleAiConsent } from '@/composables/useAiGate'

const open = computed(() => aiConsentRequest.value !== null)

function onUpdate(value: boolean) {
  if (!value)
    settleAiConsent(false)
}
</script>

<template>
  <Dialog :open="open" @update:open="onUpdate">
    <DialogContent class="z-210 max-w-md" overlay-class="z-210" data-ai-consent>
      <DialogHeader>
        <DialogTitle>正文会发送给「{{ aiConsentRequest?.name }}」</DialogTitle>
        <DialogDescription class="leading-relaxed">
          使用 AI 功能时，你选中的文字或整篇正文会由浏览器直接发送到 {{ aiConsentRequest?.host }}。墨笔不经过自己的服务器，不记录你的正文和 Key。服务商怎样处理这些内容，以它自己的隐私政策为准。
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" @click="settleAiConsent(false)">
          取消
        </Button>
        <Button data-ai-consent-confirm @click="settleAiConsent(true)">
          我知道了，继续
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
