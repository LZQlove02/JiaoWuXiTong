import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('../src/api', () => ({
  resetAcademicApi: vi.fn(),
  setAcademicApi: vi.fn()
}))
vi.mock('../src/api/zf', () => {
  const ZfAcademicApi = vi.fn(function () {
    this.loginWithSso = vi.fn(async () => ({ id: 'test-student-1', name: '测试' }))
    this.restoreSession = vi.fn(async () => ({ id: 'test-student-1', name: '测试' }))
    this.reloginSilently = vi.fn(async () => ({ ok: false, reason: 'no-ticket' }))
  })
  return { ZfAcademicApi, clearScheduleSnapshot: vi.fn() }
})
vi.mock('../src/api/nativeHttp', () => ({
  clearAuthCookies: vi.fn(async () => {}),
  clearAuthDownloads: vi.fn(async () => {}),
  clearPublicDownloads: vi.fn(async () => {}),
  clearSsoSession: vi.fn(async () => {}),
  loadAuthCookies: vi.fn(async () => ({ restored: false })),
  setKeepAlive: vi.fn(async () => ({ enabled: false })),
  silentRelogin: vi.fn(async () => ({ ok: false, reason: 'no-ticket' })),
  hasSsoTicket: vi.fn(async () => ({ hasTicket: false }))
}))
vi.mock('../src/native/scheduleChangeBridge', () => ({
  clearScheduleChange: vi.fn(async () => {})
}))
vi.mock('../src/native/supportBridge', () => ({
  clearCrashLog: vi.fn(async () => {})
}))
vi.mock('../src/utils/sessionExpiry', () => ({
  setSessionExpiredHandler: vi.fn(),
  notifySessionExpired: vi.fn(async () => false)
}))
vi.mock('../src/utils/dataCache', () => ({ clearDataCaches: vi.fn() }))
vi.mock('../src/utils/portalCache', () => ({ clearPortalCache: vi.fn() }))
vi.mock('../src/stores/academic', () => ({
  useAcademicStore: () => ({ reset: vi.fn(async () => {}) })
}))

import { useAuthStore } from '../src/stores/auth'

describe('退出登录的本机数据清理', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('停止保持登录，并清理附件、崩溃摘要与门户缓存', async () => {
    const auth = useAuthStore()
    const keys = [
      'jiaowu.zf.snapshot.v1',
      'jiaowu.portal.v1.notices.index',
      'jiaowu.data.v1.messages'
    ]
    for (const key of keys) localStorage.setItem(key, 'private')
    expect(await auth.logout()).toBe(true)
    const nativeHttp = await import('../src/api/nativeHttp')
    const support = await import('../src/native/supportBridge')

    expect(nativeHttp.setKeepAlive).toHaveBeenCalledWith(false)
    expect(nativeHttp.clearAuthDownloads).toHaveBeenCalled()
    expect(nativeHttp.clearPublicDownloads).toHaveBeenCalled()
    expect(support.clearCrashLog).toHaveBeenCalled()
    for (const key of keys) expect(localStorage.getItem(key)).toBeNull()
  })

  it('冷启动判定票据失效时只清凭据与附件，保留只读缓存', async () => {
    const nativeHttp = await import('../src/api/nativeHttp')
    const { ZfAcademicApi } = await import('../src/api/zf')
    nativeHttp.loadAuthCookies.mockResolvedValueOnce({ restored: true })
    ZfAcademicApi.mockImplementationOnce(function () {
      this.applySnapshot = vi.fn(() => null)
      this.restoreSession = vi.fn(async () => {
        const error = new Error('会话失效')
        error.sessionExpired = true
        throw error
      })
      this.reloginSilently = vi.fn(async () => ({ ok: false, reason: 'no-ticket' }))
    })

    const auth = useAuthStore()
    await auth.bootstrap()

    const { clearScheduleSnapshot } = await import('../src/api/zf')
    const { clearScheduleChange } = await import('../src/native/scheduleChangeBridge')
    const { clearPortalCache } = await import('../src/utils/portalCache')
    const { clearDataCaches } = await import('../src/utils/dataCache')

    // 票据确实失效：凭据与可能含他人材料的附件必须清掉
    expect(nativeHttp.clearAuthCookies).toHaveBeenCalled()
    expect(nativeHttp.clearAuthDownloads).toHaveBeenCalled()
    expect(nativeHttp.clearPublicDownloads).toHaveBeenCalled()
    // 但课表快照与个人缓存要留着：用户还能看上次的课表，再从横幅重新登录
    expect(clearScheduleChange).not.toHaveBeenCalled()
    expect(clearScheduleSnapshot).not.toHaveBeenCalled()
    expect(clearDataCaches).not.toHaveBeenCalled()
    expect(clearPortalCache).not.toHaveBeenCalled()
    expect(auth.sessionExpired).toBe(true)
  })

  it('静默换票遇到网络失败时保留本机会话，等待下次重试', async () => {
    const nativeHttp = await import('../src/api/nativeHttp')
    const { ZfAcademicApi } = await import('../src/api/zf')
    nativeHttp.loadAuthCookies.mockResolvedValueOnce({ restored: true })
    ZfAcademicApi.mockImplementationOnce(function () {
      this.applySnapshot = vi.fn(() => null)
      this.restoreSession = vi.fn(async () => {
        const error = new Error('会话失效')
        error.sessionExpired = true
        throw error
      })
    })
    // 静默换票会新建一个 API 实例，单独指定本次结果
    ZfAcademicApi.mockImplementationOnce(function () {
      this.reloginSilently = vi.fn(async () => ({ ok: false, reason: 'network' }))
    })

    const auth = useAuthStore()
    await auth.bootstrap()

    const { clearScheduleSnapshot } = await import('../src/api/zf')
    const { clearScheduleChange } = await import('../src/native/scheduleChangeBridge')
    const { clearPortalCache } = await import('../src/utils/portalCache')
    const { clearDataCaches } = await import('../src/utils/dataCache')

    expect(auth.isLoggedIn).toBe(false)
    expect(nativeHttp.clearAuthCookies).not.toHaveBeenCalled()
    expect(clearScheduleChange).not.toHaveBeenCalled()
    expect(clearScheduleSnapshot).not.toHaveBeenCalled()
    expect(clearDataCaches).not.toHaveBeenCalled()
    expect(clearPortalCache).not.toHaveBeenCalled()
    expect(nativeHttp.clearAuthDownloads).not.toHaveBeenCalled()
    expect(nativeHttp.clearPublicDownloads).not.toHaveBeenCalled()
  })
})
