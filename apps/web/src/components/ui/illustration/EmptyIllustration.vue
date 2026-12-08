<script setup lang="ts">
/**
 * 空状态插画：稿纸、毛笔、印章共用一套画法。线用文字色，稿纸底用面板色，背后一块柔和色块，
 * 朱砂只出现在印章上。颜色全部来自令牌，深浅色自动切换。
 * 完整版 200×130；紧凑版 120×78，描边加粗到缩小后视觉上仍是约 1.75px，给对话框和侧栏用。
 * 静态图，没有动画。
 */
defineProps<{
  name: `paper` | `images` | `search` | `error`
  compact?: boolean
}>()
</script>

<template>
  <svg
    v-if="name === `paper`"
    class="mobi-illustration"
    :class="{ 'mobi-illustration--compact': compact }"
    viewBox="0 0 200 130"
    role="img"
    aria-label="一张空白稿纸和一支毛笔"
  >
    <rect x="30" y="34" width="140" height="84" rx="16" fill="var(--mobi-tint-sand)" />
    <g transform="rotate(-4 96 58)">
      <rect class="mi-pp" x="62" y="12" width="68" height="92" rx="5" />
      <path class="mi-tx" d="M74 34h44M74 46h44M74 58h30M74 70h38" />
    </g>
    <g transform="rotate(6 82 92)">
      <rect class="mi-seal" x="72" y="82" width="20" height="20" rx="3" />
      <path class="mi-mark" transform="translate(72 82) scale(.3125)" d="M46 11C46 30.5 37 44 17.5 52.5L13.5 44.5C28 37 34.5 26.5 34.5 11Z" />
    </g>
    <g transform="translate(138 60) rotate(32)">
      <rect class="mi-pp" x="-3.5" y="-40" width="7" height="62" rx="3.5" />
      <rect class="mi-pp mi-pp--sand" x="-4.5" y="22" width="9" height="8" rx="2" />
      <path class="mi-ink" d="M-4.5 30C-6 40-2 48 0 54C2 48 6 40 4.5 30Z" />
    </g>
  </svg>

  <svg
    v-else-if="name === `images`"
    class="mobi-illustration"
    :class="{ 'mobi-illustration--compact': compact }"
    viewBox="0 0 200 130"
    role="img"
    aria-label="两张叠在一起的画框"
  >
    <rect x="24" y="30" width="152" height="86" rx="16" fill="var(--mobi-tint-peri)" />
    <g transform="rotate(-6 88 54)">
      <rect class="mi-pp" x="46" y="22" width="84" height="64" rx="5" />
    </g>
    <g transform="rotate(4 122 69)">
      <rect class="mi-pp" x="76" y="34" width="92" height="70" rx="5" />
      <circle class="mi-ln" cx="148" cy="54" r="7" />
      <path class="mi-ln" d="M84 98L106 72L121 87L133 77L158 98" />
    </g>
  </svg>

  <svg
    v-else-if="name === `search`"
    class="mobi-illustration"
    :class="{ 'mobi-illustration--compact': compact }"
    viewBox="0 0 200 130"
    role="img"
    aria-label="放大镜没有找到内容"
  >
    <circle cx="100" cy="64" r="48" fill="var(--mobi-tint-butter)" />
    <rect class="mi-pp" x="64" y="20" width="66" height="84" rx="5" />
    <path class="mi-tx" d="M76 42h42M76 54h42M76 66h24" />
    <circle class="mi-pp mi-pp--butter" cx="122" cy="82" r="19" />
    <path class="mi-ln mi-ln--thick" d="M136 96L156 116" />
    <path class="mi-ln" d="M114 82h16" />
  </svg>

  <svg
    v-else-if="name === `error`"
    class="mobi-illustration"
    :class="{ 'mobi-illustration--compact': compact }"
    viewBox="0 0 200 130"
    role="img"
    aria-label="撕开的稿纸和一滴墨"
  >
    <ellipse cx="100" cy="66" rx="72" ry="48" fill="var(--mobi-tint-blush)" />
    <path class="mi-pp" d="M62 18H138V98L129.5 90L121 98L112.5 90L104 98L95.5 90L87 98L78.5 90L70 98L62 90Z" />
    <path class="mi-tx" d="M74 38h30M74 50h26M74 62h34" />
    <path class="mi-ln" d="M118 18L112 32L121 41L112 56" />
    <circle class="mi-ink" cx="152" cy="98" r="4.5" />
    <circle class="mi-ink" cx="160" cy="89" r="2.2" />
  </svg>
</template>

<style scoped>
.mobi-illustration {
  --ill-sw: 1.75;
  display: block;
  width: 200px;
  height: 130px;
  color: var(--mobi-text);
}

.mobi-illustration--compact {
  --ill-sw: 2.9;
  width: 120px;
  height: 78px;
}

.mi-ln {
  fill: none;
  stroke: currentColor;
  stroke-width: var(--ill-sw);
  stroke-linecap: round;
  stroke-linejoin: round;
}

.mi-ln--thick {
  stroke-width: calc(var(--ill-sw) * 2);
}

.mi-pp {
  fill: var(--mobi-surface);
  stroke: currentColor;
  stroke-width: var(--ill-sw);
  stroke-linejoin: round;
}

.mi-pp--sand {
  fill: var(--mobi-tint-sand);
}

.mi-pp--butter {
  fill: var(--mobi-tint-butter);
}

.mi-tx {
  fill: none;
  stroke: currentColor;
  stroke-width: var(--ill-sw);
  stroke-linecap: round;
  opacity: 0.42;
}

.mi-ink {
  fill: currentColor;
}

.mi-seal {
  fill: var(--mobi-primary);
}

.mi-mark {
  fill: var(--mobi-text-on-primary);
}
</style>
