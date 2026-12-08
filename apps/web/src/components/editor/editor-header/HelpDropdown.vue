<script setup lang="ts">
import { BookOpen, HelpCircle, MessageSquareText } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'

const props = withDefaults(defineProps<{
  asSub?: boolean
}>(), {
  asSub: false,
})

const emit = defineEmits([`openAbout`, `openMarkdownGuide`, `openFeedback`])

const { asSub } = toRefs(props)

function openAboutDialog() {
  emit(`openAbout`)
}

function openMarkdownGuideDialog() {
  emit(`openMarkdownGuide`)
}
</script>

<template>
  <!-- 作为 MenubarSub 使用 -->
  <MenubarSub v-if="asSub">
    <MenubarSubTrigger>
      帮助
    </MenubarSubTrigger>
    <MenubarSubContent align="start">
      <MenubarItem @click="openMarkdownGuideDialog()">
        <MobiIcon :icon="BookOpen" class="mr-2" />
        Markdown 语法课
      </MenubarItem>
      <MenubarItem @click="openAboutDialog()">
        <MobiIcon :icon="HelpCircle" class="mr-2" />
        关于
      </MenubarItem>
      <MenubarItem @click="emit(`openFeedback`)">
        <MobiIcon :icon="MessageSquareText" class="mr-2" />
        反馈
      </MenubarItem>
    </MenubarSubContent>
  </MenubarSub>

  <!-- 作为 MenubarMenu 使用（默认） -->
  <MenubarMenu v-else>
    <MenubarTrigger>帮助</MenubarTrigger>
    <MenubarContent align="start">
      <MenubarItem @click="openMarkdownGuideDialog()">
        <MobiIcon :icon="BookOpen" class="mr-2" />
        Markdown 语法课
      </MenubarItem>
      <MenubarItem @click="openAboutDialog()">
        <MobiIcon :icon="HelpCircle" class="mr-2" />
        关于
      </MenubarItem>
      <MenubarItem @click="emit(`openFeedback`)">
        <MobiIcon :icon="MessageSquareText" class="mr-2" />
        反馈
      </MenubarItem>
    </MenubarContent>
  </MenubarMenu>
</template>
