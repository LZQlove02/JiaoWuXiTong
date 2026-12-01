import { computed } from 'vue'
import { buildChangeMarks, markOf } from '../utils/changeMarks'

/**
 * 课表变更角标与“停课残影”计算：从 Schedule.vue 抽出的纯展示逻辑。
 * entries / selectedWeek / currentWeek / visibleSessions 均以 ref 或 computed 传入。
 */
export function useChangeMarks({ entries, selectedWeek, currentWeek, visibleSessions }) {
  const result = computed(() => buildChangeMarks(entries.value))
  const marks = computed(() => result.value.marks)
  const show = computed(() => selectedWeek.value === currentWeek.value)
  const occupiedSlots = computed(
    () => new Set(visibleSessions.value.map((item) => `${item.weekday}-${item.startSection}`))
  )
  const ghosts = computed(() => {
    if (!show.value) return []
    return result.value.ghosts.filter(
      (entry) =>
        entry.from && !occupiedSlots.value.has(`${entry.from.weekday}-${entry.from.startSection}`)
    )
  })
  const hasMarks = computed(
    () => show.value && (Object.keys(marks.value).length > 0 || ghosts.value.length > 0)
  )

  function markOfItem(item) {
    if (!show.value) return ''
    return markOf(marks.value, item)
  }

  return { marks, show, ghosts, hasMarks, markOfItem }
}
