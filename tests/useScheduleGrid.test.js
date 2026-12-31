import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { layoutScheduleColumns, useScheduleGrid } from '../src/composables/useScheduleGrid'

function setup({
  term = new Date(2026, 8, 1),
  today = new Date(2026, 8, 16),
  sessions = null,
  initialWeek
} = {}) {
  const schedule = ref(sessions ? { sessions } : null)
  const currentTerm = ref(term ? { startDate: term } : null)
  const now = ref(today)
  return useScheduleGrid({ schedule, currentTerm, now, initialWeek })
}

describe('useScheduleGrid', () => {
  it('按学期锚点计算当前周并过滤当周课程', () => {
    const grid = setup({
      sessions: [
        { id: 'a', weeks: [3] },
        { id: 'b', weeks: [2, 4] }
      ]
    })

    expect(grid.currentWeek.value).toBe(3)
    grid.applyInitialWeek(3)
    expect(grid.visibleSessions.value.map((item) => item.id)).toEqual(['a'])
    expect(grid.maxWeek.value).toBe(20)
    expect(grid.weekRange.value).toBe('9/14 - 9/20')
    expect(grid.dayDates.value).toHaveLength(7)
    expect(grid.dayDates.value[0]).toBe('9月14日')
    expect(grid.dayDates.value[6]).toBe('9月20日')
  })

  it('周次上限覆盖超长学期并限制切换范围', () => {
    const grid = setup({ sessions: [{ id: 'long', weeks: [22] }] })

    expect(grid.maxWeek.value).toBe(22)
    expect(grid.weekOptions.value).toHaveLength(22)
    grid.applyInitialWeek(0)
    expect(grid.selectedWeek.value).toBe(1)
    grid.changeWeek(1)
    expect(grid.selectedWeek.value).toBe(2)
    grid.changeWeek(-5)
    expect(grid.selectedWeek.value).toBe(2)
    grid.selectWeek(99)
    expect(grid.selectedWeek.value).toBe(22)
    grid.selectWeek(0)
    expect(grid.selectedWeek.value).toBe(1)
  })

  it('挂载时直接使用传入的周次，避免先闪回第 1 周', () => {
    const grid = setup({ initialWeek: 15 })
    expect(grid.selectedWeek.value).toBe(15)

    // 课表尚未加载时仍按默认 20 周上限收敛
    const pending = setup({ initialWeek: 22 })
    expect(pending.selectedWeek.value).toBe(20)
  })

  it('无学期信息时退化为第 1 周空网格', () => {
    const grid = setup({ term: null })

    expect(grid.currentWeek.value).toBe(1)
    expect(grid.weekRange.value).toBe('')
    expect(grid.dayDates.value).toEqual(['', '', '', '', '', '', ''])
    expect(grid.visibleSessions.value).toEqual([])
  })

  it('同日相同或部分重叠的课程独占分栏，相邻课程复用空闲栏', () => {
    const a = { weekday: 1, startSection: 1, endSection: 2 }
    const b = { ...a }
    const c = { weekday: 1, startSection: 2, endSection: 3 }
    const d = { weekday: 1, startSection: 3, endSection: 4 }
    const tuesday = { ...a, weekday: 2 }
    const { blocks, days, count } = layoutScheduleColumns([c, a, b, d, tuesday])
    expect([a, b, c, d, tuesday].map((item) => blocks.get(item))).toEqual([2, 3, 4, 2, 5])
    expect(days.slice(0, 2)).toEqual(['2 / span 3', '5 / span 1'])
    expect(count).toBe(9)
  })

  it('同一时段不同周的课程不挤占列，翻周后按当周数据重新排列', () => {
    const slot = { weekday: 7, startSection: 1, endSection: 2 }
    const grid = setup({
      sessions: [
        { ...slot, weeks: [1, 2] },
        { ...slot, weeks: [2] }
      ]
    })
    const layout = () => layoutScheduleColumns(grid.visibleSessions.value)
    expect(layout().count).toBe(7)
    expect(layout().days[6]).toBe('8 / span 1')
    grid.selectWeek(2)
    expect(layout().count).toBe(8)
    expect(layout().days[6]).toBe('8 / span 2')
  })
})
