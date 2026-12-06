import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const source = readFileSync('src/views/Schedule.vue', 'utf8')

function blockAt(selector) {
  const start = source.indexOf(selector)
  expect(start).toBeGreaterThanOrEqual(0)
  const open = source.indexOf('{', start)
  expect(open).toBeGreaterThanOrEqual(0)
  let depth = 0
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    if (source[index] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(open + 1, index)
    }
  }
  throw new Error('未找到完整 CSS 块')
}

// 回归护栏：20 字课程名 + 系统字体 1.5 倍时，1-2 节格子（115px）放不下，
// 没有行数上限会被 overflow:hidden 硬裁掉半行且没有省略号（真机 2026-12-06 复现）。
describe('课表格子里的课程名截断', () => {
  it('课程名按可用行数截断并给出省略号', () => {
    const block = blockAt('.block-name {')
    expect(block).toContain('-webkit-line-clamp: var(--name-lines, 3)')
    expect(block).toContain('-webkit-box-orient: vertical')
    expect(block).toContain('overflow: hidden')
  })

  it('行数上限按节次跨度递增，模板把变量传给每个格子', () => {
    expect(source).toContain("'--name-lines': nameLines(item)")
    const fn = source.slice(
      source.indexOf('function nameLines'),
      source.indexOf('function courseColor')
    )
    expect(fn).toContain('span <= 2')
    expect(fn).toContain('return 4')
    expect(fn).toContain('span <= 4')
    expect(fn).toContain('return 6')
    expect(fn).toContain('return 8')
  })

  it('教室信息单行省略，不挤占课程名的高度', () => {
    const block = blockAt('.block-room {')
    expect(block).toContain('text-overflow: ellipsis')
    expect(block).toContain('white-space: nowrap')
  })
})
