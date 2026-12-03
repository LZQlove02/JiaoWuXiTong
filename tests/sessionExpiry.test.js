import { describe, expect, it, vi } from 'vitest'
import { notifySessionExpired, setSessionExpiredHandler } from '../src/utils/sessionExpiry'
import { cacheOfflineLabel } from '../src/composables/useCacheOfflineLabel'

describe('缓存横幅原因文案', () => {
  it('会话到期与断网给出不同的文案', () => {
    // P3-1：会话守卫拒绝请求时板块同样标记离线，不能提示用户去检查网络
    expect(cacheOfflineLabel(true)).toBe('登录已过期，显示缓存')
    expect(cacheOfflineLabel(false)).toBe('网络不可用，显示缓存')
  })
})

describe('会话失效通知', () => {
  it('未注册处理器时不报错', () => {
    setSessionExpiredHandler(null)
    expect(() => notifySessionExpired()).not.toThrow()
  })

  it('注册后只调用一次处理器，处理器抛错不向上传播', () => {
    const handler = vi.fn(() => {
      throw new Error('boom')
    })
    setSessionExpiredHandler(handler)
    expect(() => notifySessionExpired()).not.toThrow()
    expect(handler).toHaveBeenCalledTimes(1)
    setSessionExpiredHandler(null)
  })
})
