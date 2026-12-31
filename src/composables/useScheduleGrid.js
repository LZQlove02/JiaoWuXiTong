import { computed, ref } from 'vue'
import { WEEKDAY_LABELS, formatDate, getWeekNumber, termWeekStart } from '../utils/date'

// 课表至少保留 20 周，避免学期末最后几周无法选择
const DEFAULT_WEEKS = 20

/** 按当天实际重叠数分栏；时段相邻可复用同一栏，正常的一天仍只占一列。 */
export function layoutScheduleColumns(sessions) {
  const blocks = new Map()
  let column = 2 // 第一列是节次
  const days = WEEKDAY_LABELS.map((_, index) => {
    const items = sessions
      .filter((item) => Number(item.weekday) === index + 1)
      .sort((a, b) => a.startSection - b.startSection)
    const ends = []
    for (const item of items) {
      const free = ends.findIndex((end) => end < item.startSection)
      const lane = free < 0 ? ends.length : free
      ends[lane] = Number(item.endSection)
      blocks.set(item, column + lane)
    }
    const span = Math.max(1, ends.length)
    const header = `${column} / span ${span}`
    column += span
    return header
  })
  return { blocks, days, count: column - 2 }
}

/**
 * 课表周次与网格数据：当前周、可选周上限、周日期标签与当周课程过滤。
 * 页面只保留路由、设置持久化与周次选择器的显隐。
 */
export function useScheduleGrid({ schedule, currentTerm, now, initialWeek = 1 }) {
  const weekdayLabels = WEEKDAY_LABELS.map((item) => `周${item}`)
  const selectedWeek = ref(1)

  const currentWeek = computed(() => {
    if (!currentTerm.value) return 1
    return Math.min(
      Math.max(getWeekNumber(currentTerm.value.startDate, now.value), 1),
      DEFAULT_WEEKS
    )
  })

  const maxWeek = computed(() => {
    const weeks = (schedule.value?.sessions || []).flatMap((item) => item.weeks || [])
    return Math.max(DEFAULT_WEEKS, currentWeek.value, ...weeks)
  })

  const weekOptions = computed(() => Array.from({ length: maxWeek.value }, (_, index) => index + 1))

  const weekRange = computed(() => {
    if (!currentTerm.value) return ''
    // 与 getWeekNumber 共用同一套「锚点归一到周一」规则，避免网格首列与周次错位
    const start = termWeekStart(currentTerm.value.startDate, selectedWeek.value)
    const end = new Date(start)
    end.setDate(end.getDate() + 6)
    return `${start.getMonth() + 1}/${start.getDate()} - ${end.getMonth() + 1}/${end.getDate()}`
  })

  const dayDates = computed(() => {
    if (!currentTerm.value) return weekdayLabels.map(() => '')
    const base = termWeekStart(currentTerm.value.startDate, selectedWeek.value)
    return weekdayLabels.map((_, index) => {
      const d = new Date(base)
      d.setDate(d.getDate() + index)
      return formatDate(d).replace(/\s/g, '')
    })
  })

  const visibleSessions = computed(() =>
    (schedule.value?.sessions || []).filter((item) =>
      (item.weeks || []).includes(selectedWeek.value)
    )
  )

  function clampWeek(value) {
    const week = Number(value)
    if (!Number.isFinite(week)) return 1
    return Math.min(Math.max(Math.trunc(week), 1), maxWeek.value)
  }

  function applyInitialWeek(value) {
    selectedWeek.value = clampWeek(value)
  }

  function changeWeek(step) {
    const next = selectedWeek.value + step
    if (next < 1 || next > maxWeek.value) return
    selectedWeek.value = next
  }

  function selectWeek(week) {
    selectedWeek.value = clampWeek(week)
  }

  selectedWeek.value = clampWeek(initialWeek)

  return {
    weekdayLabels,
    selectedWeek,
    currentWeek,
    maxWeek,
    weekOptions,
    weekRange,
    dayDates,
    visibleSessions,
    applyInitialWeek,
    changeWeek,
    selectWeek
  }
}
