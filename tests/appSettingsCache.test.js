import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import AppSettings from '../src/views/AppSettings.vue'
import { useAcademicStore } from '../src/stores/academic'
import { sessionVersion } from '../src/utils/sessionState'
import { ensureSecureCache, readSecure, resetSecureMirror } from '../src/utils/secureCache'

const snapshot = 'jiaowu.zf.snapshot.v1'
const data = 'jiaowu.data.v1.grades'
const portal = 'jiaowu.portal.v1.notices.index'
const article = 'jiaowu.cache.public.v1.article'
const mocks = vi.hoisted(() => ({
  disk: new Map(),
  clear: vi.fn(),
  logout: vi.fn(),
  replace: vi.fn(),
  clearAuthDownloads: vi.fn(),
  clearPublicDownloads: vi.fn()
}))
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: (name) =>
    name === 'SecureCache'
      ? {
          loadAll: async () => ({ entries: Object.fromEntries(mocks.disk) }),
          clear: mocks.clear
        }
      : {}
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: mocks.replace }) }))
vi.mock('../src/stores/auth', () => ({ useAuthStore: () => ({ logout: mocks.logout }) }))
vi.mock('../src/stores/update', () => ({ useUpdateStore: () => ({ loadVersion: async () => {} }) }))
vi.mock('../src/native/supportBridge', () => ({ getStorageInfo: async () => ({ totalBytes: 0 }) }))
vi.mock('../src/api/nativeHttp', () => ({
  clearAuthDownloads: mocks.clearAuthDownloads,
  clearPublicDownloads: mocks.clearPublicDownloads
}))

let app, root, academic
const button = (label) =>
  [...root.querySelectorAll('button')].find((b) => b.textContent.includes(label))

describe('设置页清理回执', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    localStorage.clear()
    resetSecureMirror()
    mocks.disk.clear()
    for (const key of [data, portal, snapshot]) mocks.disk.set(key, 'cached')
    mocks.clear.mockImplementation(async ({ prefix }) => {
      for (const key of mocks.disk.keys()) if (key.startsWith(prefix)) mocks.disk.delete(key)
    })
    await ensureSecureCache()
    localStorage.setItem(article, 'public')
    localStorage.setItem('jiaowu.theme', 'dark')
    localStorage.setItem('jiaowu.reminder', '1')
    const pinia = createPinia()
    academic = useAcademicStore(pinia)
    academic.grades = { grades: [] }
    academic.messages = { items: [] }
    academic.portalNotices = { items: [] }
    academic.schedule = { courses: [] }
    root = document.createElement('div')
    app = createApp(AppSettings).use(pinia)
    app.component('RouterLink', { template: '<a><slot /></a>' })
    app.mount(root)
  })
  afterEach(() => {
    app.unmount()
    vi.restoreAllMocks()
  })

  it('清缓存使内存失效，保留课表与偏好，重启后无个人业务缓存', async () => {
    const before = sessionVersion()
    button('清除缓存').click()
    await vi.waitFor(() => expect(root.textContent).toContain('已清除本地缓存'))
    expect(sessionVersion()).toBeGreaterThan(before)
    expect(academic.grades).toBeNull()
    expect(academic.messages).toBeNull()
    expect(academic.portalNotices).toBeNull()
    expect(academic.schedule).toEqual({ courses: [] })
    expect(mocks.logout).not.toHaveBeenCalled()
    expect(localStorage.getItem(article)).toBeNull()
    expect(localStorage.getItem('jiaowu.theme')).toBe('dark')
    expect(localStorage.getItem('jiaowu.reminder')).toBe('1')
    resetSecureMirror()
    await ensureSecureCache()
    expect(readSecure(data)).toBeNull()
    expect(readSecure(portal)).toBeNull()
    expect(readSecure(snapshot)).toBe('cached')
  })

  it('任一项失败仍等待其他项结束，不提示全部成功', async () => {
    let finish
    mocks.clear.mockRejectedValueOnce(new Error('storage'))
    mocks.clearAuthDownloads.mockRejectedValueOnce(new Error('directory'))
    mocks.clearPublicDownloads.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    button('清除缓存').click()
    await nextTick()
    expect(button('清除缓存').disabled).toBe(true)
    expect(root.querySelector('.toast')).toBeNull()
    finish()
    await vi.waitFor(() => expect(root.textContent).toContain('部分缓存未清除：个人缓存、附件'))
    expect(root.textContent).not.toContain('已清除本地缓存')
    expect(mocks.clear).toHaveBeenCalledTimes(2)
    expect(mocks.disk.has(portal)).toBe(false)
  })

  it('清个人数据部分失败时跳转前明确提醒', async () => {
    mocks.logout.mockResolvedValueOnce(false)
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    button('清除本机个人数据').click()
    await nextTick()
    button('清除并退出').click()
    await vi.waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/login'))
    expect(alert).toHaveBeenCalledOnce()
    expect(alert.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.replace.mock.invocationCallOrder[0]
    )
    expect(root.textContent).not.toContain('已清除本机个人数据')
  })
})
