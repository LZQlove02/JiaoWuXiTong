<template>
  <div class="page page--tab schedule-page">
    <header class="row">
      <div>
        <h1 class="page-title">课表</h1>
        <p class="tiny">
          {{ currentTerm?.label }}
          <span v-if="schedule?.offline" class="pill pill--warning"
            >课表离线缓存{{ scheduleCachedLabel }}</span
          >
        </p>
      </div>
      <button v-if="selectedWeek !== currentWeek" class="back-week" @click="backToCurrentWeek">
        回到本周
      </button>
    </header>

    <div v-if="hasSchedule" class="week-bar card">
      <button class="week-btn" aria-label="上一周" @click="changeWeekBy(-1)">
        <AppIcon name="chevron-left" />
      </button>
      <button
        class="week-center"
        type="button"
        aria-label="选择周次"
        aria-haspopup="dialog"
        :aria-expanded="weekPickerOpen"
        @click="openWeekPicker"
      >
        <span class="week-num">
          第 {{ selectedWeek }} 周
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
        <span class="tiny">{{ weekRange }}</span>
      </button>
      <button class="week-btn" aria-label="下一周" @click="changeWeekBy(1)">
        <AppIcon name="chevron-right" />
      </button>
    </div>

    <transition name="week" mode="out-in">
      <div v-if="scheduleLoading && !schedule" class="card loading">
        <SkeletonList :rows="5" label="正在加载课表…" />
      </div>

      <div v-else-if="!hasSchedule" class="card empty-card">
        <EmptyState
          icon="calendar"
          :title="emptyTitle"
          :description="emptyDescription"
          :action-label="emptyActionLabel"
          @action="emptyAction"
        />
      </div>

      <div v-else :key="selectedWeek" class="timetable-wrap card">
        <div class="timetable" :style="{ gridTemplateRows: `44px repeat(${totalSections}, 56px)` }">
          <div class="corner"></div>
          <div
            v-for="(label, index) in weekdayLabels"
            :key="label"
            class="day-head"
            :class="{ 'is-today': index + 1 === todayWeekday && selectedWeek === currentWeek }"
          >
            <span class="day-name">{{ label }}</span>
            <span class="day-date">{{ dayDates[index] }}</span>
          </div>

          <template v-for="section in totalSections" :key="`t${section}`">
            <div class="time-cell" :style="{ gridRow: section + 1 }">
              <span class="section-num">{{ section }}</span>
              <span class="section-time">{{ sectionStart(section) }}</span>
            </div>
          </template>

          <button
            v-for="item in visibleSessions"
            :key="
              [
                item.courseId,
                item.weekday,
                item.startSection,
                item.endSection,
                (item.weeks || []).join('-'),
                item.room || ''
              ].join('|')
            "
            class="course-block"
            :style="{
              gridColumn: item.weekday + 1,
              gridRow: `${item.startSection + 1} / span ${item.endSection - item.startSection + 1}`,
              backgroundColor: courseColor(item.courseId),
              color: courseTextColor(item.courseId)
            }"
            @click="openCourse(item.courseId)"
          >
            <span
              v-if="changeMarkOf(item)"
              class="change-badge"
              :class="`change-badge--${changeMarkOf(item)}`"
              >{{ changeMarkLabel(changeMarkOf(item)) }}</span
            >
            <span class="block-name">{{ courseName(item.courseId) }}</span>
            <span class="block-room">{{ item.room }}</span>
          </button>

          <button
            v-for="entry in changeGhosts"
            :key="'ghost-' + entry.id"
            class="course-block ghost"
            :style="{
              gridColumn: entry.from.weekday + 1,
              gridRow: `${entry.from.startSection + 1} / span ${entry.from.endSection - entry.from.startSection + 1}`
            }"
            @click="openCourse(entry.courseId)"
          >
            <span class="change-badge change-badge--cancel">停</span>
            <span class="block-name">{{ entry.courseName }}</span>
            <span class="block-room">{{ entry.from.room }}</span>
          </button>
        </div>
      </div>
    </transition>

    <p v-if="errors.schedule && hasSchedule" class="load-error">
      {{ errors.schedule }}
      <button class="retry" @click="reloadSchedule">重试</button>
    </p>

    <p v-if="hasSchedule" class="tiny legend">左右滑动查看周末 · 点击课程查看详情</p>
    <p v-if="hasChangeMarks" class="tiny legend change-legend">
      本周变化已标出：停课 · 调课 · 新增
    </p>

    <transition name="sheet" @after-leave="onSheetAfterLeave">
      <div v-if="weekPickerOpen" class="sheet-mask" @click.self="closeWeekPicker">
        <div class="sheet" role="dialog" aria-modal="true" aria-label="选择周次">
          <span class="sheet-grabber" aria-hidden="true"></span>
          <p class="sheet-title">选择周次</p>
          <div class="week-grid">
            <button
              v-for="week in weekOptions"
              :key="week"
              type="button"
              class="week-cell"
              :class="{ 'is-current': week === currentWeek, 'is-selected': week === selectedWeek }"
              @click="selectWeek(week)"
            >
              <span class="week-cell-num">{{ week }}</span>
              <span class="week-cell-label">{{ week === currentWeek ? '本周' : '周' }}</span>
            </button>
          </div>
          <button type="button" class="sheet-action" @click="selectWeek(currentWeek)">
            回到本周
          </button>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, toRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useRoute, useRouter } from 'vue-router'
import { useAcademicStore } from '../stores/academic'
import { useChangesStore } from '../stores/changes'
import { useScheduleSettingsStore } from '../stores/scheduleSettings'
import { lastNavigation } from '../utils/navDirection'
import { useUiStore } from '../stores/ui'
import { buildCourseTints, senrenCourseColorByTint } from '../senren/courseColor'
import { formatDateTime, getWeekday } from '../utils/date'
import { readableTextColor } from '../utils/color'
import { changeMeta } from '../utils/changeLabels'
import { useChangeMarks } from '../composables/useChangeMarks'
import { useScheduleGrid } from '../composables/useScheduleGrid'
import AppIcon from '../components/AppIcon.vue'
import EmptyState from '../components/EmptyState.vue'
import SkeletonList from '../components/SkeletonList.vue'

const academic = useAcademicStore()
const changes = useChangesStore()
const scheduleSettings = useScheduleSettingsStore()
const ui = useUiStore()
const isSenren = computed(() => ui.effectiveSkin === 'senren')
const router = useRouter()
const route = useRoute()
const { schedule, currentTerm, scheduleLoading, errors } = storeToRefs(academic)

// 与首页同一口径：接口失败后回退旧课表时标注离线，并带上这份缓存的时间
const scheduleCachedLabel = computed(() => {
  const at = schedule.value?.fetchedAt
  return at ? ` · ${formatDateTime(at)}` : ''
})

const now = ref(new Date())
let clockTimer = null
const todayWeekday = computed(() => getWeekday(now.value))
const weekPickerOpen = ref(false)

// 只有从课程详情返回（popstate）时才恢复上次查看的周次；从底部 Tab 打开课表落回本周。
function cameFromCourseDetail() {
  const nav = lastNavigation()
  return nav.viaPop && nav.fromName === 'course-detail' && nav.toName === 'schedule'
}

// 本次进入课表的显式周次偏好（深链 ?week= 或从课程详情返回）；0 表示没有。
function weekPreference() {
  const queryWeek = Number(route.query.week)
  if (Number.isInteger(queryWeek) && queryWeek > 0) return queryWeek
  if (cameFromCourseDetail() && scheduleSettings.viewWeek > 0) {
    return scheduleSettings.viewWeek
  }
  return 0
}

const pinnedWeek = weekPreference()
let weekTouched = pinnedWeek > 0

const {
  weekdayLabels,
  selectedWeek,
  currentWeek,
  weekOptions,
  weekRange,
  dayDates,
  visibleSessions,
  changeWeek,
  selectWeek: applyWeek
} = useScheduleGrid({ schedule, currentTerm, now, initialWeek: pinnedWeek || 1 })

// 学期/课表就绪后自动落到本周；用户手动翻过周次后不再自动跟随
watch(
  currentWeek,
  (week) => {
    if (!weekTouched) selectedWeek.value = week
  },
  { immediate: true }
)

function changeWeekBy(step) {
  weekTouched = true
  changeWeek(step)
}

function backToCurrentWeek() {
  weekTouched = false
  selectedWeek.value = currentWeek.value
}

watch(selectedWeek, (week) => scheduleSettings.setViewWeek(week))

const hasSchedule = computed(() => Boolean(schedule.value?.sessions?.length))

const {
  ghosts: changeGhosts,
  hasMarks: hasChangeMarks,
  markOfItem: changeMarkOf
} = useChangeMarks({
  entries: toRef(changes, 'entries'),
  selectedWeek,
  currentWeek,
  visibleSessions
})
const maxUsedSection = computed(() => {
  const sessionEnds = visibleSessions.value.map((item) => Number(item.endSection) || 0)
  const ghostEnds = changeGhosts.value.map((entry) => Number(entry.from?.endSection) || 0)
  return Math.max(0, ...sessionEnds, ...ghostEnds)
})
const totalSections = computed(() => scheduleSettings.visibleRows(maxUsedSection.value))

function sectionStart(section) {
  return scheduleSettings.timeFor(section).start || '--:--'
}
function changeMarkLabel(type) {
  return changeMeta(type).mark
}

const emptyTitle = computed(() => (errors.value.schedule ? '课表加载失败' : '课表暂无课程'))

const emptyDescription = computed(() => errors.value.schedule || '课表同步后会显示在这里。')

const emptyActionLabel = computed(() => (errors.value.schedule ? '重试' : ''))

function emptyAction() {
  reloadSchedule()
}

const courseMap = computed(() => {
  const map = new Map()
  for (const item of schedule.value?.courses || []) map.set(item.id, item)
  return map
})

const courseTints = computed(() => buildCourseTints(schedule.value?.courses))

function courseName(courseId) {
  return courseMap.value.get(courseId)?.name || '课程'
}

function courseColor(courseId) {
  const course = courseMap.value.get(courseId)
  if (isSenren.value) return senrenCourseColorByTint(courseTints.value.get(courseId) ?? 0)
  return course?.color || '#1B5FAA'
}

function courseTextColor(courseId) {
  return readableTextColor(courseColor(courseId))
}

function openWeekPicker() {
  weekPickerOpen.value = true
}

function closeWeekPicker() {
  weekPickerOpen.value = false
}

function selectWeek(week) {
  weekTouched = true
  applyWeek(week)
  closeWeekPicker()
}

let overlayRegistered = false

watch(weekPickerOpen, (open) => {
  if (open) {
    overlayRegistered = true
    ui.setOverlayCloser(closeWeekPicker)
  }
})

// 关闭动画结束后才释放返回键拦截，避免面板仍可见时返回键直接离开页面
function onSheetAfterLeave() {
  if (weekPickerOpen.value || !overlayRegistered) return
  overlayRegistered = false
  ui.clearOverlayCloser(closeWeekPicker)
}

function openCourse(id) {
  router.push(`/course/${id}?week=${selectedWeek.value}`)
}

function reloadSchedule() {
  academic.loadSchedule(currentTerm.value, { force: true })
}

onMounted(async () => {
  clockTimer = setInterval(() => {
    now.value = new Date()
  }, 60 * 1000)
  await Promise.all([academic.initTerms(), changes.init()])
  if (!schedule.value) await academic.loadSchedule(currentTerm.value)
})

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer)
  if (overlayRegistered) {
    overlayRegistered = false
    ui.clearOverlayCloser(closeWeekPicker)
  }
})
</script>

<style scoped>
.schedule-page {
  padding-left: 12px;
  padding-right: 12px;
}

.back-week {
  min-height: 36px;
  padding: 6px 12px;
  border-radius: var(--radius-sm);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: var(--font-footnote-size);
}

.week-bar {
  margin-top: 14px;
  padding: 8px 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.week-btn {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
}

.week-btn:active {
  background: var(--card-muted);
}

.week-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 4px 12px;
  border-radius: 10px;
}

.week-center:active {
  background: var(--card-muted);
}

.week-num {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 15px;
  font-weight: 600;
}

.week-num svg {
  color: var(--text-tertiary);
}

.loading {
  margin-top: 12px;
  padding: 16px;
  color: var(--text-secondary);
  text-align: left;
}

.timetable-wrap {
  margin-top: 12px;
  padding: 8px;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}

.timetable {
  display: grid;
  grid-template-columns: 40px repeat(7, 72px);
  gap: 3px;
  min-width: 564px;
  position: relative;
}

.corner {
  grid-column: 1;
  grid-row: 1;
}

.day-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  border-radius: 8px;
}

.day-head.is-today {
  background: var(--brand-soft);
  color: var(--brand);
}

.day-name {
  font-size: 12px;
  font-weight: 600;
}

.day-date {
  font-size: 10px;
  color: var(--text-tertiary);
}

.day-head.is-today .day-date {
  color: var(--brand);
}

.time-cell {
  grid-column: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  background: var(--card-muted);
  border-radius: 6px;
}

.section-num {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}

.section-time {
  font-size: 9px;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.course-block {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: 2px;
  padding: 5px 4px;
  border-radius: 8px;
  color: #fff;
  overflow: hidden;
  text-align: left;
}

[data-skin='senren'] .course-block:not(.ghost) {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.26),
    inset 0 0 0 1px rgba(0, 0, 0, 0.07);
}

[data-skin='senren'] .course-block:not(.ghost)::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 2px;
  background: rgba(255, 255, 255, 0.28);
  pointer-events: none;
}

[data-skin='senren'] .week-num {
  font-family: var(--senren-serif);
  letter-spacing: 0.5px;
}

.block-name {
  font-size: 11px;
  line-height: 1.25;
  font-weight: 600;
}

.block-room {
  font-size: 9px;
}

.change-badge {
  position: absolute;
  top: 3px;
  right: 3px;
  padding: 1px 4px;
  border-radius: 4px;
  font-size: 9px;
  line-height: 1.2;
  font-weight: 700;
  background: rgba(0, 0, 0, 0.38);
  color: #fff;
}

.change-badge--cancel {
  background: rgba(0, 0, 0, 0.5);
}

.change-badge--move {
  background: rgba(183, 121, 31, 0.95);
}

.change-badge--add {
  background: rgba(30, 142, 90, 0.95);
}

/* 深色主题压暗一档，白字对比度更高 */
[data-theme='dark'] .change-badge--move {
  background: rgba(146, 96, 24, 0.95);
}

[data-theme='dark'] .change-badge--add {
  background: rgba(22, 110, 70, 0.95);
}

.course-block.ghost {
  background: transparent;
  border: 1px dashed var(--text-tertiary);
  color: var(--text-tertiary);
  opacity: 0.9;
}

.course-block.ghost .block-name {
  text-decoration: line-through;
}

.change-legend {
  margin-top: 2px;
}

.legend {
  margin-top: 10px;
  text-align: center;
}

.empty-card {
  margin-top: 12px;
}

.load-error {
  margin-top: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  font-size: 13px;
  color: var(--danger);
}

.retry {
  padding: 4px 12px;
  border-radius: 14px;
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 13px;
}

.sheet-mask {
  position: fixed;
  inset: 0;
  z-index: var(--z-sheet);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(10, 12, 16, 0.42);
}

.sheet {
  width: 100%;
  max-width: 760px;
  max-height: 70vh;
  overflow-y: auto;
  padding: 10px 16px calc(env(safe-area-inset-bottom) + 20px);
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  background: var(--card);
}

.sheet-grabber {
  display: block;
  width: 34px;
  height: 4px;
  margin: 0 auto 12px;
  border-radius: 2px;
  background: var(--border);
}

.sheet-title {
  margin-bottom: 12px;
  font-size: var(--font-h2-size);
  line-height: var(--font-h2-line);
  font-weight: var(--weight-semibold);
  text-align: center;
}

.week-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
}

.week-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  min-height: 44px;
  padding: 8px 4px;
  border-radius: var(--radius-sm);
  background: var(--card-muted);
  color: var(--text-secondary);
  transition:
    background-color var(--dur-fast) var(--ease-standard),
    color var(--dur-fast) var(--ease-standard);
}

.week-cell.is-current {
  color: var(--brand);
}

.week-cell.is-selected {
  background: var(--brand);
  color: #fff;
}

.week-cell-num {
  font-size: var(--font-h3-size);
  line-height: var(--font-h3-line);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
}

.week-cell-label {
  font-size: var(--font-micro-size);
  line-height: var(--font-micro-line);
  opacity: 0.8;
}

.sheet-action {
  width: 100%;
  min-height: 44px;
  margin-top: 14px;
  border-radius: var(--radius);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: var(--font-body-sm-size);
  font-weight: var(--weight-medium);
}
</style>
