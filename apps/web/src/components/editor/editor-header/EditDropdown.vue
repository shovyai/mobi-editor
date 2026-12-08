<script setup lang="ts">
import { altSign, ctrlSign, shiftSign } from '@mobi/shared/configs'
import {
  Images,
  Redo2,
  Replace,
  Search,
  Undo2,
  WandSparkles,
} from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import {
  MenubarContent,
  MenubarMenu,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from '@/components/ui/menubar'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { useUIStore } from '@/stores/ui'

const props = withDefaults(defineProps<{
  asSub?: boolean
}>(), {
  asSub: false,
})

const { asSub } = toRefs(props)

const editorStore = useEditorStore()
const postStore = usePostStore()
const uiStore = useUIStore()

const { editor } = storeToRefs(editorStore)

const Root = computed(() => asSub.value ? MenubarSub : MenubarMenu)
const Trigger = computed(() => asSub.value ? MenubarSubTrigger : MenubarTrigger)
const Content = computed(() => asSub.value ? MenubarSubContent : MenubarContent)

async function formatContent() {
  const doc = await editorStore.formatContent()
  if (doc && postStore.currentPost) {
    postStore.updatePostContent(postStore.currentPostId, doc)
  }
}

function openSearch() {
  if (editor.value) {
    const selection = editor.value.state.selection.main
    const selected = editor.value.state.doc.sliceString(selection.from, selection.to).trim()

    uiStore.openSearchTab(selected)
  }
}

function openReplace() {
  if (editor.value) {
    const selection = editor.value.state.selection.main
    const selected = editor.value.state.doc.sliceString(selection.from, selection.to).trim()

    uiStore.openSearchTab(selected, true)
  }
}

function openBlockLibrary() {
  void uiStore.openBlockLibrary()
}

function undoEdit() {
  editorStore.undoEdit()
}

function redoEdit() {
  editorStore.redoEdit()
}
</script>

<template>
  <component :is="Root">
    <component :is="Trigger">
      编辑
    </component>
    <component :is="Content" class="w-64" v-bind="asSub ? {} : { align: `start` }">
      <MenubarItem @click="undoEdit()">
        <MobiIcon :icon="Undo2" class="mr-2" />
        撤销
        <MenubarShortcut>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">Z</kbd>
        </MenubarShortcut>
      </MenubarItem>
      <MenubarItem @click="redoEdit()">
        <MobiIcon :icon="Redo2" class="mr-2" />
        重做
        <MenubarShortcut>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ shiftSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">Z</kbd>
        </MenubarShortcut>
      </MenubarItem>

      <MenubarSeparator />

      <MenubarItem @click="formatContent()">
        <MobiIcon :icon="WandSparkles" class="mr-2" />
        格式化文档
        <MenubarShortcut>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ altSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ shiftSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">F</kbd>
        </MenubarShortcut>
      </MenubarItem>

      <MenubarSeparator />

      <MenubarItem @click="openSearch()">
        <MobiIcon :icon="Search" class="mr-2" />
        查找
        <MenubarShortcut>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">F</kbd>
        </MenubarShortcut>
      </MenubarItem>
      <MenubarItem @click="openReplace()">
        <MobiIcon :icon="Replace" class="mr-2" />
        替换
        <MenubarShortcut>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">H</kbd>
        </MenubarShortcut>
      </MenubarItem>

      <template v-if="asSub && uiStore.step === 'write'">
        <MenubarSeparator />
        <MenubarItem @click="openBlockLibrary()">
          <MobiIcon :icon="Images" class="mr-2" />
          换样子
        </MenubarItem>
      </template>
    </component>
  </component>
</template>
