// 千恋万花皮肤的基础配色登记表。
// CSS、首帧脚本与 Android 组件无法直接引用这里，因此 senren.css / index.html /
// WidgetTheme.java 仍各自保留一份值；tests/senrenPalette.test.js 会校验各处与这里一致。
export const SENREN_PALETTE = {
  light: {
    brand: '#a63a2e',
    brandSoft: 'rgba(166, 58, 46, 0.1)',
    bg: '#f7f1e3',
    card: '#fffdf7',
    cardMuted: '#f0e8d8',
    text: '#2b2622',
    textSecondary: '#6b6259',
    textTertiary: '#948a7c',
    border: '#ded3c2',
    success: '#4f7a4a',
    danger: '#a63a2e',
    dangerFill: '#a63a2e',
    warning: '#b07a1e',
    gold: '#b8912f',
    goldLine: 'rgba(184, 145, 47, 0.28)',
    goldSoft: 'rgba(184, 145, 47, 0.14)',
    hydrangea: '#7468a8',
    indigo: '#2e4a6b',
    pattern: 'rgba(166, 58, 46, 0.055)'
  },
  dark: {
    brand: '#e0654f',
    brandSoft: 'rgba(224, 101, 79, 0.18)',
    bg: '#0e1626',
    card: '#151f30',
    cardMuted: '#1c2940',
    text: '#f3eee6',
    textSecondary: '#b8afa2',
    textTertiary: '#857e73',
    border: '#2a3547',
    success: '#7fcb8a',
    danger: '#f08a7a',
    dangerFill: '#a63a2e',
    warning: '#e5c15a',
    gold: '#e5c15a',
    goldLine: 'rgba(229, 193, 90, 0.3)',
    goldSoft: 'rgba(229, 193, 90, 0.15)',
    hydrangea: '#a99be0',
    indigo: '#8fb3d9',
    pattern: 'rgba(201, 79, 61, 0.075)'
  }
}

// 六色课程盘：顺序与 Android WidgetTheme.SENREN_COURSE / WidgetBitmapRenderer.tierOf 一致。
export const SENREN_COURSE_COLORS = [
  '#a63a2e',
  '#2e4a6b',
  '#7468a8',
  '#5f7f53',
  '#7a4b63',
  '#2f6f6b'
]
