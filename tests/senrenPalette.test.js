import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { SENREN_COURSE_COLORS, SENREN_PALETTE } from '../src/senren/palette'

// 配色在 CSS / 首帧脚本 / Android 资源里各有一份副本，这里统一校验，
// 任何一处改色漏同步都会让单测失败。
const CSS_VARIABLES = {
  brand: 'brand',
  brandSoft: 'brand-soft',
  bg: 'bg',
  card: 'card',
  cardMuted: 'card-muted',
  text: 'text',
  textSecondary: 'text-secondary',
  textTertiary: 'text-tertiary',
  border: 'border',
  success: 'success',
  danger: 'danger',
  dangerFill: 'danger-fill',
  warning: 'warning',
  gold: 'senren-gold',
  goldLine: 'senren-gold-line',
  goldSoft: 'senren-gold-soft',
  hydrangea: 'senren-hydrangea',
  indigo: 'senren-indigo',
  pattern: 'senren-pattern'
}

function read(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8')
}

function normalize(value) {
  return String(value).replace(/\s+/g, ' ').trim().toLowerCase()
}

function cssBlock(css, selector) {
  const start = css.indexOf(selector)
  expect(start).toBeGreaterThanOrEqual(0)
  const open = css.indexOf('{', start)
  const close = css.indexOf('}', open)
  expect(open).toBeGreaterThanOrEqual(0)
  expect(close).toBeGreaterThan(open)
  return css.slice(open + 1, close)
}

function cssVariables(block) {
  return Object.fromEntries(
    Object.entries(CSS_VARIABLES).map(([key, variable]) => {
      const match = block.match(new RegExp(`--${variable}:\\s*([^;]+);`))
      return [key, match ? normalize(match[1]) : '']
    })
  )
}

function expectedVariables(palette) {
  return Object.fromEntries(Object.keys(CSS_VARIABLES).map((key) => [key, normalize(palette[key])]))
}

describe('千恋万花配色一致性', () => {
  const css = read('../src/styles/senren.css')

  it('senren.css 浅色变量与 palette.js 一致', () => {
    const block = cssBlock(css, ":root[data-skin='senren'] {")
    expect(cssVariables(block)).toEqual(expectedVariables(SENREN_PALETTE.light))
  })

  it('senren.css 深色变量与 palette.js 一致', () => {
    const block = cssBlock(css, ":root[data-skin='senren'][data-theme='dark'] {")
    expect(cssVariables(block)).toEqual(expectedVariables(SENREN_PALETTE.dark))
  })

  it('首帧脚本使用同一背景色', () => {
    const html = read('../index.html')
    expect(html).toContain(`'${SENREN_PALETTE.light.bg}'`)
    expect(html).toContain(`'${SENREN_PALETTE.dark.bg}'`)
  })

  it('Android 组件配色与 palette.js 一致', () => {
    const java = read(
      '../android/app/src/main/java/com/lzqlove/jiaowu/widget/WidgetTheme.java'
    ).toLowerCase()

    // 组件固定浅色：和纸底、主文字、二级/三级文字、描边、强调色
    for (const argb of [
      '0xfffffdf7',
      '0xff2b2622',
      '0xff6b6259',
      '0xff948a7c',
      '0xffded3c2',
      '0xffa63a2e'
    ]) {
      expect(java).toContain(argb)
    }

    // 六色课程盘必须按顺序完全一致，避免只改了其中一档却仍能通过包含判断
    const courseBlock = java.match(/senren_course\s*=\s*\{([\s\S]*?)\};/)
    expect(courseBlock).not.toBeNull()
    const javaCourseColors = [...courseBlock[1].matchAll(/0x([0-9a-f]{8})/g)].map(
      (match) => match[1]
    )
    expect(javaCourseColors).toEqual(SENREN_COURSE_COLORS.map((color) => `ff${color.slice(1)}`))
  })

  it('组件和纸 drawable 使用同一底色与金色描边', () => {
    const card = SENREN_PALETTE.light.card
    const gold = SENREN_PALETTE.light.gold

    const background = read(
      '../android/app/src/main/res/drawable/widget_senren_bg.xml'
    ).toLowerCase()
    expect(background).toContain(card)
    expect(background).toContain(gold)

    // 玻璃档固定 90% 和纸底与 40% 金色描边，避免被误调成普通玻璃的透明度
    const glass = read('../android/app/src/main/res/drawable/widget_senren_glass.xml').toLowerCase()
    expect(glass).toContain(`#e6${card.slice(1)}`)
    expect(glass).toContain(`#66${gold.slice(1)}`)
  })
})
