import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const home = readFileSync('src/views/Home.vue', 'utf8')
const base = readFileSync('src/styles/base.css', 'utf8')
const tabs = readFileSync('src/components/TabBar.vue', 'utf8')

function blockAt(css, selector) {
  const start = css.indexOf(selector)
  expect(start).toBeGreaterThanOrEqual(0)
  const open = css.indexOf('{', start)
  expect(open).toBeGreaterThanOrEqual(0)
  let depth = 0
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1
    if (css[index] === '}') {
      depth -= 1
      if (depth === 0) return css.slice(open + 1, index)
    }
  }
  throw new Error('未找到完整 CSS 块')
}

describe('千恋万花 hero 背景', () => {
  it('放大背景层以裁掉素材自带的白边', () => {
    const block = blockAt(home, '.senren-hero-bg {')
    expect(block).toContain('background-size: cover')
    expect(block).toContain('transform: scale(1.06)')
    expect(block).toContain('transform-origin: center')
  })
})

describe('主页面底部导航', () => {
  it('底栏在纵向布局内独立占位，只有内容区滚动', () => {
    const shell = blockAt(base, '.app-shell {')
    const main = blockAt(base, '.app-main {')
    const bar = blockAt(tabs, '.tab-bar {')
    expect(shell).toContain('flex-direction: column')
    expect(main).toContain('min-height: 0')
    expect(main).toContain('overflow-y: auto')
    expect(bar).toContain('flex: none')
    expect(bar).toContain('position: relative')
    expect(blockAt(tabs, "[data-skin='senren'] .tab-bar {")).not.toContain('position:')
  })

  it('底栏处理安全区，主页面不再重复预留底栏高度', () => {
    const bar = blockAt(tabs, '.tab-bar {')
    expect(bar).toContain('height: calc(var(--tab-height) + env(safe-area-inset-bottom))')
    expect(bar).toContain('padding-bottom: env(safe-area-inset-bottom)')
    expect(blockAt(base, '.page.page--tab {')).toContain('padding-bottom: var(--space-4)')
  })
})
