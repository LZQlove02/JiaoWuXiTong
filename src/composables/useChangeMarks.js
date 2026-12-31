import { computed } from 'vue'
import { buildChangeMarks, markOf, slotKey } from '../utils/changeMarks'

/**
 * 课表变更角标与“停课残影”计算：从 Schedule.vue 抽出的纯展示逻辑。
 * 历史保留多周；没有生效学期或周次的旧记录只用于历史页。
 */
export function useChangeMarks({ entries, term, selectedWeek, currentWeek, visibleSessions }) {
  const result = computed(() => {
    const active = term.value
    return buildChangeMarks(
      entries.value.filter(
        (entry) =>
          active?.xnm &&
          active?.xqm &&
          entry?.week === currentWeek.value &&
          entry.term?.xnm === String(active.xnm) &&
          entry.term.xqm === String(active.xqm)
      )
    )
  })
  const marks = computed(() => result.value.marks)
  const show = computed(() => selectedWeek.value === currentWeek.value)
  const occupiedSlots = computed(() => new Set(visibleSessions.value.map(slotKey)))
  const ghosts = computed(() => {
    if (!show.value) return []
    return result.value.ghosts.filter(
      (entry) => entry.from && !occupiedSlots.value.has(slotKey(entry.from))
    )
  })
  const hasMarks = computed(
    () => show.value && (ghosts.value.length > 0 || visibleSessions.value.some(markOfItem))
  )

  function markOfItem(item) {
    if (!show.value) return ''
    return markOf(marks.value, item)
  }

  return { marks, show, ghosts, hasMarks, markOfItem }
}
