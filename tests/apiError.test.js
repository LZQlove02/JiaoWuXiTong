import { describe, expect, it } from 'vitest'
import { apiError } from '../src/utils/apiError'

describe('业务错误标记', () => {
  it('保留 Error 语义并挂上分类标记', () => {
    const error = apiError('登录会话已失效', { sessionExpired: true })
    expect(error).toBeInstanceOf(Error)
    expect(error.message).toBe('登录会话已失效')
    expect(error.sessionExpired).toBe(true)
    expect(error.stack).toBeTruthy()
  })

  it('可同时携带状态码与权限标记', () => {
    const error = apiError('接口返回 403', { status: 403, forbidden: true })
    expect(error.status).toBe(403)
    expect(error.forbidden).toBe(true)
    expect(error.sessionExpired).toBeUndefined()
  })

  it('不传标记时等同于普通 Error', () => {
    const error = apiError('普通失败')
    expect(error.parseError).toBeUndefined()
    expect(error.network).toBeUndefined()
  })
})
