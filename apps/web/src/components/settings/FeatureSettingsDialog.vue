<script setup lang="ts">
import { Blocks, CloudUpload, Copy, Download, Folder, Image, MousePointer, PanelLeft, Search, SlidersHorizontal, Sparkles } from 'lucide-vue-next'
import { computed } from 'vue'
import BottomSheet from '@/components/drawers/BottomSheet.vue'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { MobiIcon } from '@/components/ui/icon'
import { FEATURE_SWITCH_GROUPS, getFeatureEnabled, resetFeatureFlags, setFeatureEnabled } from '@/config/retired-features'

const props = defineProps<{ mobile: boolean }>()
const open = defineModel<boolean>(`open`, { required: true })
const shell = computed(() => props.mobile ? BottomSheet : Dialog)
const body = computed(() => props.mobile ? `div` : DialogContent)

const icons = {
  aiRewrite: Sparkles,
  folderPanel: Folder,
  uploadImgDialog: CloudUpload,
  imageLayout: Image,
  librarySearch: Search,
  extraExports: Download,
  copyOtherFormats: Copy,
  themeHoverTrial: MousePointer,
  extraThemesAndBlocks: Blocks,
  postsPanel: PanelLeft,
}
</script>

<template>
  <component
    :is="shell"
    v-model:open="open"
    v-bind="mobile ? { title: '功能开关', size: 'auto', contentClass: 'feature-sheet' } : {}"
  >
    <template v-if="mobile" #title>
      <MobiIcon :icon="SlidersHorizontal" :size="20" class="feature-title-icon" />
      功能开关
    </template>
    <component
      :is="body"
      :class="mobile ? 'feature-panel--mobile' : 'feature-panel'"
      v-bind="mobile ? {} : { 'aria-describedby': undefined }"
    >
      <header v-if="!mobile" class="panel-head">
        <DialogTitle class="panel-title">
          <MobiIcon :icon="SlidersHorizontal" :size="20" class="feature-title-icon" />
          功能开关
        </DialogTitle>
      </header>
      <div class="groups">
        <section v-for="group in FEATURE_SWITCH_GROUPS" :key="group.title" class="group" :aria-label="group.title">
          <h2>{{ group.title }}</h2>
          <div class="rows">
            <button
              v-for="feature in group.features"
              :key="feature.key"
              class="row"
              type="button"
              role="switch"
              :aria-checked="getFeatureEnabled(feature.key)"
              @click="setFeatureEnabled(feature.key, !getFeatureEnabled(feature.key))"
            >
              <MobiIcon :icon="icons[feature.key]" :size="20" class="row-icon" />
              <span>{{ feature.label }}</span>
              <span class="track" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
      <footer class="panel-foot">
        <button class="reset" type="button" @click="resetFeatureFlags">
          恢复默认
        </button>
        <button class="done" type="button" @click="open = false">
          完成
        </button>
      </footer>
    </component>
  </component>
</template>

<style scoped>
:global(.feature-panel[role="dialog"]) {
  display: block;
  max-width: 716px;
  max-height: 90dvh;
  overflow: auto;
  padding: 0;
  border-radius: var(--mobi-radius-panel);
  box-shadow: var(--mobi-elev-ambient);
}

.panel-head, .panel-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 17px 22px;
}

.panel-head {
  min-height: 70px;
  border-bottom: 1px solid var(--mobi-line);
}

.panel-title, :global(.feature-sheet .bottom-sheet-title) {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: var(--mobi-fs-xl);
  font-weight: 700;
}

.feature-title-icon { color: var(--mobi-primary-text); }

:global(.feature-panel [data-dismiss="dialog"]), :global(.feature-sheet .bottom-sheet-close) {
  width: 36px;
  height: 36px;
  border: 1px solid var(--mobi-line);
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-surface);
  color: var(--mobi-text);
}

:global(.feature-panel [data-dismiss="dialog"]) { top: 17px; right: 22px; }

:global(.feature-panel [data-dismiss="dialog"]:hover), :global(.feature-sheet .bottom-sheet-close:hover), .reset:hover {
  background: var(--mobi-surface-sunken);
}

.reset, .done {
  min-height: 36px;
  padding: 6px 12px;
  border: 1px solid var(--mobi-line);
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-surface);
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
}

.done {
  border-color: transparent;
  background: var(--mobi-primary-fill);
  color: var(--mobi-text-on-primary);
}

.done:hover { background: var(--mobi-primary-press); }

.groups {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  padding: 18px 22px 22px;
}

.group h2 {
  margin: 0 0 9px;
  font-size: var(--mobi-fs-md);
  font-weight: 700;
}

.rows {
  display: grid;
  border: 1px solid var(--mobi-line);
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-surface-sunken);
}

.row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 47px;
  padding: 7px 11px;
  border: 0;
  background: transparent;
  color: var(--mobi-text);
  text-align: left;
  font-size: var(--mobi-fs-sm);
}

.row:first-child { border-radius: var(--mobi-radius-card) var(--mobi-radius-card) 0 0; }
.row:last-child { border-radius: 0 0 var(--mobi-radius-card) var(--mobi-radius-card); }
.row + .row { border-top: 1px solid var(--mobi-line); }
.row:hover { background: var(--mobi-fill-press); }
.row-icon { color: var(--mobi-text-secondary); }
.row[aria-checked="true"] .row-icon { color: var(--mobi-primary-text); }

.track {
  display: flex;
  flex: none;
  align-items: center;
  margin-left: auto;
  width: 36px;
  height: 21px;
  padding: 2px;
  border: 1px solid var(--mobi-line-strong);
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-line-strong);
}

.track::after {
  content: "";
  width: 15px;
  height: 15px;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-paper);
  box-shadow: var(--mobi-elev-1);
  transition: transform var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.row[aria-checked="true"] .track {
  border-color: var(--mobi-primary-fill);
  background: var(--mobi-primary-fill);
}

.row[aria-checked="true"] .track::after { transform: translateX(15px); }
.panel-foot { border-top: 1px solid var(--mobi-line); }

:global(.feature-sheet.bottom-sheet) {
  max-height: calc(100dvh - 16px);
  border-radius: var(--mobi-radius-panel) var(--mobi-radius-panel) 0 0;
  box-shadow: var(--mobi-elev-ambient);
}

:global(.feature-sheet.bottom-sheet::before) {
  content: "";
  flex: none;
  width: 34px;
  height: 4px;
  margin: 9px auto 0;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-line-strong);
}

:global(.feature-sheet .bottom-sheet-header) {
  padding: 10px 15px;
  border-bottom: 1px solid var(--mobi-line);
}

.feature-panel--mobile .groups {
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 12px 15px;
}

.feature-panel--mobile .row { min-height: 40px; }

.feature-panel--mobile .panel-foot {
  position: sticky;
  bottom: 0;
  padding: 10px 15px max(10px, env(safe-area-inset-bottom));
  background: var(--mobi-surface);
}

button:focus-visible {
  outline: 2px solid var(--mobi-primary-text);
  outline-offset: -2px;
}

@media (prefers-reduced-motion: reduce) {
  .track::after { transition: none; }
}
</style>
