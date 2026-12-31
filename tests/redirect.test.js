import { describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import router from '../src/router'
import { useAuthStore } from '../src/stores/auth'
import { openDeepLink } from '../src/utils/deepLink'
import { safeRedirect, watchLoginRedirect } from '../src/utils/redirect'
import Login from '../src/views/Login.vue'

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
    expect(safeRedirect('/login?redirect=/grades')).toBe('/')
    expect(safeRedirect('/unregistered', { resolve: () => ({ matched: [] }) })).toBe('/')
  })

  it('空值与非法类型回落首页', () => {
    expect(safeRedirect(undefined)).toBe('/')
    expect(safeRedirect(null)).toBe('/')
    expect(safeRedirect(42)).toBe('/')
    expect(safeRedirect('')).toBe('/')
  })
})

describe('快捷方式登录回跳', () => {
  it.each([
    ['jiaowu://grades', '/grades'],
    ['jiaowu://notice/N1', '/notices/N1'],
    ['jiaowu://message/M1', '/messages?id=M1']
  ])('冷启动 %s，取消后重试只消费一次原始目标', async (url, target) => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore(pinia)
    await router.replace('/')
    const stop = watchLoginRedirect(router, auth)
    const app = createApp(Login).use(pinia).use(router)
    const root = document.createElement('div')
    try {
      auth.restoring = true
      vi.spyOn(auth, 'bootstrap').mockImplementation(async () => {
        auth.restoring = false
        return false
      })
      await openDeepLink(router, auth, url)
      await openDeepLink(router, auth, 'jiaowu://notice/..%2F')
      expect(auth.bootstrap).toHaveBeenCalledTimes(1)
      expect(router.currentRoute.value.name).toBe('login')
      expect(router.currentRoute.value.query.redirect).toBe(target)
      const replace = vi.spyOn(router, 'replace')
      vi.spyOn(auth, 'loginWithSso')
        .mockRejectedValueOnce(new Error('已取消'))
        .mockImplementationOnce(async () => {
          auth.user = { name: '测试' }
        })
      app.mount(root)
      root.querySelector('.sso').click()
      await vi.waitFor(() => expect(root.textContent).toContain('已取消'))
      expect(router.currentRoute.value.query.redirect).toBe(target)
      expect(replace).not.toHaveBeenCalled()
      root.querySelector('.sso').click()
      await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe(target))
      expect(replace.mock.calls).toEqual([[target]])
      expect(router.currentRoute.value.query.redirect).toBeUndefined()
    } finally {
      stop()
      app.unmount()
      vi.restoreAllMocks()
    }
  })

  it('新快捷方式替换旧目标，迟到恢复只回跳到最新目标', async () => {
    setActivePinia(createPinia())
    const auth = useAuthStore()
    await router.replace('/')
    const stop = watchLoginRedirect(router, auth)
    try {
      await openDeepLink(router, auth, 'jiaowu://grades')
      await openDeepLink(router, auth, 'jiaowu://notice/N2')
      const replace = vi.spyOn(router, 'replace')
      auth.user = { name: '测试' }
      auth.lateRecoveredAt = Date.now()
      await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/notices/N2'))
      expect(replace.mock.calls).toEqual([['/notices/N2']])
    } finally {
      stop()
      vi.restoreAllMocks()
    }
  })

  it('允许只读会话主动重新认证，恢复时按原目标跳转', async () => {
    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.user = { name: '测试' }
    auth.sessionExpired = true
    const stop = watchLoginRedirect(router, auth)
    try {
      await router.replace({ path: '/login', query: { redirect: '/schedule' } })
      await nextTick()
      expect(router.currentRoute.value.name).toBe('login')
      auth.sessionExpired = false
      await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/schedule'))
    } finally {
      stop()
    }
  })
})
