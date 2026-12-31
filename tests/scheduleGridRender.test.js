import { expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { routeLocationKey, routerKey } from 'vue-router'
import { mapSchedule } from '../src/api/zf'
import { useAcademicStore } from '../src/stores/academic'
import { useChangesStore } from '../src/stores/changes'
import Schedule from '../src/views/Schedule.vue'

it('枚举周次的课与同一时间的课分别显示、可点击，后续日期仍对齐表头', async () => {
  const pinia = createPinia()
  const push = vi.fn()
  const app = createApp(Schedule).use(pinia)
  app.provide(routeLocationKey, { query: { week: '3' } })
  app.provide(routerKey, { push })
  const academic = useAcademicStore(pinia)
  vi.spyOn(academic, 'initTerms').mockResolvedValue(undefined)
  vi.spyOn(useChangesStore(pinia), 'init').mockResolvedValue(undefined)
  const term = { startDate: '2026-08-31' }
  academic.currentTerm = term
  academic.schedule = mapSchedule(
    {
      kbList: [
        { kch: 'A', kcmc: '数学', xqj: 1, jcs: '1-2', zcd: '1,3,5周' },
        { kch: 'B', kcmc: '英语', xqj: 1, jcs: '1-2', zcd: '1-5周(单),6-8周' },
        { kch: 'C', kcmc: '物理', xqj: 2, jcs: '1-2', zcd: '3周' }
      ]
    },
    term
  )
  const root = document.createElement('div')
  try {
    app.mount(root)
    await nextTick()
    const blocks = [...root.querySelectorAll('.course-block')]
    expect(blocks.map((block) => block.getAttribute('aria-label'))).toEqual([
      '数学',
      '英语',
      '物理'
    ])
    expect(blocks.map((block) => block.style.gridColumn)).toEqual(['2', '3', '4'])
    const headers = root.querySelectorAll('.day-head')
    expect(headers[0].style.gridColumn).toBe('2 / span 2')
    expect(headers[1].style.gridColumn).toBe('4 / span 1')
    blocks[0].click()
    blocks[1].click()
    expect(push.mock.calls).toEqual([['/course/A?week=3'], ['/course/B?week=3']])
  } finally {
    app.unmount()
  }
})

it('第 17 周显示快照时间；实时数据到达后显示周五晚课并去掉缓存提示', async () => {
  const pinia = createPinia()
  const app = createApp(Schedule).use(pinia)
  app.provide(routeLocationKey, { query: { week: '17' } })
  app.provide(routerKey, { push: vi.fn() })
  const academic = useAcademicStore(pinia)
  vi.spyOn(academic, 'initTerms').mockResolvedValue(undefined)
  vi.spyOn(useChangesStore(pinia), 'init').mockResolvedValue(undefined)
  const term = { startDate: '2026-08-31' }
  const morning = { kch: 'A', kcmc: '数学', xqj: 1, jcs: '1-4', zcd: '7-18周' }
  const evening = { kch: 'E', kcmc: '选修课', xqj: 5, jcs: '10-12', zcd: '14-17周' }
  academic.applySnapshotSchedule({
    ...mapSchedule({ kbList: [morning] }, term),
    isSnapshot: true,
    offline: false,
    fetchedAt: new Date(2026, 11, 21, 10, 5).toISOString()
  })
  const root = document.createElement('div')
  try {
    app.mount(root)
    await nextTick()
    expect(root.querySelector('header').textContent).toContain('本机缓存')
    expect(root.querySelector('header').textContent).toContain('10:05')
    expect(root.querySelectorAll('.course-block')).toHaveLength(1)
    academic.schedule = mapSchedule({ kbList: [morning, evening] }, term)
    await nextTick()
    expect(root.querySelector('header').textContent).not.toContain('缓存')
    const block = root.querySelector('[aria-label="选修课"]')
    expect(block?.style.gridColumn).toBe('6')
    expect(block?.style.gridRow).toBe('11 / span 3')
  } finally {
    app.unmount()
  }
})
