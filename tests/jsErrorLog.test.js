import { describe, expect, it } from 'vitest'
import { formatJsError, jsErrorSignature, sanitizeJsError } from '../src/utils/jsErrorLog'

describe('前端错误摘要', () => {
  it('去掉 URL 查询串与片段', () => {
    const text = sanitizeJsError('boom https://example.com/path?token=secret#frag')
    expect(text).toBe('boom https://example.com/path')
  })

  it('去掉控制字符并按上限截断', () => {
    expect(sanitizeJsError('a\u0000b\u0007')).toBe('ab')
    const text = sanitizeJsError('x'.repeat(30), 10)
    expect(text).toHaveLength(11)
    expect(text.endsWith('…')).toBe(true)
  })

  it('去重签名不包含时间，同一错误保持稳定', () => {
    const error = { kind: 'vue', message: 'boom', stack: 'at render' }
    expect(jsErrorSignature(error)).toBe(jsErrorSignature({ ...error }))
  })

  it('生成的摘要包含来源、消息与堆栈，且不含查询串', () => {
    const text = formatJsError({
      kind: 'vue',
      message: '渲染失败 https://example.com/a?token=secret',
      stack: 'at render (https://example.com/app.js?x=1:10:2)',
      source: 'render'
    })
    expect(text).toContain('类型：前端错误')
    expect(text).toContain('来源：vue')
    expect(text).toContain('消息：渲染失败')
    expect(text).toContain('https://example.com/a')
    expect(text).toContain('堆栈：')
    expect(text).not.toContain('token=secret')
    expect(text).not.toContain('x=1')
  })
})
