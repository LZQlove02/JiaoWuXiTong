import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { routerKey } from 'vue-router'
import { clearScheduleChange } from '../src/native/scheduleChangeBridge'
import { useGradeAlertStore } from '../src/stores/gradeAlert'
import { usePortalAlertStore } from '../src/stores/portalAlert'
import ReminderSettings from '../src/views/ReminderSettings.vue'

const plugin = vi.hoisted(() => ({
  getState: vi.fn(async () => ({ enabled: true })),
  getGradeAlertState: vi.fn(async () => ({ enabled: true })),
  getPortalAlertState: vi.fn(async () => ({ messagesEnabled: true })),
  getCheckTimes: vi.fn(async () => null),
  setEnabled: vi.fn(),
  setGradeAlertEnabled: vi.fn(),
  setPortalAlertEnabled: vi.fn(),
  clear: vi.fn()
}))
vi.mock('@capacitor/core', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    Capacitor: {
      ...original.Capacitor,
      isNativePlatform: () => true,
      getPlatform: () => 'android'
    },
    registerPlugin: (name) => (name === 'ScheduleChange' ? plugin : original.registerPlugin(name))
  }
})

describe('原生提醒设置必须回传新值', () => {
  let pinia
  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    vi.clearAllMocks()
  })
  it.each(['拒绝', '空值', '旧值'])('关闭失败（%s）保留开关并提示，可重试', async (reason) => {
    const app = createApp(ReminderSettings).use(pinia)
    app.component('RouterLink', { template: '<a><slot /></a>' })
    app.provide(routerKey, {})
    const root = document.createElement('div')
    try {
      app.mount(root)
      const toggle = root.querySelector('[aria-label=课表变更提醒]')
      await vi.waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'))
      if (reason === '拒绝') plugin.setEnabled.mockRejectedValueOnce(new Error('设置失败'))
      else plugin.setEnabled.mockResolvedValueOnce(reason === '空值' ? null : { enabled: true })
      toggle.click()
      await vi.waitFor(() => expect(root.querySelector('.toast')?.textContent).toContain('失败'))
      expect(toggle.getAttribute('aria-checked')).toBe('true')
      plugin.setEnabled.mockResolvedValueOnce({ enabled: false })
      toggle.click()
      await vi.waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'))
      expect(root.querySelector('.toast').textContent).toContain('已关闭')
    } finally {
      app.unmount()
    }
  })
  it('成绩及门户提醒拒绝无效确认', async () => {
    const grade = useGradeAlertStore()
    const portal = usePortalAlertStore()
    await grade.init()
    await portal.init()
    plugin.setGradeAlertEnabled.mockResolvedValueOnce(null)
    plugin.setPortalAlertEnabled.mockResolvedValueOnce({ messagesEnabled: true })
    await expect(grade.setEnabled(false)).rejects.toThrow()
    await expect(portal.setEnabled('messages', false)).rejects.toThrow()
    expect(grade.enabled).toBe(true)
    expect(portal.messagesEnabled).toBe(true)
  })
  it('重置时忽略仍在读取的成绩与门户提醒', async () => {
    const grade = useGradeAlertStore()
    const portal = usePortalAlertStore()
    const stale = Promise.all([grade.init(), portal.init()])
    grade.resetForAccount()
    portal.resetForAccount()
    await stale
    expect(grade.enabled).toBe(false)
    expect(portal.messagesEnabled).toBe(false)
  })

  it('换号前必须确认原生已完成清理', async () => {
    plugin.clear.mockResolvedValueOnce(null).mockResolvedValueOnce({ cleared: true })
    await expect(clearScheduleChange()).rejects.toThrow()
    await expect(clearScheduleChange()).resolves.toBe(true)
  })
})
