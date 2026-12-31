import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { api, resetAcademicApi } from '../src/api'
import * as native from '../src/api/nativeHttp'
import { useAuthStore } from '../src/stores/auth'
import { useAcademicStore } from '../src/stores/academic'
import { notifySessionExpired } from '../src/utils/sessionExpiry'
import { readPortalCache, writePortalCache } from '../src/utils/portalCache'
import { clearScheduleChange } from '../src/native/scheduleChangeBridge'

vi.mock('../src/api/nativeHttp', () => ({
  authGet: vi.fn(),
  authPost: vi.fn(),
  isDebugBuild: vi.fn(async () => false),
  loginWithSso: vi.fn(async () => ({ cookieHeader: 'candidate' })),
  setAuthCookies: vi.fn(async () => ({ binding: 'binding-A' })),
  clearAuthCookies: vi.fn(async () => {}),
  clearAuthDownloads: vi.fn(async () => {}),
  clearPublicDownloads: vi.fn(async () => {}),
  clearSsoSession: vi.fn(async () => {}),
  setKeepAlive: vi.fn(async () => {}),
  loadAuthCookies: vi.fn(async () => ({ restored: true, binding: 'binding-A' })),
  silentRelogin: vi.fn(async () => ({ ok: false, reason: 'no-ticket' }))
}))
vi.mock('../src/native/scheduleChangeBridge', () => ({
  clearScheduleChange: vi.fn(async () => true),
  scheduleChangeAvailable: () => false
}))

const key = 'jiaowu.zf.snapshot.v1'
const notice = 'notices.detail.same-id'
function response(id) {
  return {
    status: 200,
    verificationCookie: 'confirmed',
    body: JSON.stringify({ xsxx: { XH: id }, kbList: [] })
  }
}
async function login(auth, id = 'A') {
  native.authGet.mockResolvedValueOnce(response(id))
  await auth.loginWithSso()
}

describe('会话提交与账号切换边界', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    setActivePinia(createPinia())
    resetAcademicApi()
  })

  it('只提交经课表校验并轮换的凭据，冷启动断网仍有新账号快照', async () => {
    const auth = useAuthStore()
    await login(auth)
    expect(native.authGet).toHaveBeenCalledWith(expect.stringContaining('/kbcx/'), 'candidate')
    expect(native.setAuthCookies).toHaveBeenCalledWith('confirmed')
    native.authGet.mockRejectedValue(new Error('网络错误'))
    setActivePinia(createPinia())
    const cold = useAuthStore()
    expect(await cold.bootstrap()).toBe(true)
    expect(cold.user.id).toBe('A')
    expect(useAcademicStore().schedule.isSnapshot).toBe(true)
  })

  it.each(['legacy', 'mismatch'])(
    '凭据与快照没有共同标识时不能离线进入登录态：%s',
    async (kind) => {
      await login(useAuthStore())
      const stored = JSON.parse(localStorage.getItem(key))
      if (kind === 'legacy') delete stored.binding
      else stored.binding = 'another-login'
      localStorage.setItem(key, JSON.stringify(stored))
      native.authGet.mockRejectedValue(new Error('断网'))
      setActivePinia(createPinia())
      const cold = useAuthStore()
      expect(await cold.bootstrap()).toBe(false)
      expect(cold.user).toBeNull()
      expect(useAcademicStore().schedule).toBeNull()
      native.authGet.mockResolvedValueOnce(response('A'))
      expect(await cold.retryBootstrap()).toBe(true)
      expect(JSON.parse(localStorage.getItem(key)).binding).toBe('binding-A')
    }
  )

  it('即使恢复了同 ID 的旧详情文件，另一账号也不能读取', async () => {
    const auth = useAuthStore()
    await login(auth)
    writePortalCache(notice, { title: 'A-only' })
    const entry = 'jiaowu.portal.v1.' + notice
    const old = localStorage.getItem(entry)
    expect(old).toBeTruthy()
    await login(auth, 'B')
    expect(localStorage.getItem(entry)).toBeNull()
    localStorage.setItem(entry, old)
    expect(readPortalCache(notice, 10000)).toBeNull()
  })

  it('A 的异步过期清理结束后不能再清 B 的附件或重置 B 的 API', async () => {
    const auth = useAuthStore()
    await login(auth)
    let release
    native.clearAuthCookies.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve
        })
    )
    const expiring = notifySessionExpired()
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    await login(auth, 'B')
    native.clearAuthDownloads.mockClear()
    release()
    await expiring
    expect(native.clearAuthDownloads).not.toHaveBeenCalled()
    expect(auth.user.id).toBe('B')
    expect(auth.sessionExpired).toBe(false)
    expect((await api.getSchedule()).term).toBeTruthy()
  })

  it('直接换号清理失败时拒绝提交，冷启动会重试清理而不是恢复旧身份', async () => {
    const auth = useAuthStore()
    await login(auth)
    clearScheduleChange.mockRejectedValueOnce(new Error('清理失败'))
    await expect(login(auth, 'B')).rejects.toThrow('未能完全清除')
    expect(native.setAuthCookies).toHaveBeenCalledTimes(1)
    expect(auth.user).toBeNull()
    expect(localStorage.getItem('jiaowu.session.cleanupPending')).toBe('1')
    setActivePinia(createPinia())
    const cold = useAuthStore()
    expect(await cold.bootstrap()).toBe(false)
    expect(native.loadAuthCookies).not.toHaveBeenCalled()
    expect(localStorage.getItem('jiaowu.session.cleanupPending')).toBeNull()
  })

  it('回前台到达七天界限清除所有个人缓存与内存，保留偏好', async () => {
    const auth = useAuthStore()
    await login(auth)
    const ac = useAcademicStore()
    ac.messages = { items: [{ title: 'private' }] }
    for (const name of ['grades', 'messages'])
      localStorage.setItem('jiaowu.data.v1.' + name, 'private')
    writePortalCache(notice, { title: 'private' })
    localStorage.setItem('jiaowu.theme', 'dark')
    await notifySessionExpired()
    expect(await auth.enforceReadOnlyExpiry()).toBe(false)
    localStorage.setItem('jiaowu.session.expiredAt', String(Date.now() - 7 * 86400000))
    expect(await auth.enforceReadOnlyExpiry()).toBe(true)
    expect(auth.user).toBeNull()
    expect(ac.messages).toBeNull()
    expect(localStorage.getItem(key)).toBeNull()
    expect(Object.keys(localStorage).filter((k) => /^jiaowu[.](portal|data)[.]/.test(k))).toEqual(
      []
    )
    expect(localStorage.getItem('jiaowu.theme')).toBe('dark')
  })
})
