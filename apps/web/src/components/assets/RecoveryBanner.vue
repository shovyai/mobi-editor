<script setup lang="ts">
import { dismissRecoveryHint, recoveryDialogOpen, recoveryHintVisible } from '@/services/api/image-space'

function openRecovery() {
  recoveryDialogOpen.value = true
}
</script>

<template>
  <p v-if="recoveryHintVisible" class="max-w-56 text-sm leading-4 text-muted-foreground">
    保存恢复码，清缓存或换电脑后还能找回「我的图片」
    <button type="button" class="underline" @click="openRecovery">
      查看恢复码
    </button>
    <button type="button" class="ml-1" @click="dismissRecoveryHint">
      关闭
    </button>
  </p>
</template>
