import { describe, expect, it } from 'vitest'
import { decideNameFit } from '../src/utils/courseNameFit'

// 真实布局参数来自真机（Xiaomi 2211133C，课表格子 1-2 节 = 115px，内边距 5px*2）：
// 系统字体 1.0 → 行高 13.75px；1.5 倍 → 行高 20.6px；教室行 16px + 2px 间距。
const BASE = { lineHeight: 13.75, innerHeight: 105, roomHeight: 18 }

describe('课程名行数自适应', () => {
  it('1.0 倍字体、20 字课程名：完整显示且保留教室', () => {
    const fit = decideNameFit({ ...BASE, naturalLines: 4 })
    expect(fit).toEqual({ lines: 4, compact: false })
  })

  it('1.5 倍字体、20 字课程名：隐藏教室换取整格高度后仍完整', () => {
    const fit = decideNameFit({
      naturalLines: 5,
      lineHeight: 20.6,
      innerHeight: 105,
      roomHeight: 18
    })
    // 105 / 20.6 ≈ 5.09 → 隐藏教室后可放 5 行
    expect(fit).toEqual({ lines: 5, compact: true })
  })

  it('1.5 倍字体、超长课程名（8 行）仍放不下时截断到可用行数', () => {
    const fit = decideNameFit({
      naturalLines: 8,
      lineHeight: 20.6,
      innerHeight: 105,
      roomHeight: 18
    })
    expect(fit.compact).toBe(true)
    expect(fit.lines).toBe(5)
  })

  it('大格子（3-5 节 233px）在 1.5 倍字体下可容纳 20 字且不隐藏教室', () => {
    const fit = decideNameFit({
      naturalLines: 5,
      lineHeight: 20.6,
      innerHeight: 223,
      roomHeight: 18
    })
    expect(fit).toEqual({ lines: 5, compact: false })
  })

  it('教室让位后刚好放下时隐藏教室（优先保证课程名完整）', () => {
    // 3 行 * 20.6 = 61.8；有教室时 (105-18)/20.6 = 4 行，本来放得下 → 不该隐藏
    expect(decideNameFit({ naturalLines: 3, lineHeight: 20.6, ...BASE }).compact).toBe(false)
    // 4 行 * 20.6 = 82.4；有教室 (105-18)/13.75=6 行 → 放得下
    expect(decideNameFit({ naturalLines: 4, lineHeight: 13.75, ...BASE }).compact).toBe(false)
  })

  it('量不出布局时按不裁处理，避免首帧误删文字', () => {
    expect(
      decideNameFit({ naturalLines: 6, lineHeight: 0, innerHeight: 0, roomHeight: 0 })
    ).toEqual({
      lines: 6,
      compact: false
    })
  })

  it('行数至少为 1，不会算成 0 行', () => {
    const fit = decideNameFit({
      naturalLines: 3,
      lineHeight: 200,
      innerHeight: 105,
      roomHeight: 18
    })
    expect(fit.lines).toBeGreaterThanOrEqual(1)
  })
})
