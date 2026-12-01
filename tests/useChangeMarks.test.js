import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useChangeMarks } from '../src/composables/useChangeMarks'

const entries = ref([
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
])

const visibleSessions = ref([{ weekday: 4, startSection: 5, endSection: 6 }])

describe('useChangeMarks', () => {
  it('当前周显示变更角标与未被占用的停课残影', () => {
    const selectedWeek = ref(3)
    const currentWeek = ref(3)
    const marks = useChangeMarks({
      entries,
      selectedWeek,
      currentWeek,
      visibleSessions
    })

    expect(marks.hasMarks.value).toBe(true)
    expect(marks.marks.value).toEqual({ '2-3': 'move', '3-1': 'add' })
    expect(marks.ghosts.value).toHaveLength(1)
    expect(marks.ghosts.value[0].from.weekday).toBe(5)
    expect(marks.markOfItem({ weekday: 2, startSection: 3 })).toBe('move')
  })

  it('非当前周不显示角标、残影与 mark', () => {
    const selectedWeek = ref(2)
    const currentWeek = ref(3)
    const marks = useChangeMarks({
      entries,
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
