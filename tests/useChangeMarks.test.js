import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useChangeMarks } from '../src/composables/useChangeMarks'

const term = ref({ xnm: '2026', xqm: '3' })
const entries = ref(
  [
    {
      type: 'move',
      quiet: false,
      from: { weekday: 1, startSection: 1, endSection: 2 },
      to: { weekday: 2, startSection: 3, endSection: 4 }
    },
    {
      type: 'add',
      quiet: false,
      from: null,
      to: { weekday: 3, startSection: 1, endSection: 2 }
    },
    {
      type: 'cancel',
      quiet: false,
      from: { weekday: 4, startSection: 5, endSection: 6 }
    },
    {
      type: 'cancel',
      quiet: false,
      from: { weekday: 5, startSection: 1, endSection: 2 }
    }
  ].map((entry) => ({ ...entry, term: term.value, week: 3, courseId: 'C1' }))
)

const moved = { courseId: 'C1', weekday: 2, startSection: 3, endSection: 4 }
const visibleSessions = ref([moved, { courseId: 'C2', weekday: 4, startSection: 5, endSection: 6 }])

describe('useChangeMarks', () => {
  it('当前周显示变更角标与未被占用的停课残影', () => {
    const selectedWeek = ref(3)
    const currentWeek = ref(3)
    const marks = useChangeMarks({
      entries,
      term,
      selectedWeek,
      currentWeek,
      visibleSessions
    })

    expect(marks.hasMarks.value).toBe(true)
    expect(marks.ghosts.value).toHaveLength(1)
    expect(marks.ghosts.value[0].from.weekday).toBe(5)
    expect(marks.markOfItem(moved)).toBe('move')
    expect(marks.markOfItem({ ...moved, courseId: 'C2' })).toBe('')
    expect(marks.markOfItem({ ...moved, endSection: 5 })).toBe('')
  })

  it('历史和缺少生效时间的旧记录不作为本周角标或停课占位', () => {
    const week = ref(3)
    const shownTerm = ref(term.value)
    const history = ref([
      ...entries.value,
      { type: 'cancel', from: { weekday: 7, startSection: 1, endSection: 2 } }
    ])
    const marks = useChangeMarks({
      entries: history,
      term: shownTerm,
      selectedWeek: week,
      currentWeek: week,
      visibleSessions
    })
    expect(marks.ghosts.value).toHaveLength(1)
    week.value++
    expect(marks.hasMarks.value).toBe(false)
    expect(marks.ghosts.value).toEqual([])
    expect(marks.markOfItem(moved)).toBe('')
    week.value = 3
    shownTerm.value = { ...term.value, xqm: '12' }
    expect(marks.hasMarks.value).toBe(false)
    expect(history.value).toHaveLength(5)
  })

  it('非当前周不显示角标、残影与 mark', () => {
    const selectedWeek = ref(2)
    const currentWeek = ref(3)
    const marks = useChangeMarks({
      entries,
      term,
      selectedWeek,
      currentWeek,
      visibleSessions
    })

    expect(marks.show.value).toBe(false)
    expect(marks.hasMarks.value).toBe(false)
    expect(marks.ghosts.value).toEqual([])
    expect(marks.markOfItem({ weekday: 2, startSection: 3 })).toBe('')
  })
})
