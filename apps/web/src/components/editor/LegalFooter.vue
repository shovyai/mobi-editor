<script setup lang="ts">
import { legal, legalEnabled, publicSecurityUrl } from '@/config/legal'

const guideUrl = `${import.meta.env.BASE_URL}guide/`
</script>

<template>
  <nav aria-label="教程与法律信息" class="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t px-3 py-1 text-sm text-muted-foreground">
    <a :href="guideUrl" class="hover:underline">排版教程</a>
    <a v-if="legal.icp" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer" class="hover:underline">{{ legal.icp }}</a>
    <a v-if="legalEnabled && legal.publicSecurity && publicSecurityUrl" :href="publicSecurityUrl" target="_blank" rel="noopener noreferrer" class="hover:underline">{{ legal.publicSecurity }}</a>
    <a v-if="legalEnabled" href="#privacy" class="hover:underline">隐私政策</a>
    <a v-if="legalEnabled" href="#terms" class="hover:underline">用户协议</a>
  </nav>
</template>
