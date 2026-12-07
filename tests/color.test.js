import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COURSE_COLORS } from '../src/api/zf'
import { readableTextColor } from '../src/utils/color'

const themeCss = readFileSync('src/styles/theme.css', 'utf8')

describe('readableTextColor', () => {
  it('深色背景保持白字', () => {
    expect(readableTextColor('#1B5FAA')).toBe('#FFFFFF')
    expect(readableTextColor('#2F855A')).toBe('#FFFFFF')
    expect(readableTextColor('#A16207')).toBe('#FFFFFF')
    expect(readableTextColor('#C05621')).toBe('#FFFFFF')
  })

  it('课表调色板所有颜色都使用白字，避免块内文字黑白混用', () => {
    for (const color of COURSE_COLORS) {
      expect(readableTextColor(color), color).toBe('#FFFFFF')
    }
  })

  it('快捷入口令牌 --accent-1…6 与课表调色板保持同一组色值', () => {
    for (const [index, color] of COURSE_COLORS.entries()) {
      const name = `--accent-${index + 1}`
      const match = themeCss.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))
      expect(match, name).not.toBeNull()
      expect(match[1].toLowerCase(), name).toBe(color.toLowerCase())
    }
  })

  it('白字对比度不足时改用黑字', () => {
    expect(readableTextColor('#F6E05E')).toBe('#000000')
    expect(readableTextColor('#FFFFFF')).toBe('#000000')
  })

  it('支持三位十六进制、大小写与空白', () => {
    expect(readableTextColor(' #fff ')).toBe('#000000')
    expect(readableTextColor('#A16207')).toBe(readableTextColor('#a16207'))
  })

  it('非法颜色回退为白字', () => {
    expect(readableTextColor('')).toBe('#FFFFFF')
    expect(readableTextColor('gold')).toBe('#FFFFFF')
  })
})
