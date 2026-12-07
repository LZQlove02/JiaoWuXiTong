import { describe, expect, it } from 'vitest'
import { formatListDate, formatShortTime } from '../src/utils/date'

describe('列表日期格式', () => {
  const now = new Date('2026-12-07T10:00:00')

  it('同年只给月-日', () => {
    expect(formatListDate('2026-12-01', now)).toBe('12-01')
    expect(formatListDate('2026-01-09 17:16', now)).toBe('01-09')
  })

  it('跨年补年份', () => {
    expect(formatListDate('2021-02-26', now)).toBe('2021-02-26')
    expect(formatListDate('2025-12-31', now)).toBe('2025-12-31')
  })

  it('无法解析时原样返回，不吞掉内容', () => {
    expect(formatListDate('待定', now)).toBe('待定')
    expect(formatListDate('', now)).toBe('')
    expect(formatListDate(null, now)).toBe('')
  })
})

describe('列表时间格式', () => {
  it('带秒的时间只保留月-日 时:分', () => {
    expect(formatShortTime('2026-10-08 15:56:39')).toBe('10-08 15:56')
  })

  it('不带秒或使用 T 分隔时同样归一', () => {
    expect(formatShortTime('2026-10-08 15:56')).toBe('10-08 15:56')
    expect(formatShortTime('2026-10-08T15:56:39')).toBe('10-08 15:56')
  })

  it('无法解析时原样返回', () => {
    expect(formatShortTime('昨天')).toBe('昨天')
    expect(formatShortTime('')).toBe('')
    expect(formatShortTime(null)).toBe('')
  })
})
