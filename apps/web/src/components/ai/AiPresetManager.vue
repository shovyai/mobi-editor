<script setup lang="ts">
import { useAiRewrite } from '@/composables/useAiRewrite'
import { PRESET_NAME_MAX, PRESET_PROMPT_MAX } from '@/services/ai/config-store'

const ai = useAiRewrite()
const editing = ref<{ id?: string, name: string, prompt: string } | null>(null)

function startNew() {
  editing.value = { name: ``, prompt: `` }
}

function startEdit(id: string) {
  const preset = ai.customPresets.value.find(item => item.id === id)
  if (preset)
    editing.value = { ...preset }
}

function save() {
  if (!editing.value)
    return
  const id = ai.savePreset(editing.value)
  if (id) {
    ai.settings.value.presetId = id
    editing.value = null
  }
}
</script>

<template>
  <div class="ai-preset-manager" data-ai-preset-manager>
    <p v-if="!ai.customPresets.value.length && !editing" class="ai-empty-hint">
      还没有自己的预设。把常用的风格要求存起来，以后一键使用。
    </p>
    <div v-for="(item, idx) in ai.customPresets.value" :key="item.id" class="ai-preset-row" :class="{ 'ai-preset-row-divider': idx < ai.customPresets.value.length - 1 }" data-ai-custom-preset>
      <span class="ai-preset-name">{{ item.name }}</span>
      <div class="ai-preset-actions">
        <button type="button" class="ai-text-btn" @click="startEdit(item.id)">
          编辑
        </button>
        <button type="button" class="ai-text-btn" @click="ai.deletePreset(item.id)">
          删除
        </button>
      </div>
    </div>
    <div v-if="editing" class="ai-edit-form">
      <Input v-model="editing.name" :maxlength="PRESET_NAME_MAX" placeholder="名称，比如：老板口吻" data-ai-preset-name />
      <Textarea
        v-model="editing.prompt"
        :maxlength="PRESET_PROMPT_MAX"
        rows="4"
        placeholder="风格要求，比如：短句，先给结论，不用形容词，多用数字说话"
        data-ai-preset-prompt
      />
      <p class="ai-counter">
        {{ editing.prompt.length }}/{{ PRESET_PROMPT_MAX }}
      </p>
      <div class="ai-form-actions">
        <button type="button" class="ai-text-btn" @click="editing = null">
          取消
        </button>
        <button type="button" class="ai-primary-btn" :disabled="!editing.name.trim() || !editing.prompt.trim()" data-ai-preset-save @click="save">
          保存并使用
        </button>
      </div>
    </div>
    <button v-else type="button" class="ai-text-btn ai-new-preset-btn" data-ai-preset-new @click="startNew">
      新建预设
    </button>
  </div>
</template>

<style scoped>
.ai-preset-manager {
  display: grid;
  gap: 8px;
  border: 1px solid var(--mobi-line);
  border-radius: var(--mobi-radius-card);
  padding: 14px;
}

.ai-empty-hint {
  font-size: var(--mobi-fs-sm);
  color: var(--mobi-text-secondary);
  line-height: 1.5;
  margin: 0;
}

.ai-preset-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 0 8px;
}

.ai-preset-row-divider {
  border-bottom: 1px solid var(--mobi-line);
}

.ai-preset-name {
  font-size: var(--mobi-fs-sm);
  color: var(--mobi-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.ai-preset-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

.ai-text-btn {
  background: none;
  border: none;
  padding: 0;
  font-size: var(--mobi-fs-sm);
  color: var(--mobi-text-secondary);
  cursor: pointer;
  font-family: var(--mobi-font-sans);
}

.ai-text-btn:hover {
  color: var(--mobi-text);
}

.ai-text-btn:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.ai-edit-form {
  display: grid;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--mobi-line);
}

/* 没有已存预设时表单是第一项，上面不需要分隔线 */
.ai-edit-form:first-child {
  padding-top: 0;
  border-top: 0;
}

.ai-counter {
  text-align: right;
  font-size: var(--mobi-fs-xs);
  font-variant-numeric: tabular-nums;
  color: var(--mobi-text-secondary);
  margin: 0;
}

.ai-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.ai-primary-btn {
  background-color: var(--mobi-primary-fill);
  color: var(--mobi-text-on-primary);
  padding: 0 16px;
  height: 32px;
  border: none;
  border-radius: var(--mobi-radius-full);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
  font-family: var(--mobi-font-sans);
}

.ai-primary-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ai-primary-btn:focus-visible:not(:disabled) {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.ai-new-preset-btn {
  justify-self: start;
}
</style>
