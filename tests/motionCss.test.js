import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/styles/base.css', 'utf8')

function blockAt(selector) {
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

describe('动效降级 CSS', () => {
  it('关闭动效时清零动画与过渡延迟', () => {
    const block = blockAt("html[data-motion='off'] *,")
    expect(block).toContain('animation-delay: 0s !important')
    expect(block).toContain('transition-delay: 0s !important')
  })

  it('系统减弱动效时清零动画与过渡延迟', () => {
    const block = blockAt('@media (prefers-reduced-motion: reduce)')
    expect(block).toContain('animation-delay: 0s !important')
    expect(block).toContain('transition-delay: 0s !important')
  })
})
