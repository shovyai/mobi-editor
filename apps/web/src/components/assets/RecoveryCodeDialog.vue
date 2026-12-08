<script setup lang="ts">
import { confirmRecoveryCodeSaved, recoveryDialogOpen } from '@/services/api/image-space'
import { useOwnerStore } from '@/stores/owner'
import { copyPlain } from '@/utils/clipboard'

const owner = useOwnerStore()
const code = ref(``)
const busy = ref(false)
const revealed = ref(false)

const open = computed({
  get: () => recoveryDialogOpen.value,
  set: (value: boolean) => {
    recoveryDialogOpen.value = value
    if (!value) {
      code.value = ``
      revealed.value = false
    }
  },
})

async function reveal() {
  busy.value = true
  try {
    code.value = await owner.rotateRecoveryCode()
    revealed.value = true
  }
  catch (error) {
    toast.error((error as Error).message)
  }
  finally {
    busy.value = false
  }
}

async function copyCode() {
  try {
    await copyPlain(code.value)
    toast.success(`已复制恢复码`)
  }
  catch {
    toast.error(`复制恢复码失败`)
  }
}

function downloadCode() {
  const blob = new Blob([`${code.value}\n`], { type: `text/plain` })
  const url = URL.createObjectURL(blob)
  const link = document.createElement(`a`)
  link.href = url
  link.download = `mobi-recovery-code.txt`
  link.click()
  URL.revokeObjectURL(url)
}

function saved() {
  confirmRecoveryCodeSaved()
  open.value = false
  toast.success(`请把恢复码放在只有你能看到的地方`)
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-w-md">
      <DialogHeader>
        <DialogTitle>恢复码</DialogTitle>
        <DialogDescription>
          生成新恢复码会使旧码失效。清缓存或换电脑后，用它找回「我的图片」。
        </DialogDescription>
      </DialogHeader>
      <p v-if="revealed" class="break-all rounded-md border p-3 font-mono text-sm">
        {{ code }}
      </p>
      <div class="flex flex-wrap justify-end gap-2">
        <Button v-if="!revealed" type="button" :disabled="busy" @click="reveal">
          查看恢复码
        </Button>
        <template v-else>
          <Button type="button" variant="outline" @click="copyCode">
            复制
          </Button>
          <Button type="button" variant="outline" @click="downloadCode">
            下载 .txt
          </Button>
          <Button type="button" @click="saved">
            我已保存
          </Button>
        </template>
      </div>
    </DialogContent>
  </Dialog>
</template>
