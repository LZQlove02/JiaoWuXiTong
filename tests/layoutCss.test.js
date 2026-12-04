import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/views/Home.vue', 'utf8')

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

describe('千恋万花 hero 背景', () => {
  it('放大背景层以裁掉素材自带的白边', () => {
    const block = blockAt('.senren-hero-bg {')
    expect(block).toContain('background-size: cover')
    expect(block).toContain('transform: scale(1.06)')
    expect(block).toContain('transform-origin: center')
  })
})
