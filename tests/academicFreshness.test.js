import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const api = vi.hoisted(() => ({
  getTerms: vi.fn(),
  getSchedule: vi.fn(),
  getGrades: vi.fn(),
  getPortalNotices: vi.fn(),
  getMessages: vi.fn()
}))

vi.mock('../src/api', () => ({ api }))
vi.mock('../src/native/scheduleChangeBridge', () => ({
  addScheduleChangeListener: vi.fn(async () => {}),
  applyScheduleChange: vi.fn(async () => null),
  getScheduleChangeState: vi.fn(async () => null),
  markAllChangesRead: vi.fn(async () => null),
  maybeRequestChangeNotificationPermission: vi.fn(async () => ({ asked: false })),
  openScheduleChangeNotificationSettings: vi.fn(async () => {}),
  requestChangeNotificationPermission: vi.fn(async () => ({ granted: false })),
  resetCheckTimes: vi.fn(async () => null),
  saveCheckTimes: vi.fn(async () => null),
  scheduleChangeAvailable: vi.fn(() => false),
  setScheduleChangeEnabled: vi.fn(async () => null),
  getCheckTimes: vi.fn(async () => null)
}))

import { useAcademicStore } from '../src/stores/academic'

const term = {
  xnm: '2026',
  xqm: '3',
  label: '2026-2027 学年第一学期',
  startDate: '2026-08-31',
  isCurrent: true
}

const schedule = {
  term,
  courses: [],
  sessions: [],
  source: '教务系统（实时）',
  fetchedAt: new Date().toISOString()
}

const gradeData = {
  term,
  grades: [],
  summary: { gpa: 0, totalCredits: 0, count: 0 },
  fetchedAt: new Date().toISOString()
}

describe('页面挂载数据新鲜期', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    Object.values(api).forEach((fn) => fn.mockReset())
  })

  it('课表在新鲜期内复用数据，force 才重新请求', async () => {
    api.getSchedule.mockResolvedValue(schedule)
    const store = useAcademicStore()
    store.currentTerm = { ...term }

    await store.loadSchedule()
    await store.loadSchedule()
    expect(api.getSchedule).toHaveBeenCalledTimes(1)

    await store.loadSchedule(term, { force: true })
    expect(api.getSchedule).toHaveBeenCalledTimes(2)
  })

  it('新鲜期过期后再次挂载会重新请求', async () => {
    api.getSchedule.mockResolvedValue(schedule)
    const store = useAcademicStore()
    store.currentTerm = { ...term }
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)

    await store.loadSchedule()
    now.mockReturnValue(1_000_000 + 2 * 60 * 1000 + 1)
    await store.loadSchedule()
    expect(api.getSchedule).toHaveBeenCalledTimes(2)

    now.mockRestore()
  })

  it('成绩与消息在新鲜期内不重复请求', async () => {
    api.getGrades.mockResolvedValue(gradeData)
    api.getMessages.mockResolvedValue({ total: 0, items: [] })
    const store = useAcademicStore()
    store.currentTerm = { ...term }

    await store.loadGrades(term)
    await store.loadGrades(term)
    expect(api.getGrades).toHaveBeenCalledTimes(1)

    await store.loadMessages('unread')
    await store.loadMessages('unread')
    expect(api.getMessages).toHaveBeenCalledTimes(1)

    await store.loadMessages('unread', { force: true })
    expect(api.getMessages).toHaveBeenCalledTimes(2)
  })

  it('并发加载学期列表时只发一次请求', async () => {
    let release
    api.getTerms.mockReturnValue(
      new Promise((resolve) => {
        release = resolve
      })
    )
    const store = useAcademicStore()

    const first = store.loadTerms()
    const second = store.loadTerms()
    expect(api.getTerms).toHaveBeenCalledTimes(1)

    release([{ ...term }])
    await Promise.all([first, second])
    expect(store.terms).toHaveLength(1)
  })

  it('学期变化立即丢弃旧课表，即使新学期断网、旧课程请求随后成功', async () => {
    const store = useAcademicStore()
    store.applySnapshotSchedule(schedule)
    let release
    api.getSchedule.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve
      })
    )
    const pending = store.loadSchedule(term, { force: true })
    const second = { ...term, xqm: '12' }
    api.getTerms.mockResolvedValueOnce([second])
    await store.loadTerms({ force: true })
    expect(store.schedule).toBeNull()
    expect(store.scheduleLoading).toBe(false)
    api.getSchedule.mockRejectedValueOnce(Object.assign(new Error('离线'), { network: true }))
    await store.loadSchedule()
    release(schedule)
    await pending
    expect(store.currentTerm).toEqual(second)
    expect(store.schedule).toBeNull()
  })

  it('离线切换学期失败时，已有课表标记为离线缓存', async () => {
    api.getSchedule.mockResolvedValueOnce(schedule)
    const store = useAcademicStore()
    store.currentTerm = { ...term }
    await store.loadSchedule()

    const otherTerm = { ...term, xqm: '12', label: '2025-2026 学年第二学期', isCurrent: false }
    api.getSchedule.mockRejectedValueOnce(
      Object.assign(new Error('无法连接教务系统'), { network: true })
    )
    await store.loadSchedule(otherTerm, { force: true })

    expect(store.schedule.offline).toBe(true)
    expect(store.schedule.term.label).toBe(term.label)
    expect(store.errors.schedule).toBe('无法连接教务系统')
  })

  it('通知列表在新鲜期内不重复请求', async () => {
    api.getPortalNotices.mockResolvedValue({ items: [], fetchedAt: new Date().toISOString() })
    const store = useAcademicStore()

    await store.loadPortalNotices()
    await store.loadPortalNotices()
    expect(api.getPortalNotices).toHaveBeenCalledTimes(1)

    await store.loadPortalNotices({ force: true })
    expect(api.getPortalNotices).toHaveBeenCalledTimes(2)
  })
})
