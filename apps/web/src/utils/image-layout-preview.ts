import type { MediaLayoutPreset } from '@/utils/image-layouts'

export interface PresetPreviewCell {
  left: string
  top: string
  width: string
  height: string
  tone: `strong` | `soft` | `muted`
}

export interface PresetPreviewBand {
  left: string
  top: string
  width: string
  height: string
}

export interface PresetPreviewBlueprint {
  cells: PresetPreviewCell[]
  bands?: PresetPreviewBand[]
}

export const presetPreviewBlueprints: Record<string, PresetPreviewBlueprint> = {
  'hero-image': {
    cells: [{ left: `8%`, top: `12%`, width: `84%`, height: `62%`, tone: `strong` }],
  },
  'frame-single': {
    cells: [{ left: `14%`, top: `18%`, width: `72%`, height: `56%`, tone: `soft` }],
    bands: [{ left: `22%`, top: `79%`, width: `56%`, height: `7%` }],
  },
  'scroll-window': {
    cells: [{ left: `18%`, top: `10%`, width: `64%`, height: `70%`, tone: `strong` }],
    bands: [{ left: `22%`, top: `18%`, width: `56%`, height: `34%` }],
  },
  'duo-gallery': {
    cells: [
      { left: `8%`, top: `15%`, width: `39%`, height: `58%`, tone: `strong` },
      { left: `53%`, top: `15%`, width: `39%`, height: `58%`, tone: `soft` },
    ],
  },
  'vertical-pair': {
    cells: [
      { left: `10%`, top: `12%`, width: `80%`, height: `26%`, tone: `strong` },
      { left: `10%`, top: `48%`, width: `80%`, height: `26%`, tone: `soft` },
    ],
  },
  'duo-focus': {
    cells: [
      { left: `8%`, top: `12%`, width: `50%`, height: `64%`, tone: `strong` },
      { left: `63%`, top: `22%`, width: `29%`, height: `44%`, tone: `muted` },
    ],
  },
  'triptych-gallery': {
    cells: [
      { left: `6%`, top: `18%`, width: `26%`, height: `52%`, tone: `strong` },
      { left: `37%`, top: `18%`, width: `26%`, height: `52%`, tone: `soft` },
      { left: `68%`, top: `18%`, width: `26%`, height: `52%`, tone: `muted` },
    ],
  },
  'vertical-strip': {
    cells: [
      { left: `12%`, top: `10%`, width: `76%`, height: `18%`, tone: `strong` },
      { left: `12%`, top: `38%`, width: `76%`, height: `18%`, tone: `soft` },
      { left: `12%`, top: `66%`, width: `76%`, height: `18%`, tone: `muted` },
    ],
  },
  'filmstrip-gallery': {
    cells: [
      { left: `8%`, top: `12%`, width: `24%`, height: `64%`, tone: `strong` },
      { left: `38%`, top: `12%`, width: `24%`, height: `64%`, tone: `soft` },
      { left: `68%`, top: `12%`, width: `24%`, height: `64%`, tone: `muted` },
    ],
  },
  'stack-gallery': {
    cells: [
      { left: `8%`, top: `10%`, width: `84%`, height: `36%`, tone: `strong` },
      { left: `8%`, top: `54%`, width: `39%`, height: `24%`, tone: `soft` },
      { left: `53%`, top: `54%`, width: `39%`, height: `24%`, tone: `muted` },
    ],
  },
  'mosaic-focus': {
    cells: [
      { left: `8%`, top: `12%`, width: `48%`, height: `62%`, tone: `strong` },
      { left: `61%`, top: `12%`, width: `31%`, height: `27%`, tone: `soft` },
      { left: `61%`, top: `47%`, width: `31%`, height: `27%`, tone: `muted` },
    ],
  },
  'split-left': {
    cells: [{ left: `8%`, top: `16%`, width: `44%`, height: `54%`, tone: `strong` }],
    bands: [
      { left: `58%`, top: `18%`, width: `28%`, height: `8%` },
      { left: `58%`, top: `33%`, width: `32%`, height: `6%` },
      { left: `58%`, top: `45%`, width: `26%`, height: `6%` },
    ],
  },
  'split-right': {
    cells: [{ left: `48%`, top: `16%`, width: `44%`, height: `54%`, tone: `strong` }],
    bands: [
      { left: `12%`, top: `18%`, width: `28%`, height: `8%` },
      { left: `12%`, top: `33%`, width: `32%`, height: `6%` },
      { left: `12%`, top: `45%`, width: `26%`, height: `6%` },
    ],
  },
  'spotlight-card': {
    cells: [{ left: `8%`, top: `10%`, width: `84%`, height: `44%`, tone: `strong` }],
    bands: [{ left: `16%`, top: `58%`, width: `68%`, height: `22%` }],
  },
  'caption-band': {
    cells: [{ left: `8%`, top: `10%`, width: `84%`, height: `48%`, tone: `strong` }],
    bands: [{ left: `18%`, top: `64%`, width: `64%`, height: `12%` }],
  },
  'story-pair': {
    cells: [
      { left: `8%`, top: `12%`, width: `39%`, height: `36%`, tone: `strong` },
      { left: `53%`, top: `12%`, width: `39%`, height: `36%`, tone: `soft` },
    ],
    bands: [
      { left: `8%`, top: `56%`, width: `39%`, height: `14%` },
      { left: `53%`, top: `56%`, width: `39%`, height: `14%` },
    ],
  },
  'polaroid-single': {
    cells: [{ left: `30%`, top: `12%`, width: `40%`, height: `52%`, tone: `strong` }],
    bands: [
      { left: `26%`, top: `8%`, width: `48%`, height: `78%` },
      { left: `34%`, top: `70%`, width: `32%`, height: `8%` },
    ],
  },
  'shadow-card-single': {
    cells: [{ left: `12%`, top: `14%`, width: `76%`, height: `52%`, tone: `strong` }],
    bands: [{ left: `17%`, top: `70%`, width: `66%`, height: `8%` }],
  },
  'full-bleed-single': {
    cells: [{ left: `0%`, top: `14%`, width: `100%`, height: `54%`, tone: `strong` }],
    bands: [{ left: `0%`, top: `74%`, width: `44%`, height: `7%` }],
  },
  'compare-pair': {
    cells: [
      { left: `7%`, top: `16%`, width: `40%`, height: `56%`, tone: `strong` },
      { left: `53%`, top: `16%`, width: `40%`, height: `56%`, tone: `muted` },
    ],
    bands: [{ left: `49.6%`, top: `12%`, width: `0.8%`, height: `64%` }],
  },
  'magazine-spread': {
    cells: [
      { left: `8%`, top: `16%`, width: `42%`, height: `56%`, tone: `strong` },
      { left: `50%`, top: `16%`, width: `42%`, height: `56%`, tone: `soft` },
    ],
  },
  'quad-grid': {
    cells: [
      { left: `13%`, top: `10%`, width: `36%`, height: `36%`, tone: `strong` },
      { left: `51%`, top: `10%`, width: `36%`, height: `36%`, tone: `soft` },
      { left: `13%`, top: `50%`, width: `36%`, height: `36%`, tone: `muted` },
      { left: `51%`, top: `50%`, width: `36%`, height: `36%`, tone: `soft` },
    ],
  },
  'hero-trio': {
    cells: [
      { left: `8%`, top: `10%`, width: `84%`, height: `40%`, tone: `strong` },
      { left: `8%`, top: `56%`, width: `26%`, height: `26%`, tone: `soft` },
      { left: `37%`, top: `56%`, width: `26%`, height: `26%`, tone: `muted` },
      { left: `66%`, top: `56%`, width: `26%`, height: `26%`, tone: `soft` },
    ],
  },
  'numbered-figure': {
    cells: [{ left: `10%`, top: `10%`, width: `80%`, height: `48%`, tone: `strong` }],
    bands: [
      { left: `14%`, top: `15%`, width: `12%`, height: `10%` },
      { left: `10%`, top: `66%`, width: `56%`, height: `7%` },
      { left: `10%`, top: `77%`, width: `44%`, height: `6%` },
    ],
  },
  'gradient-caption': {
    cells: [{ left: `8%`, top: `12%`, width: `84%`, height: `64%`, tone: `strong` }],
    bands: [
      { left: `8%`, top: `56%`, width: `84%`, height: `20%` },
      { left: `14%`, top: `62%`, width: `44%`, height: `8%` },
    ],
  },
  'quote-figure': {
    cells: [{ left: `10%`, top: `10%`, width: `80%`, height: `44%`, tone: `strong` }],
    bands: [
      { left: `10%`, top: `62%`, width: `1.6%`, height: `22%` },
      { left: `16%`, top: `63%`, width: `60%`, height: `7%` },
      { left: `16%`, top: `74%`, width: `40%`, height: `6%` },
    ],
  },
  'double-rule-single': {
    cells: [{ left: `18%`, top: `22%`, width: `64%`, height: `42%`, tone: `strong` }],
    bands: [
      { left: `12%`, top: `15%`, width: `76%`, height: `56%` },
      { left: `38%`, top: `76%`, width: `24%`, height: `6%` },
    ],
  },
  'passepartout-single': {
    cells: [{ left: `25%`, top: `26%`, width: `50%`, height: `34%`, tone: `strong` }],
    bands: [
      { left: `14%`, top: `14%`, width: `72%`, height: `60%` },
      { left: `36%`, top: `64%`, width: `28%`, height: `6%` },
    ],
  },
  'dashed-note-single': {
    cells: [{ left: `20%`, top: `24%`, width: `60%`, height: `38%`, tone: `soft` }],
    bands: [
      { left: `14%`, top: `17%`, width: `72%`, height: `54%` },
      { left: `20%`, top: `75%`, width: `34%`, height: `6%` },
    ],
  },
  'accent-band-single': {
    cells: [{ left: `10%`, top: `28%`, width: `80%`, height: `38%`, tone: `strong` }],
    bands: [
      { left: `10%`, top: `18%`, width: `80%`, height: `6%` },
      { left: `10%`, top: `70%`, width: `80%`, height: `6%` },
    ],
  },
  'duo-framed-gallery': {
    cells: [
      { left: `11%`, top: `24%`, width: `34%`, height: `44%`, tone: `strong` },
      { left: `55%`, top: `24%`, width: `34%`, height: `44%`, tone: `soft` },
    ],
    bands: [
      { left: `7%`, top: `19%`, width: `42%`, height: `54%` },
      { left: `51%`, top: `19%`, width: `42%`, height: `54%` },
    ],
  },
  'triptych-framed-gallery': {
    cells: [
      { left: `9%`, top: `28%`, width: `23%`, height: `36%`, tone: `strong` },
      { left: `38.5%`, top: `28%`, width: `23%`, height: `36%`, tone: `soft` },
      { left: `68%`, top: `28%`, width: `23%`, height: `36%`, tone: `muted` },
    ],
    bands: [
      { left: `6%`, top: `23%`, width: `29%`, height: `46%` },
      { left: `35.5%`, top: `23%`, width: `29%`, height: `46%` },
      { left: `65%`, top: `23%`, width: `29%`, height: `46%` },
    ],
  },
}

export function getPresetPreviewBlueprint(presetId: string) {
  return presetPreviewBlueprints[presetId] ?? presetPreviewBlueprints[`hero-image`]
}

export function imageLayoutCardTitle(preset: MediaLayoutPreset) {
  return `${preset.name} · ${preset.cue}`
}
