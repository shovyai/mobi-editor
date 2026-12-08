import { useAccountProfileStore } from '@/stores/accountProfile'

export type ProfileDialogMode = `create` | `rename` | `delete`

export function useProfileDialogs() {
  const profileStore = useAccountProfileStore()
  const { profiles, currentProfile } = storeToRefs(profileStore)

  const dialogMode = ref<ProfileDialogMode | null>(null)
  const nameDraft = ref(``)

  const currentName = computed(() => currentProfile.value?.name || `我的号`)
  const canDelete = computed(() => profiles.value.length > 1)

  function openCreate() {
    nameDraft.value = `号 ${profiles.value.length + 1}`
    dialogMode.value = `create`
  }

  function openRename() {
    nameDraft.value = currentName.value
    dialogMode.value = `rename`
  }

  function openDelete() {
    dialogMode.value = `delete`
  }

  function closeDialog() {
    dialogMode.value = null
  }

  function confirm() {
    if (dialogMode.value === `create`) {
      profileStore.createProfile(nameDraft.value)
    }
    else if (dialogMode.value === `rename` && currentProfile.value) {
      profileStore.renameProfile(currentProfile.value.id, nameDraft.value)
    }
    else if (dialogMode.value === `delete` && currentProfile.value) {
      profileStore.removeProfile(currentProfile.value.id)
    }
    closeDialog()
  }

  return {
    dialogMode,
    nameDraft,
    canDelete,
    currentName,
    openCreate,
    openRename,
    openDelete,
    closeDialog,
    confirm,
  }
}
