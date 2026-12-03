import { describe, expect, it } from 'vitest'
import { safeRedirect } from '../src/utils/redirect'

describe('登录回跳地址', () => {
  it('接受站内绝对路径', () => {
    expect(safeRedirect('/schedule')).toBe('/schedule')
    expect(safeRedirect('/grades?term=1')).toBe('/grades?term=1')
  })

  it('重复的查询参数（数组）回落首页而不是抛错', () => {
    // P3-5：?redirect=/a&redirect=/b 时 router.replace 收到数组会抛错
    expect(safeRedirect(['/a', '/b'])).toBe('/')
  })

  it('拒绝外链与协议相对地址', () => {
    expect(safeRedirect('https://evil.example/')).toBe('/')
    expect(safeRedirect('//evil.example/')).toBe('/')
    expect(safeRedirect('/\\evil.example')).toBe('/')
  })

  it('空值与非法类型回落首页', () => {
    expect(safeRedirect(undefined)).toBe('/')
    expect(safeRedirect(null)).toBe('/')
    expect(safeRedirect(42)).toBe('/')
    expect(safeRedirect('')).toBe('/')
  })
})
