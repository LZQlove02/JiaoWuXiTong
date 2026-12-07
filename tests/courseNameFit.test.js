import { describe, expect, it } from 'vitest'
import { decideNameFit } from '../src/utils/courseNameFit'

// 真实布局参数来自真机（Xiaomi 2211133C，课表格子 1-2 节 = 115px，内边距 5px*2）：
// 系统字体 1.0 → 行高 13.75px；1.5 倍 → 行高 20.6px；单行地点 16px + 2px 间距。
const BASE = { lineHeight: 13.75, innerHeight: 105, roomHeight: 18 }

// 契约（2026-12-07 起）：地点高度永远预留，课程名只按剩余空间取整行。
describe('课程名行数自适应（地点优先）', () => {
  it('1.0 倍字体、20 字课程名：完整显示且保留地点', () => {
    expect(decideNameFit({ ...BASE, naturalLines: 4 })).toEqual({ lines: 4 })
  })

  it('1.5 倍字体、20 字课程名：地点保留，课程名让位到 4 行', () => {
    // (105 - 18) / 20.6 ≈ 4.2 → 4 行
    expect(
      decideNameFit({ naturalLines: 5, lineHeight: 20.6, innerHeight: 105, roomHeight: 18 })
    ).toEqual({ lines: 4 })
  })

  it('1.5 倍字体、超长课程名（8 行）也只吃剩余空间', () => {
    expect(
      decideNameFit({ naturalLines: 8, lineHeight: 20.6, innerHeight: 105, roomHeight: 18 })
    ).toEqual({ lines: 4 })
  })

  it('地点换行成多行时，课程名按扣除后的剩余空间计算', () => {
    // 地点 3 行 ≈ 42px：(105 - 42) / 20.6 ≈ 3.06 → 3 行
    expect(
      decideNameFit({ naturalLines: 9, lineHeight: 20.6, innerHeight: 105, roomHeight: 42 })
    ).toEqual({ lines: 3 })
  })

  it('大格子（3-5 节 233px）在 1.5 倍字体下可容纳 20 字且保留地点', () => {
    expect(
      decideNameFit({ naturalLines: 5, lineHeight: 20.6, innerHeight: 223, roomHeight: 18 })
    ).toEqual({ lines: 5 })
  })

  it('地点高到吃掉整格时，课程名仍保留 1 行可读', () => {
    expect(
      decideNameFit({ naturalLines: 5, lineHeight: 20.6, innerHeight: 105, roomHeight: 96 })
    ).toEqual({ lines: 1 })
    expect(
      decideNameFit({ naturalLines: 5, lineHeight: 20.6, innerHeight: 105, roomHeight: 130 })
    ).toEqual({ lines: 1 })
  })

  it('量不出布局时按不裁处理，避免首帧误删文字', () => {
    expect(
      decideNameFit({ naturalLines: 6, lineHeight: 0, innerHeight: 0, roomHeight: 0 })
    ).toEqual({ lines: 6 })
  })

  it('行数至少为 1，不会算成 0 行', () => {
    expect(
      decideNameFit({ naturalLines: 3, lineHeight: 200, innerHeight: 105, roomHeight: 18 }).lines
    ).toBeGreaterThanOrEqual(1)
  })
})
