<script setup lang="ts">
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { contentChangeRequest, settleContentChange } from '@/composables/useContentChangeConfirm'

function onOpenChange(open: boolean) {
  if (open)
    return
  const request = contentChangeRequest.value
  // Radix 的关闭事件先于按钮 click；等按钮确认后再处理其余关闭方式。
  nextTick(() => {
    if (contentChangeRequest.value === request)
      settleContentChange(false)
  })
}
</script>

<template>
  <AlertDialog :open="Boolean(contentChangeRequest)" @update:open="onOpenChange">
    <AlertDialogContent class="z-301" overlay-class="z-300">
      <AlertDialogHeader>
        <AlertDialogTitle>{{ contentChangeRequest?.title }}</AlertDialogTitle>
        <AlertDialogDescription>{{ contentChangeRequest?.description }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel @click="settleContentChange(false)">
          取消
        </AlertDialogCancel>
        <AlertDialogAction @click="settleContentChange(true)">
          {{ contentChangeRequest?.confirmLabel }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
