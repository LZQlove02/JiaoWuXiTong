import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import { routerKey } from 'vue-router'
import { useAcademicStore } from '../src/stores/academic'
import { useScheduleGrid } from '../src/composables/useScheduleGrid'
import { buildWidgetPayload } from '../src/widget/payload'
import Home from '../src/views/Home.vue'
import ScheduleSettings from '../src/views/ScheduleSettings.vue'

const term = { xnm: '2026', xqm: '3', startDate: '2026-08-31' }
const schedule = {
  term,
  courses: [20, 21, 22, 0].map((id) => ({ id: String(id), name: `课程${id}` })),
  sessions: [20, 21, 22, 0].map((id) => ({
    courseId: String(id),
    weekday: 1,
    startSection: 1,
    endSection: 2,
    weeks: id ? [id] : []
  }))
}

let app
afterEach(() => {
  app?.unmount()
  vi.useRealTimers()
})

function mount(component, data) {
  const pinia = createPinia()
  app = createApp(component).use(pinia)
  app.provide(routerKey, { push: vi.fn() })
  app.component('RouterLink', (_, { slots }) => h('a', slots.default?.()))
  const academic = useAcademicStore(pinia)
  if (data) academic.applySnapshotSchedule(data)
  for (const action of ['initTerms', 'loadSchedule', 'loadMessages', 'loadPortalNotices']) {
    vi.spyOn(academic, action).mockResolvedValue(undefined)
  }
  const root = document.createElement('div')
  app.mount(root)
  return { root, academic }
}

it.each([20, 21, 22])('第 %i 周首页、网格和组件的日期与课程一致，空周次不显示', async (week) => {
  const now = new Date(2027, 0, 11 + 7 * (week - 20), 7)
  vi.useFakeTimers().setSystemTime(now)
  const { root } = mount(Home, schedule)
  await nextTick()
  const grid = useScheduleGrid({ schedule: ref(schedule), currentTerm: ref(term), now: ref(now) })
  grid.applyInitialWeek(grid.currentWeek.value)
  const widget = buildWidgetPayload({ user: {}, schedule, currentTerm: term, now })
  expect(root.querySelector('header').textContent).toContain(`第 ${week} 周`)
  expect([...root.querySelectorAll('.course-name')].map((el) => el.textContent)).toEqual([
    `课程${week}`
  ])
  expect(grid.currentWeek.value).toBe(week)
  expect(grid.dayDates.value[0]).toBe(`1月${now.getDate()}日`)
  expect(grid.visibleSessions.value.map((s) => s.courseId)).toEqual([String(week)])
  expect(widget.term.week).toBe(week)
  expect(widget.today.map((s) => s.name)).toEqual([`课程${week}`])
  expect(widget.weekAnchor).toBe(`2027-01-${now.getDate()}`)
})

it('首页快照和离线回退显示来源与抓取时间，实时成功后再移除', async () => {
  const snap = {
    ...schedule,
    isSnapshot: true,
    offline: false,
    fetchedAt: new Date(2027, 0, 11, 10, 5).toISOString()
  }
  const { root, academic } = mount(Home, snap)
  const header = root.querySelector('header')
  expect(header.textContent).toContain('本机缓存')
  expect(header.textContent).toContain('10:05')
  expect(header.textContent).not.toContain('离线')
  academic.schedule = { ...snap, isSnapshot: false, offline: true }
  await nextTick()
  expect(header.textContent).toContain('离线缓存')
  expect(header.textContent).toContain('10:05')
  academic.schedule = schedule
  await nextTick()
  expect(header.textContent).not.toContain('缓存')
})

it('下拉刷新等待慢学期列表，再强制加载新学期课表', async () => {
  vi.useFakeTimers()
  const { root, academic } = mount(Home, schedule)
  await vi.advanceTimersByTimeAsync(0)
  academic.loadSchedule.mockClear()
  const next = { ...term, xqm: '12', startDate: '2027-03-01' }
  const loadTerms = vi.spyOn(academic, 'loadTerms').mockImplementation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    academic.currentTerm = next
  })
  const page = root.querySelector('.page')
  for (const [type, clientY] of [
    ['touchstart', 0],
    ['touchmove', 150],
    ['touchend', 150]
  ]) {
    page.dispatchEvent(Object.assign(new window.Event(type), { touches: [{ clientY }] }))
  }
  expect(loadTerms).toHaveBeenCalledWith({ force: true })
  await vi.advanceTimersByTimeAsync(1700)
  expect(academic.loadSchedule).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(300)
  expect(academic.loadSchedule).toHaveBeenCalledTimes(1)
  expect(academic.loadSchedule).toHaveBeenCalledWith(next, { force: true })
})

it('手输非法节数只提示并禁用保存，可以恢复到有效节数', async () => {
  const { root } = mount(ScheduleSettings)
  const input = root.querySelector('input[type=number]')
  const save = root.querySelector('button.primary')
  for (const value of ['16', '-2', '8.5', '', '12']) {
    input.value = value
    input.dispatchEvent(new window.Event('input'))
    await nextTick()
    const rows = root.querySelectorAll('.time-row').length
    expect(rows).toBeGreaterThanOrEqual(6)
    expect(rows).toBeLessThanOrEqual(15)
    expect(save.disabled).toBe(value !== '12')
    expect(Boolean(root.querySelector('.hint'))).toBe(value !== '12')
  }
  expect(root.querySelectorAll('.time-row')).toHaveLength(12)
})
