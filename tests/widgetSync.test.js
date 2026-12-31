import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 组件写入依赖 Capacitor 原生桥，单测里整体打桩
vi.mock('../src/native/widgetBridge', () => ({
  widgetAvailable: vi.fn(() => true),
  updateWidget: vi.fn(() => Promise.resolve(true)),
  clearWidget: vi.fn(() => Promise.resolve(true)),
  setWidgetTheme: vi.fn(() => Promise.resolve(true))
}))

import {
  clearWidget,
  setWidgetTheme,
  updateWidget,
  widgetAvailable
} from '../src/native/widgetBridge'
import {
  clearWidgetNow,
  resetWidgetSync,
  resyncWidget,
  resyncWidgetTheme,
  syncWidget,
  syncWidgetTheme
} from '../src/widget/sync'

// 固定时间：payload 里带 updatedAt，时间一变 JSON 就不同，会绕过「同内容不重复写」的判断
const NOW = new Date('2026-10-29T10:00:00+08:00')

function context(overrides = {}) {
  return {
    user: { name: '测试' },
    currentTerm: {
      label: '2026-2027 学年第一学期',
      startDate: '2026-08-31',
      xnm: '2026',
      xqm: '3'
    },
    schedule: { sessions: [], courses: [] },
    grades: null,
    messages: null,
    portalNotices: null,
    now: NOW,
    ...overrides
  }
}

describe('组件同步', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetWidgetSync()
    vi.clearAllMocks()
    widgetAvailable.mockReturnValue(true)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('300ms 内多次触发只写一次', () => {
    syncWidget(context())
    vi.advanceTimersByTime(100)
    syncWidget(context())
    vi.advanceTimersByTime(299)
    expect(updateWidget).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(updateWidget).toHaveBeenCalledTimes(1)
  })

  it('切换学期还没有新课表时，下发空状态覆盖旧学期的课程', async () => {
    const now = new Date(2026, 9, 29, 7)
    const schedule = {
      courses: [{ id: 'a', name: '上学期课程' }],
      sessions: [{ courseId: 'a', weekday: 4, startSection: 1, endSection: 2, weeks: [9, 10] }]
    }
    syncWidget(context({ now, schedule }))
    await vi.advanceTimersByTimeAsync(300)
    expect(updateWidget.mock.calls[0][0].next.name).toBe('上学期课程')
    const currentTerm = { label: '新学期', xnm: '2026', xqm: '12', startDate: '2027-03-01' }
    syncWidget(context({ now, currentTerm, schedule: null }))
    await vi.advanceTimersByTimeAsync(300)
    expect(updateWidget.mock.calls[1][0]).toMatchObject({
      term: { label: '新学期' },
      scheduleLoaded: false,
      week: [],
      nextWeek: { items: [] },
      today: [],
      next: null,
      remainingToday: 0
    })
  })

  it('内容相同的连续刷新不重复写盘', () => {
    syncWidget(context())
    vi.advanceTimersByTime(300)
    syncWidget(context())
    vi.advanceTimersByTime(300)

    expect(updateWidget).toHaveBeenCalledTimes(1)
    expect(updateWidget.mock.calls[0][0].loggedIn).toBe(true)
  })

  it('内容变化时再写一次', async () => {
    syncWidget(context())
    await vi.advanceTimersByTimeAsync(300)
    syncWidget(context({ now: new Date('2026-10-29T10:05:00+08:00') }))
    vi.advanceTimersByTime(300)

    expect(updateWidget).toHaveBeenCalledTimes(2)
  })

  it('回到前台强制重写，内容没变也写（跨周 stale 靠这一步恢复）', async () => {
    syncWidget(context())
    await vi.advanceTimersByTimeAsync(300)
    expect(updateWidget).toHaveBeenCalledTimes(1)

    // 同样的数据，普通同步会跳过
    syncWidget(context())
    vi.advanceTimersByTime(300)
    expect(updateWidget).toHaveBeenCalledTimes(1)

    resyncWidget(context())
    vi.advanceTimersByTime(300)
    expect(updateWidget).toHaveBeenCalledTimes(2)
    expect(updateWidget.mock.calls[1][0]).not.toHaveProperty('stale')
  })

  it('退出登录立即清空，并取消排队中的写入', () => {
    syncWidget(context())
    vi.advanceTimersByTime(100)
    clearWidgetNow()
    vi.advanceTimersByTime(300)

    expect(clearWidget).toHaveBeenCalledTimes(1)
    expect(updateWidget).not.toHaveBeenCalled()
  })

  it('退出登录清空时把当前角色传给原生，避免徽章回退默认值', () => {
    clearWidgetNow('fangno')

    expect(clearWidget).toHaveBeenCalledWith('fangno')
  })

  it('清空之后同样的内容可以重新写入', async () => {
    syncWidget(context())
    vi.advanceTimersByTime(300)
    await clearWidgetNow()
    syncWidget(context())
    vi.advanceTimersByTime(300)

    expect(updateWidget).toHaveBeenCalledTimes(2)
  })

  it('旧写入、登出、新账号严格串行，清理失败可见但不会堵住后续写入', async () => {
    let finish
    updateWidget.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    clearWidget.mockResolvedValueOnce(false)
    syncWidget(context())
    await vi.advanceTimersByTimeAsync(300)
    const cleared = clearWidgetNow()
    syncWidget(context({ user: { name: '其他账号' } }))
    await vi.advanceTimersByTimeAsync(300)
    expect(clearWidget).not.toHaveBeenCalled()
    expect(updateWidget).toHaveBeenCalledTimes(1)
    finish(true)
    await expect(cleared).resolves.toBe(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(clearWidget.mock.invocationCallOrder[0]).toBeLessThan(
      updateWidget.mock.invocationCallOrder[1]
    )
    expect(updateWidget.mock.calls[1][0].account.name).toBe('其他账号')
  })

  it('桥异常按清理失败返回，非 Android 则无需清理', async () => {
    clearWidget.mockRejectedValueOnce(new Error('WIDGET_CLEAR_FAILED'))
    await expect(clearWidgetNow()).resolves.toBe(false)
    widgetAvailable.mockReturnValue(false)
    await expect(clearWidgetNow()).resolves.toBe(true)
  })

  it('主题相同不重复下发，变化才下发', () => {
    syncWidgetTheme('dark')
    syncWidgetTheme('dark')
    expect(setWidgetTheme).toHaveBeenCalledTimes(1)

    syncWidgetTheme('light')
    expect(setWidgetTheme).toHaveBeenCalledTimes(2)
  })

  it('payload 写入失败后同样的内容会重试', async () => {
    updateWidget.mockResolvedValueOnce(false).mockResolvedValue(true)

    syncWidget(context())
    await vi.advanceTimersByTimeAsync(300)
    syncWidget(context())
    await vi.advanceTimersByTimeAsync(300)

    expect(updateWidget).toHaveBeenCalledTimes(2)
  })

  it('主题写入失败后同样的主题会重试', async () => {
    setWidgetTheme.mockResolvedValueOnce(false).mockResolvedValue(true)

    await syncWidgetTheme('senren')
    await syncWidgetTheme('senren')

    expect(setWidgetTheme).toHaveBeenCalledTimes(2)
  })

  it('回前台强制重发主题，即使与上次相同', async () => {
    await syncWidgetTheme('senren')
    expect(setWidgetTheme).toHaveBeenCalledTimes(1)

    await resyncWidgetTheme('senren')

    expect(setWidgetTheme).toHaveBeenCalledTimes(2)
  })

  it('非 Android 原生环境不调用任何原生方法', () => {
    widgetAvailable.mockReturnValue(false)

    syncWidget(context())
    vi.advanceTimersByTime(300)
    syncWidgetTheme('dark')
    clearWidgetNow()

    expect(updateWidget).not.toHaveBeenCalled()
    expect(setWidgetTheme).not.toHaveBeenCalled()
    expect(clearWidget).not.toHaveBeenCalled()
  })
})
