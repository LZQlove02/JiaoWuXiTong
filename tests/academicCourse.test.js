import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const api = vi.hoisted(() => ({
  getCourse: vi.fn()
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
import { setSessionBlockCheck } from '../src/utils/sessionState'

const term = {
  xnm: '2026',
  xqm: '3',
  label: '2026-2027 学年第一学期',
  startDate: '2026-08-31',
  isCurrent: true
}

describe('课程详情加载', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    api.getCourse.mockReset()
    setSessionBlockCheck(null)
  })

  afterEach(() => {
    setSessionBlockCheck(null)
  })

  it('优先从已加载课表组装，不再请求接口', async () => {
    const store = useAcademicStore()
    store.applySnapshotSchedule({
      term,
      courses: [
        {
          id: 'c1',
          name: '缓存课程',
          code: 'C001',
          teacher: '张老师',
          credits: 2,
          type: '专业课',
          color: '#1B5FAA'
        }
      ],
      sessions: [
        { courseId: 'c1', weekday: 1, startSection: 1, endSection: 2, weeks: [1, 2], room: 'A101' }
      ]
    })

    await store.loadCourse('c1')

    expect(store.course.name).toBe('缓存课程')
    expect(store.course.sessions).toHaveLength(1)
    expect(api.getCourse).not.toHaveBeenCalled()
  })

  it('只读态下课程不在缓存中时给出重新登录提示，而不是课程不存在', async () => {
    setSessionBlockCheck(() => true)
    api.getCourse.mockRejectedValue(new Error('登录已过期，请重新登录'))
    const store = useAcademicStore()

    await store.loadCourse('missing')

    expect(store.course).toBeNull()
    expect(store.courseError).toContain('登录已过期')
  })

  it('网络失败时保留接口错误信息供重试', async () => {
    setSessionBlockCheck(() => false)
    api.getCourse.mockRejectedValue(new Error('无法连接教务系统'))
    const store = useAcademicStore()

    await store.loadCourse('missing')

    expect(store.course).toBeNull()
    expect(store.courseError).toBe('无法连接教务系统')
  })

  it('接口明确返回空时保持无错误，由页面显示课程不存在', async () => {
    setSessionBlockCheck(() => false)
    api.getCourse.mockResolvedValue(null)
    const store = useAcademicStore()

    await store.loadCourse('missing')

    expect(store.course).toBeNull()
    expect(store.courseError).toBe('')
  })
})
