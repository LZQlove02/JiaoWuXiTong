import { describe, expect, it } from 'vitest'
import { readableTextColor } from '../src/utils/color'

describe('readableTextColor', () => {
  it('深色背景保持白字', () => {
    expect(readableTextColor('#1B5FAA')).toBe('#FFFFFF')
    expect(readableTextColor('#2F855A')).toBe('#FFFFFF')
    expect(readableTextColor('#C05621')).toBe('#FFFFFF')
  })

  it('白字对比度不足时改用黑字', () => {
    expect(readableTextColor('#B7791F')).toBe('#000000')
    expect(readableTextColor('#FFFFFF')).toBe('#000000')
  })

  it('支持三位十六进制、大小写与空白', () => {
    expect(readableTextColor(' #fff ')).toBe('#000000')
    expect(readableTextColor('#B7791F')).toBe(readableTextColor('#b7791f'))
  })

  it('非法颜色回退为白字', () => {
    expect(readableTextColor('')).toBe('#FFFFFF')
    expect(readableTextColor('gold')).toBe('#FFFFFF')
  })
})
