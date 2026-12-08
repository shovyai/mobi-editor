<script setup lang="ts">
import { Check, Users } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { useAccountProfileStore } from '@/stores/accountProfile'
import { useUIStore } from '@/stores/ui'
import { canLibraryCoexistWithRightSlider } from '@/utils/library'

withDefaults(defineProps<{
  compact?: boolean
  /** 写页稿名下面的号标签：看起来是个标签，点开能切号 */
  chip?: boolean
}>(), {
  compact: false,
  chip: false,
})

const uiStore = useUIStore()
const profileStore = useAccountProfileStore()
const { profiles, currentProfile } = storeToRefs(profileStore)

const currentName = computed(() => currentProfile.value?.name || `我的号`)

function switchTo(id: string) {
  profileStore.switchProfile(id)
}

function openProfileLibrary() {
  if (!canLibraryCoexistWithRightSlider(window.innerWidth) && uiStore.isOpenRightSlider)
    uiStore.isOpenRightSlider = false
  uiStore.openLibraryPage(`mine`)
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <button
        v-if="chip"
        type="button"
        class="account-chip"
        data-account-profile-switcher
        aria-label="切换号"
      >
        {{ currentName }}
      </button>
      <Button
        v-else
        variant="outline"
        size="sm"
        class="shrink-0 gap-1.5 px-2.5 text-sm"
        data-account-profile-switcher
      >
        <MobiIcon :icon="Users" :size="14" />
        {{ currentName }}
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" class="w-52">
      <DropdownMenuLabel class="text-sm font-normal text-muted-foreground">
        我的号
      </DropdownMenuLabel>
      <DropdownMenuItem
        v-for="profile in profiles"
        :key="profile.id"
        @click="switchTo(profile.id)"
      >
        <span class="flex-1 truncate">{{ profile.name }}</span>
        <MobiIcon v-if="profile.id === currentProfile?.id" :icon="Check" :size="14" />
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem @click="openProfileLibrary">
        管理号…
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<style scoped>
.account-chip {
  padding: 2px 8px;
  border: 1px solid var(--mobi-line);
  border-radius: 999px;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

.account-chip:hover {
  background: var(--mobi-fill-press);
}

.account-chip:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 1px;
}
</style>
