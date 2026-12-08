<script setup lang="ts">
import type { CopyMode } from '@/utils/copy-formats'
import { ClipboardCopy, Download, FileCode, FileText, FolderKanban, FolderOpen, Upload } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import {
  MenubarContent,
  MenubarMenu,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from '@/components/ui/menubar'
import { useBrowserDraftExportReminder } from '@/composables/useBrowserDraftExportReminder'
import { isFeatureRetired } from '@/config/retired-features'
import { useEditorStore } from '@/stores/editor'
import { useExportStore } from '@/stores/export'
import { useUIStore } from '@/stores/ui'
import { visibleSecondaryCopyFormats } from '@/utils/copy-formats'
import { describeFolderPickerBlocker } from '@/utils/draft-folder'

const props = withDefaults(defineProps<{
  asSub?: boolean
}>(), {
  asSub: false,
})

// 复制本身由顶栏统一执行（要带复制中的遮罩），菜单只负责说「用哪种格式」
const emit = defineEmits<{
  copyFormat: [mode: CopyMode]
}>()

const { asSub } = toRefs(props)

// 其他复制格式、HTML / PDF / PNG 导出退场（config/retired-features.ts）：复制只留公众号，导出只留 Markdown
const copyFormats = computed(visibleSecondaryCopyFormats)
const showExtraExports = computed(() => !isFeatureRetired(`extraExports`))
// 文件夹面板入口退场（config/retired-features.ts）；单文件导入不受影响
const showOpenFolder = computed(() => !isFeatureRetired(`folderPanel`))

const editorStore = useEditorStore()
const exportStore = useExportStore()
const uiStore = useUIStore()
const { markExported } = useBrowserDraftExportReminder()

const folderBlocker = computed(() => describeFolderPickerBlocker({
  isSecureContext: typeof window !== `undefined` && window.isSecureContext,
  hasDirectoryPicker: typeof window !== `undefined` && `showDirectoryPicker` in window,
  origin: typeof location !== `undefined` ? location.origin : ``,
}))
const openFolderDisabled = computed(() => Boolean(folderBlocker.value))

const { isOpenFolderPanel } = storeToRefs(uiStore)
const { toggleShowImportMdDialog } = uiStore

const Root = computed(() => asSub.value ? MenubarSub : MenubarMenu)
const Trigger = computed(() => asSub.value ? MenubarSubTrigger : MenubarTrigger)
const Content = computed(() => asSub.value ? MenubarSubContent : MenubarContent)

function exportEditorContent2HTML() {
  exportStore.exportEditorContent2HTML()
}

function exportEditorContent2PureHTML() {
  exportStore.exportEditorContent2PureHTML(editorStore.getContent())
}

function exportEditorContent2MD() {
  exportStore.exportEditorContent2MD(editorStore.getContent())
  markExported()
}

function downloadAsCardImage() {
  exportStore.downloadAsCardImage()
}

function exportEditorContent2PDF() {
  exportStore.exportEditorContent2PDF()
}

function openFolder() {
  isOpenFolderPanel.value = true
}
</script>

<template>
  <component :is="Root">
    <component :is="Trigger">
      文件
    </component>
    <component :is="Content" class="w-56" v-bind="asSub ? {} : { align: `start` }">
      <MenubarItem
        v-if="asSub && showOpenFolder"
        :disabled="openFolderDisabled"
        :title="folderBlocker || undefined"
        @click="openFolder"
      >
        <MobiIcon :icon="FolderOpen" class="mr-2" />
        打开文件夹
      </MenubarItem>

      <MenubarItem class="text-foreground" @click="toggleShowImportMdDialog(true)">
        <MobiIcon :icon="Upload" class="mr-2" />
        导入 Markdown
      </MenubarItem>

      <MenubarSub v-if="copyFormats.length > 0">
        <MenubarSubTrigger>
          <MobiIcon :icon="ClipboardCopy" class="mr-2" />
          复制为…
        </MenubarSubTrigger>
        <MenubarSubContent class="w-56">
          <MenubarItem v-for="item in copyFormats" :key="item.mode" @click="emit('copyFormat', item.mode)">
            <MobiIcon :icon="FileCode" class="mr-2" />
            {{ item.label }}
          </MenubarItem>
        </MenubarSubContent>
      </MenubarSub>

      <MenubarSub>
        <MenubarSubTrigger>
          <MobiIcon :icon="Download" class="mr-2" />
          导出
        </MenubarSubTrigger>
        <MenubarSubContent class="w-56">
          <MenubarItem @click="exportEditorContent2MD()">
            <MobiIcon :icon="FileText" class="mr-2" />
            Markdown 文件
          </MenubarItem>
          <template v-if="showExtraExports">
            <MenubarSeparator />
            <MenubarItem @click="exportEditorContent2HTML()">
              <MobiIcon :icon="FileCode" class="mr-2" />
              HTML 文件
            </MenubarItem>
            <MenubarItem @click="exportEditorContent2PureHTML()">
              <MobiIcon :icon="FileCode" class="mr-2" />
              HTML（无样式）
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem @click="exportEditorContent2PDF()">
              <MobiIcon :icon="FileText" class="mr-2" />
              PDF 文档
            </MenubarItem>
            <MenubarItem @click="downloadAsCardImage()">
              <MobiIcon :icon="Download" class="mr-2" />
              PNG 图片
            </MenubarItem>
          </template>
        </MenubarSubContent>
      </MenubarSub>

      <template v-if="asSub">
        <MenubarSeparator />
        <MenubarItem @click="uiStore.openDraftsDrawer()">
          <MobiIcon :icon="FolderKanban" class="mr-2" />
          稿子
        </MenubarItem>
      </template>
    </component>
  </component>
</template>
