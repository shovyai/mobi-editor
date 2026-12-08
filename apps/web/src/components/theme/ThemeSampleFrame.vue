<script setup lang="ts">
withDefaults(defineProps<{
  scopeId: string
  markup: string
  size?: `compact` | `panel` | `library`
}>(), {
  size: `panel`,
})
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <span
    :id="scopeId"
    class="theme-sample-frame"
    :data-size="size"
    v-html="markup"
  />
</template>

<style lang="less">
.theme-sample-frame {
  --theme-sample-scale: 0.42;
  display: block;
  width: 100%;
  min-width: 0;
  overflow: hidden;
  box-sizing: border-box;
  pointer-events: none;

  .theme-sample__page {
    display: block;
    width: calc(100% / var(--theme-sample-scale));
    transform: scale(var(--theme-sample-scale));
    transform-origin: top left;
  }

  &[data-size='compact'] {
    --theme-sample-scale: 0.2;
    height: 2.5rem;
    border: 1px solid hsl(var(--border));
    border-radius: 0.35rem;
    background: hsl(var(--background));
    box-shadow: 0 1px 3px hsl(var(--foreground) / 0.12);
  }

  &[data-size='panel'] {
    height: 7.2rem;
    border: 1px solid hsl(var(--border));
    border-radius: 0.35rem;
    background: hsl(var(--background));
  }

  &[data-size='library'] {
    height: 7.4rem;
    border-radius: 6px;
    background: hsl(var(--secondary) / 0.35);
  }
}
</style>
