<template>
  <div class="page page--tab schedule-page">
    <header class="row">
      <div>
        <h1 class="page-title">课表</h1>
        <p class="tiny">
          {{ currentTerm?.label }}
          <span v-if="schedule?.offline || schedule?.isSnapshot" class="pill pill--warning">
            {{ schedule.offline ? '课表离线缓存' : '本机缓存' }}{{ scheduleCachedLabel }}
          </span>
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
        <div
          ref="gridRef"
          class="timetable"
          :style="{
            gridTemplateColumns: `40px repeat(${columns.count}, 68px)`,
            gridTemplateRows: `44px repeat(${totalSections}, 56px)`
          }"
        >
          <div class="corner"></div>
          <div
            v-for="(label, index) in weekdayLabels"
            :key="label"
            class="day-head"
            :style="{ gridColumn: columns.days[index], gridRow: 1 }"
            :class="{ 'is-today': index + 1 === todayWeekday && selectedWeek === currentWeek }"
          >
            <span class="day-name">{{ label }}</span>
            <span class="day-date">{{ dayDates[index] }}</span>
          </div>

          <!-- 节次列按行渲染：不冻结。冻结列在 WebView（sticky + 横向滚动）里会把
               课程块内的文字绘制到固定列之上，出现「文字从固定列透出来」的残影；
               保持原结构可确保地点与课程名不被覆盖。 -->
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
              gridColumn: columns.blocks.get(item),
              gridRow: `${item.startSection + 1} / span ${item.endSection - item.startSection + 1}`,
              backgroundColor: courseColor(item.courseId),
              color: courseTextColor(item.courseId),
              '--name-lines': nameLines(item)
            }"
            :aria-label="`${courseName(item.courseId)} ${item.room || ''}`.trim()"
            @pointerdown="onBlockPressStart($event, item)"
            @pointermove="onBlockPressMove"
            @pointerup="cancelBlockPress"
            @pointercancel="cancelBlockPress"
            @pointerleave="cancelBlockPress"
            @click="onBlockClick(item.courseId)"
          >
            <span
              v-if="changeMarkOf(item)"
              class="change-badge"
              :class="`change-badge--${changeMarkOf(item)}`"
              >{{ changeMarkLabel(changeMarkOf(item)) }}</span
            >
            <span class="block-name">{{ courseName(item.courseId) }}</span>
            <span class="block-room">{{ roomText(item.room) }}</span>
          </button>

          <button
            v-for="entry in changeGhosts"
            :key="'ghost-' + entry.id"
            class="course-block ghost"
            :style="{
              gridColumn: columns.blocks.get(entry.from),
              gridRow: `${entry.from.startSection + 1} / span ${entry.from.endSection - entry.from.startSection + 1}`
            }"
            @click="openCourse(entry.courseId)"
          >
            <span class="change-badge change-badge--cancel">停</span>
            <span class="block-name">{{ entry.courseName }}</span>
            <span class="block-room">{{ roomText(entry.from.room) }}</span>
          </button>
        </div>
      </div>
    </transition>

    <p v-if="errors.schedule && hasSchedule" class="load-error">
      {{ errors.schedule }}
      <button class="retry" @click="reloadSchedule">重试</button>
    </p>

    <p v-if="hasSchedule" class="tiny legend">
      左右滑动查看周末 · 点击课程查看详情 · 长按课程看完整名称
    </p>
    <p v-if="hasChangeMarks" class="tiny legend change-legend">
      本周变化已标出：停课 · 调课 · 新增
    </p>

    <Teleport to="body">
      <div
        v-if="namePeek"
        class="name-peek"
        role="dialog"
        aria-modal="true"
        aria-label="完整课程名称"
        @click="closeNamePeek"
      >
        <div class="name-peek-card" @click.stop>
          <p class="name-peek-title">{{ namePeek.name }}</p>
          <p v-if="namePeek.room" class="name-peek-sub">{{ namePeek.room }}</p>
          <button class="name-peek-close" type="button" @click="closeNamePeek">关闭</button>
        </div>
      </div>
    </Teleport>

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
import { computed, nextTick, onMounted, onUnmounted, ref, toRef, watch } from 'vue'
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
import { layoutScheduleColumns, useScheduleGrid } from '../composables/useScheduleGrid'
import { decideNameFit } from '../utils/courseNameFit'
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

// 冷启动快照不等于离线；在实时课表到达前保留缓存时间提示。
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
  term: currentTerm,
  selectedWeek,
  currentWeek,
  visibleSessions
})
// 停课占位也参与分栏，避免跨节时盖住仍在上的课。
const columns = computed(() =>
  layoutScheduleColumns([
    ...visibleSessions.value,
    ...changeGhosts.value.map((entry) => entry.from)
  ])
)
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

// 课程名可见行数：按节次跨度给不同上限，避免长课程名在大字体下被格子硬裁。
// 取值是真机实测的安全上限（系统字体 1.5 倍、11px 字号 ≈ 20.6px/行）：
// 1-2 节 115px 高，4 行 + 单行教室刚好贴底；5 行会把课程名本身压缩变形。
// 超出上限的部分由 CSS 省略号提示，完整名称在课程详情页。
// 这里只是首帧初值，挂载后由 fitCourseNames() 按实际剩余空间精修。
// 地点原文不丢字：多个地点（；/、分隔）各占一行，长串交给 CSS 自动断行。
// 只做分隔与去空白，不改写任何地点内容。
function roomText(value) {
  const parts = String(value || '')
    .split(/[；;、\n]+/)
    .map((part) => part.trim())
    .filter(Boolean)
  return parts.join('\n')
}

function nameLines(item) {
  const start = Number(item?.startSection) || 1
  const end = Number(item?.endSection) || start
  const span = Math.max(1, end - start + 1)
  if (span <= 2) return 4
  if (span <= 4) return 6
  return 8
}

const gridRef = ref(null)
let fitFrame = 0
let fitRetryTimer = null

// 按格子实际剩余空间决定课程名行数：系统字体放大后行高变大，固定行数会裁掉半行。
// 优先级（2026-12-07 反转）：地点完整呈现 → 课程名吃剩余空间 → 名字放不下才省略。
// ghost（停课占位）也参与同一套测量，避免多行地点在它上面溢出。
// 决策逻辑在 utils/courseNameFit.js（纯函数，有单测），这里只负责测量 DOM。
function fitCourseNames() {
  const grid = gridRef.value
  if (!grid) return
  const blocks = [...grid.querySelectorAll('.course-block')]
  if (!blocks.length) return

  const paddingOf = (style) =>
    (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0)

  // 阶段 1（只写）：解除课程名截断、复位地点字号，准备量自然高度
  const items = []
  for (const block of blocks) {
    const name = block.querySelector('.block-name')
    if (!name) continue
    block.classList.remove('room-tight', 'room-tiny', 'room-only')
    name.style.setProperty('--name-lines', '99')
    items.push({ block, name, room: block.querySelector('.block-room') })
  }

  // 阶段 2：地点优先——预算必须同时容纳「地点 + 课程名至少一行 + 间距」。
  // 放不下时先把地点降到 9px / 8px；8px 仍放不下才隐藏课程名（完整名称在课程详情与长按浮层），
  // 保证地点在任何情况下都不被裁切。
  for (const item of items) {
    const blockStyle = getComputedStyle(item.block)
    const innerHeight = item.block.clientHeight - paddingOf(blockStyle)
    const gap = parseFloat(blockStyle.rowGap || blockStyle.gap) || 0
    const nameLine = parseFloat(getComputedStyle(item.name).lineHeight) || 0
    const roomHeight = () => (item.room ? item.room.getBoundingClientRect().height : 0)
    if (roomHeight() + gap + nameLine <= innerHeight) continue
    item.block.classList.add('room-tight')
    if (roomHeight() + gap + nameLine > innerHeight) item.block.classList.add('room-tiny')
    if (roomHeight() + gap + nameLine > innerHeight) item.block.classList.add('room-only')
  }

  // 阶段 3（只读）：一次性布局后读取行高、可用高度与地点实际占位（可为多行）
  const metrics = items.map(({ block, name, room }) => {
    const nameStyle = getComputedStyle(name)
    const lineHeight = parseFloat(nameStyle.lineHeight) || 0
    const blockStyle = getComputedStyle(block)
    const gap = parseFloat(blockStyle.rowGap || blockStyle.gap) || 0
    return {
      block,
      name,
      lineHeight,
      innerHeight: block.clientHeight - paddingOf(blockStyle),
      roomHeight: room ? room.getBoundingClientRect().height + gap : 0,
      naturalLines: lineHeight > 0 ? Math.ceil(name.scrollHeight / lineHeight) : 1
    }
  })

  // 阶段 4（只写）：课程名只吃「整格高度 − 地点高度」，按整行落回
  for (const item of metrics) {
    item.name.style.setProperty('--name-lines', String(decideNameFit(item).lines))
  }
}

function scheduleFit() {
  if (fitFrame) cancelAnimationFrame(fitFrame)
  fitFrame = requestAnimationFrame(() => {
    fitFrame = 0
    fitCourseNames()
  })
  // 原生侧的文字缩放（系统字号）可能晚于首帧才生效：本次度量会按旧行高算完，
  // 多补一次重算，避免「字号已放大、行数却还是按小字号算」的错位。
  if (fitRetryTimer) clearTimeout(fitRetryTimer)
  fitRetryTimer = setTimeout(() => {
    fitRetryTimer = null
    fitCourseNames()
  }, 400)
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

// 长按查看完整课程名：1.5 倍系统字号下，1-2 节的格子物理上只放得下 5 行（约 15 字），
// 20 字的课名必然带省略号。这里不改用户设定的字号，改为让完整名称随手可取。
const namePeek = ref(null)
let pressTimer = null
let pressSuppressed = false
let pressOrigin = null

function onBlockPressStart(event, item) {
  cancelBlockPress()
  // 每次按下都重置抑制标记：长按后若浏览器不派发 click（部分 WebView 会这样），
  // 残留的 true 会把下一次正常点击吞掉
  pressSuppressed = false
  pressOrigin = { x: event.clientX || 0, y: event.clientY || 0 }
  pressTimer = setTimeout(() => {
    pressTimer = null
    pressSuppressed = true
    namePeek.value = { name: courseName(item.courseId), room: item.room || '' }
    ui.setOverlayCloser(closeNamePeek)
  }, 450)
}

// 手指微动或页面滚动都应取消长按，否则「按住滚动课表」会误弹卡片
function onBlockPressMove(event) {
  if (!pressTimer || !pressOrigin) return
  const dx = Math.abs((event.clientX || 0) - pressOrigin.x)
  const dy = Math.abs((event.clientY || 0) - pressOrigin.y)
  if (dx > 8 || dy > 8) cancelBlockPress()
}

function cancelBlockPress() {
  pressOrigin = null
  if (pressTimer) {
    clearTimeout(pressTimer)
    pressTimer = null
  }
}

function closeNamePeek() {
  if (!namePeek.value) return
  namePeek.value = null
  ui.clearOverlayCloser(closeNamePeek)
}

function onBlockClick(id) {
  // 长按已弹出完整名称时，松手不要再跳课程详情
  if (pressSuppressed) {
    pressSuppressed = false
    return
  }
  openCourse(id)
}

function reloadSchedule() {
  academic.loadSchedule(currentTerm.value, { force: true })
}

onMounted(async () => {
  clockTimer = setInterval(() => {
    now.value = new Date()
  }, 60 * 1000)
  window.addEventListener('resize', scheduleFit)
  window.addEventListener('orientationchange', scheduleFit)
  await Promise.all([academic.initTerms(), changes.init()])
  if (!schedule.value) await academic.loadSchedule(currentTerm.value)
})

// 换周/课表刷新/节次数变化都会重排格子，重新量一次课程名可用行数。
// immediate 必须开：课表已在缓存时首次进入不会触发数据变化，
// 没有首帧重算就只剩模板里的默认行数，地点换行后可能超出格子。
watch([columns, selectedWeek, totalSections], () => nextTick().then(scheduleFit), {
  immediate: true,
  flush: 'post'
})

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer)
  window.removeEventListener('resize', scheduleFit)
  window.removeEventListener('orientationchange', scheduleFit)
  if (fitFrame) cancelAnimationFrame(fitFrame)
  if (fitRetryTimer) clearTimeout(fitRetryTimer)
  cancelBlockPress()
  closeNamePeek()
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
  gap: 3px;
  min-width: 540px;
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

/* 今天：浅品牌底 + 品牌描边 + 日期加粗，不再只靠一块淡色底 */
.day-head.is-today {
  background: var(--brand-soft);
  color: var(--brand);
  box-shadow: inset 0 0 0 1px var(--brand-ring);
}

.day-name {
  font-size: 12px;
  font-weight: 600;
}

.day-date {
  font-size: 10px;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.day-head.is-today .day-date {
  color: var(--brand);
  font-weight: 600;
}

/* 彩蛋深色：朱红底压朱红字只有约 4.1:1，改用中性前景 + 金色描边表达「今天」 */
[data-skin='senren'][data-theme='dark'] .day-head.is-today {
  background: var(--senren-gold-soft);
  color: var(--text);
  box-shadow: inset 0 0 0 1px var(--senren-gold-line);
}

[data-skin='senren'][data-theme='dark'] .day-head.is-today .day-date {
  color: var(--senren-gold);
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
  font-size: var(--font-footnote-size);
  font-weight: 600;
  color: var(--text-secondary);
}

.section-time {
  font-size: 10px;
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
  font-size: 12px;
  line-height: 1.28;
  font-weight: 600;
  /* 课程名吃掉「整格高度 − 地点高度」的剩余部分：
     可收缩，放不下时由 JS 给出整行上限并显示省略号，完整名称在课程详情页。 */
  flex: 0 1 auto;
  min-height: 0;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: var(--name-lines, 3);
  overflow: hidden;
  overflow-wrap: anywhere;
  /* 均衡换行：窄格里 6 字课名不再被挤成「5 字 + 1 字」的孤字行；
     不支持的 WebView 会忽略该属性，退回普通换行。 */
  text-wrap: balance;
}

/* 地点必须完整：允许换行、不做省略；多地点由 roomText() 用换行分隔，
   长串用 anywhere 断行。格子实在放不下时降字号（.room-tight / .room-tiny），
   任何情况下都不裁切、不隐藏。 */
.block-room {
  flex: none;
  font-size: var(--room-size, 10px);
  line-height: 1.3;
  white-space: pre-line;
  overflow-wrap: anywhere;
  word-break: break-word;
  opacity: 0.94;
}

.course-block.room-tight .block-room {
  --room-size: 9px;
  line-height: 1.22;
}

.course-block.room-tiny .block-room {
  --room-size: 8px;
  line-height: 1.2;
}

/* 极端场景（8px 地点 + 一行课名仍超格）：让课程名彻底让位，保证地点完整；
   完整课程名仍可通过长按浮层与课程详情查看。 */
.course-block.room-only .block-name {
  display: none;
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

/* 长按课程块弹出的完整名称：不改变用户设定的系统字号，只提供完整文本出口 */
.name-peek {
  position: fixed;
  inset: 0;
  z-index: var(--z-sheet);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(10, 12, 16, 0.42);
}

.name-peek-card {
  width: 100%;
  max-width: 320px;
  padding: 18px 16px 14px;
  border-radius: var(--radius);
  background: var(--card);
  box-shadow: var(--shadow);
  text-align: center;
}

.name-peek-title {
  font-size: 16px;
  line-height: 1.5;
  font-weight: 600;
  color: var(--text);
  overflow-wrap: anywhere;
}

.name-peek-sub {
  margin-top: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}

.name-peek-close {
  margin-top: 14px;
  width: 100%;
  padding: 9px 0;
  border: 0;
  border-radius: 10px;
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 14px;
  font-weight: 600;
}
</style>
