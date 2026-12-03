<template>
  <div
    class="page"
    @touchstart.passive="onPullStart"
    @touchmove="onPullMove"
    @touchend="onPullEnd"
    @touchcancel="onPullCancel"
  >
    <div
      class="pull-refresh"
      :class="[`is-${pull.state}`, { 'is-below-banner': showExpiredBanner }]"
      :style="indicatorStyle"
      role="status"
      aria-live="polite"
      :aria-hidden="pull.state === 'idle'"
    >
      <span
        class="pull-refresh-icon"
        :class="{ 'is-spinning': pull.state === 'refreshing' }"
        :style="iconStyle"
      >
        <AppIcon name="refresh" />
      </span>
      <span>{{ pullLabel }}</span>
    </div>

    <header class="row header">
      <div>
        <p class="tiny">{{ greetingText }}，{{ auth.user?.name || '同学' }}</p>
        <div class="title-line">
          <h1 class="page-title">教务助手</h1>
          <span v-if="isOffline" class="pill pill--warning">课表离线缓存</span>
        </div>
        <p class="tiny">{{ currentTerm?.label }} · {{ weekLabel }}</p>
      </div>
      <router-link to="/profile" class="avatar" aria-label="个人中心">{{ avatarText }}</router-link>
    </header>

    <section class="card today-card">
      <div class="row">
        <h2 class="card-title">今日课程</h2>
        <router-link to="/schedule" class="link">查看课表</router-link>
      </div>
      <div v-if="scheduleLoading && !schedule" class="loading">正在加载今日课程…</div>
      <div v-else-if="todayCourses.length" class="today-list">
        <div
          v-for="item in todayCourses"
          :key="item.courseId + item.startSection"
          class="course-row"
        >
          <span class="course-time">{{
            sectionRange(item.startSection, item.endSection, scheduleSettings.times)
          }}</span>
          <div class="course-main">
            <p class="course-name">{{ courseName(item.courseId) }}</p>
            <p class="tiny">{{ item.room }}</p>
          </div>
        </div>
      </div>
      <EmptyState
        v-else-if="!hasSchedule"
        icon="calendar"
        :title="errors.schedule ? '课表加载失败' : '课表暂无课程'"
        :description="errors.schedule || '课表同步后会显示在这里。'"
        :action-label="errors.schedule ? '重试' : ''"
        @action="retrySchedule"
      />
      <EmptyState
        v-else
        icon="calendar"
        title="今天没有课"
        description="好好休息，或者去图书馆看看。"
      />
    </section>

    <ChangeBanner />

    <div class="section-head">
      <h2 class="section-title">快捷入口</h2>
      <span class="tiny sort-hint">长按拖动排序</span>
    </div>
    <div
      class="grid"
      :class="{ 'grid--dragging': drag.active }"
      @pointerdown="onPointerDown"
      @contextmenu.prevent
    >
      <button
        v-for="entry in orderedEntries"
        :key="entry.path"
        :data-path="entry.path"
        class="entry card"
        :class="{ 'entry--dragging': drag.active && drag.path === entry.path }"
        :aria-label="`${entry.label}，${entry.desc}。长按拖动排序`"
        @click="goEntry(entry)"
        @keydown="onEntryKeydown($event, entry)"
      >
        <span class="entry-icon" :style="{ color: entry.color }">
          <AppIcon :name="entry.icon" />
        </span>
        <span class="entry-label">{{ entry.label }}</span>
        <span class="tiny">{{ entry.desc }}</span>
      </button>
    </div>

    <section class="card notice-card">
      <div class="row">
        <h2 class="card-title">最新消息</h2>
        <router-link to="/messages" class="link">全部</router-link>
      </div>
      <p v-if="messagesOffline || messagesCachedAt" class="tiny notice-updated">
        <template v-if="messagesOffline"
          >{{ offlineLabel
          }}<template v-if="messagesCachedAt"
            >（更新于 {{ formatDateTime(messagesCachedAt)
            }}{{ messagesExpired ? '，已过期' : '' }}）</template
          ></template
        >
        <template v-else>更新于 {{ formatDateTime(messagesCachedAt) }}</template>
      </p>
      <div v-if="messagesLoading && !messages" class="loading">正在加载消息…</div>
      <template v-else>
        <button
          v-for="msg in latestMessages"
          :key="msg.id"
          class="notice-row"
          @click="openMessage(msg.id)"
        >
          <span class="notice-title message-title">{{ msg.title }}</span>
          <span class="tiny">{{ shortTime(msg.time) }}</span>
        </button>
        <p v-if="!latestMessages.length && !messagesError" class="tiny notice-empty">
          暂无未阅消息
        </p>
        <p v-if="messagesError" class="tiny notice-error">{{ messagesError }}</p>
      </template>
    </section>

    <section class="card notice-card">
      <div class="row">
        <h2 class="card-title">最新通知</h2>
        <router-link to="/notices" class="link">全部</router-link>
      </div>
      <p v-if="portalNoticesOffline || portalNoticesCachedAt" class="tiny notice-updated">
        <template v-if="portalNoticesOffline"
          >{{ offlineLabel
          }}<template v-if="portalNoticesCachedAt"
            >（更新于 {{ formatDateTime(portalNoticesCachedAt)
            }}{{ portalNoticesExpired ? '，已过期' : '' }}）</template
          ></template
        >
        <template v-else>更新于 {{ formatDateTime(portalNoticesCachedAt) }}</template>
      </p>
      <div v-if="portalNoticesLoading && !portalNotices" class="loading">正在加载通知…</div>
      <template v-else>
        <button
          v-for="notice in latestNotices"
          :key="notice.id"
          class="notice-row"
          @click="go(`/notices/${notice.id}`)"
        >
          <span class="notice-title">{{ notice.title }}</span>
          <span class="tiny">{{ notice.date }}</span>
        </button>
        <p v-if="!latestNotices.length && !noticesError" class="tiny notice-empty">暂无通知</p>
        <p v-if="noticesError" class="tiny notice-error">{{ noticesError }}</p>
      </template>
    </section>

    <Teleport to="body">
      <div v-if="drag.active && dragEntry" class="drag-ghost" :style="ghostStyle">
        <span class="entry-icon" :style="{ color: dragEntry.color }">
          <AppIcon :name="dragEntry.icon" />
        </span>
        <span class="entry-label">{{ dragEntry.label }}</span>
        <span class="tiny">{{ dragEntry.desc }}</span>
      </div>
    </Teleport>

    <WelcomeTip v-if="showWelcomeTip" @close="showWelcomeTip = false" />
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useAcademicStore } from '../stores/academic'
import { useScheduleSettingsStore } from '../stores/scheduleSettings'
import {
  formatDate,
  formatDateTime,
  getWeekNumber,
  getWeekday,
  greeting,
  sectionRange
} from '../utils/date'
import { mergeEntryOrder, movePath } from '../utils/entryOrder'
import { isWelcomeTipSeen, markWelcomeTipSeen } from '../utils/welcomeTip'
import { usePullRefresh } from '../composables/usePullRefresh'
import { useCacheOfflineLabel } from '../composables/useCacheOfflineLabel'
import { withTimeout } from '../utils/timeout'
import AppIcon from '../components/AppIcon.vue'
import EmptyState from '../components/EmptyState.vue'
import ChangeBanner from '../components/ChangeBanner.vue'
import WelcomeTip from '../components/WelcomeTip.vue'

const auth = useAuthStore()
const academic = useAcademicStore()
const scheduleSettings = useScheduleSettingsStore()
const router = useRouter()
const showWelcomeTip = ref(false)
const {
  schedule,
  scheduleLoading,
  currentTerm,
  errors,
  portalNotices,
  portalNoticesLoading,
  portalNoticesOffline,
  portalNoticesCachedAt,
  portalNoticesExpired,
  messages,
  messagesLoading,
  messagesOffline,
  messagesCachedAt,
  messagesExpired
} = storeToRefs(academic)
const isOffline = computed(() => Boolean(schedule.value?.offline))
// 顶部「登录已到期」横幅占位时，下拉提示要下移，避免压住横幅文字
const showExpiredBanner = computed(() => auth.sessionExpired && auth.isLoggedIn)
const offlineLabel = useCacheOfflineLabel()
const hasSchedule = computed(() => Boolean(schedule.value?.sessions?.length))

const noticesError = computed(() => errors.value.portalNotices)
const messagesError = computed(() => errors.value.messages)

const {
  pull,
  pullLabel,
  indicatorStyle,
  iconStyle,
  onPullStart,
  onPullMove,
  onPullEnd,
  onPullCancel
} = usePullRefresh({
  onRefresh: refreshHomeData,
  atPageTop,
  isDragActive: () => drag.active
})

const now = ref(new Date())
let clockTimer = null
const greetingText = computed(() => greeting(now.value.getHours()))
const weekday = computed(() => getWeekday(now.value))

const ORDER_KEY = 'jiaowu.home.entryOrder.v1'

const baseEntries = [
  { path: '/notices', label: '通知', desc: '教务公告', icon: 'notice', color: '#1B5FAA' },
  { path: '/messages', label: '消息', desc: '教务消息', icon: 'message', color: '#0E7490' },
  { path: '/courses', label: '选课', desc: '课程选择', icon: 'select', color: '#B7791F' },
  { path: '/evaluation', label: '评教', desc: '教学评价', icon: 'evaluate', color: '#8E44AD' },
  { path: '/calendar', label: '校历', desc: '学期安排', icon: 'calendar', color: '#0E7490' },
  { path: '/guide', label: '办事指南', desc: '流程说明', icon: 'guide', color: '#2E8B57' }
]

function readSavedOrder() {
  try {
    const raw = localStorage.getItem(ORDER_KEY)
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.filter((path) => typeof path === 'string') : []
  } catch (error) {
    return []
  }
}

const savedOrder = ref(readSavedOrder())
const orderedEntries = computed(() => mergeEntryOrder(baseEntries, savedOrder.value))

function applyOrder(list) {
  savedOrder.value = list
}

function commitOrder() {
  try {
    localStorage.setItem(ORDER_KEY, JSON.stringify(savedOrder.value))
  } catch (error) {
    // 本地存储不可用时只影响本次排序的持久化
  }
}

function moveEntryTo(path, targetIndex) {
  const list = orderedEntries.value.map((entry) => entry.path)
  const from = list.indexOf(path)
  if (from < 0 || from === targetIndex) return
  applyOrder(movePath(list, path, targetIndex))
}

const drag = reactive({
  active: false,
  path: '',
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  offsetX: 0,
  offsetY: 0
})
const dragEntry = computed(
  () => orderedEntries.value.find((entry) => entry.path === drag.path) || null
)
const ghostStyle = computed(() => ({
  width: `${drag.width}px`,
  height: `${drag.height}px`,
  left: `${drag.x - drag.offsetX}px`,
  top: `${drag.y - drag.offsetY}px`
}))

let pointerId = null
let pendingDrag = null
let longPressTimer = null
let suppressPath = ''
let suppressClickTimer = null
let dragStartOrder = []
let savedMainOverflow = ''

function lockPageScroll() {
  const container = scrollContainer()
  if (!container) return
  savedMainOverflow = container.style.overflow
  container.style.overflow = 'hidden'
}

function unlockPageScroll() {
  const container = scrollContainer()
  if (!container) return
  container.style.overflow = savedMainOverflow
}

function clearLongPress() {
  if (longPressTimer) {
    clearTimeout(longPressTimer)
    longPressTimer = null
  }
}

function preventScroll(event) {
  if (drag.active) event.preventDefault()
}

function removeWindowListeners() {
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerCancel)
}

function cleanupPointer() {
  clearLongPress()
  removeWindowListeners()
  document.removeEventListener('touchmove', preventScroll)
  unlockPageScroll()
  pointerId = null
  pendingDrag = null
}

function onPointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const card = event.target?.closest?.('.entry')
  if (!card) return
  const path = card.dataset.path
  if (!path || pointerId !== null) return

  pointerId = event.pointerId
  pendingDrag = { path, card, startX: event.clientX, startY: event.clientY }
  window.addEventListener('pointermove', onWindowPointerMove, { passive: false })
  window.addEventListener('pointerup', onWindowPointerUp)
  window.addEventListener('pointercancel', onWindowPointerCancel)
  clearLongPress()
  longPressTimer = setTimeout(() => {
    if (pendingDrag) beginDrag(pendingDrag)
  }, 400)
}

function beginDrag(pending) {
  if (!pending?.card?.isConnected) return
  const rect = pending.card.getBoundingClientRect()
  dragStartOrder = savedOrder.value.slice()
  drag.active = true
  drag.path = pending.path
  drag.width = rect.width
  drag.height = rect.height
  drag.offsetX = pending.startX - rect.left
  drag.offsetY = pending.startY - rect.top
  drag.x = pending.startX
  drag.y = pending.startY
  lockPageScroll()
  document.addEventListener('touchmove', preventScroll, { passive: false })
}

function onWindowPointerMove(event) {
  if (event.pointerId !== pointerId) return
  if (drag.active) {
    event.preventDefault()
    drag.x = event.clientX
    drag.y = event.clientY
    const centerX = drag.x - drag.offsetX + drag.width / 2
    const centerY = drag.y - drag.offsetY + drag.height / 2
    const target = document.elementFromPoint(centerX, centerY)?.closest?.('.entry')
    const targetPath = target?.dataset?.path
    if (targetPath && targetPath !== drag.path) {
      const targetIndex = orderedEntries.value.findIndex((entry) => entry.path === targetPath)
      if (targetIndex >= 0) moveEntryTo(drag.path, targetIndex)
    }
    return
  }
  if (!pendingDrag) return
  const dx = event.clientX - pendingDrag.startX
  const dy = event.clientY - pendingDrag.startY
  if (Math.hypot(dx, dy) > 8) cleanupPointer()
}

function onWindowPointerUp(event) {
  if (event.pointerId !== pointerId) return
  if (drag.active) {
    const draggedPath = drag.path
    drag.active = false
    drag.path = ''
    suppressPath = draggedPath
    commitOrder()
    if (suppressClickTimer) clearTimeout(suppressClickTimer)
    suppressClickTimer = setTimeout(() => {
      suppressPath = ''
    }, 400)
  }
  cleanupPointer()
}

function onWindowPointerCancel(event) {
  if (event.pointerId !== pointerId) return
  if (drag.active) {
    savedOrder.value = dragStartOrder.slice()
    drag.active = false
    drag.path = ''
  }
  cleanupPointer()
}

function goEntry(entry) {
  if (drag.active || suppressPath === entry.path) {
    suppressPath = ''
    return
  }
  go(entry.path)
}

// 键盘/读屏替代方案：Alt + 方向键调整快捷入口顺序（三列布局，上下移动三位）
function onEntryKeydown(event, entry) {
  if (!event.altKey) return
  const step = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -3,
    ArrowDown: 3
  }[event.key]
  if (!step) return
  const list = orderedEntries.value.map((item) => item.path)
  const from = list.indexOf(entry.path)
  const target = from + step
  if (from < 0 || target < 0 || target >= list.length) return
  event.preventDefault()
  applyOrder(movePath(list, entry.path, target))
  commitOrder()
}

const avatarText = computed(() => (auth.user?.name || '我').slice(-1))

const week = computed(() =>
  currentTerm.value ? getWeekNumber(currentTerm.value.startDate, now.value) : 1
)

const weekLabel = computed(() => {
  const date = formatDate(now.value)
  return `${date} 周${['一', '二', '三', '四', '五', '六', '日'][weekday.value - 1]} · 第 ${week.value} 周`
})

const todayCourses = computed(() => {
  const sessions = schedule.value?.sessions || []
  return sessions
    .filter((item) => item.weekday === weekday.value && item.weeks.includes(week.value))
    .sort((a, b) => a.startSection - b.startSection)
})

const courseMap = computed(() => {
  const map = new Map()
  for (const item of schedule.value?.courses || []) map.set(item.id, item)
  return map
})

function courseName(courseId) {
  return courseMap.value.get(courseId)?.name || '课程'
}

const latestNotices = computed(() => (portalNotices.value?.items || []).slice(0, 3))
const latestMessages = computed(() => (messages.value?.items || []).slice(0, 3))

function go(path) {
  router.push(path)
}

function openMessage(id) {
  router.push({ path: '/messages', query: { id } })
}

function shortTime(value) {
  const text = String(value || '')
  return text.length >= 16 ? text.slice(5, 16) : text
}

function retrySchedule() {
  academic.loadSchedule(academic.currentTerm, { force: true })
}

// 下拉刷新里等待学期列表的上限：它只用于跨学期识别，慢的时候不能拖住整次刷新
const TERMS_WAIT_MS = 1500

function scrollContainer() {
  return document.querySelector('.app-main')
}

function atPageTop() {
  const container = scrollContainer()
  return container ? container.scrollTop <= 0 : true
}

async function refreshHomeData() {
  now.value = new Date()
  // 统一认证已到期时是只读模式：不发请求，直接提示重新登录，
  // 否则所有接口都会被会话守卫拦下，用户只会看到一句含糊的「刷新失败」
  if (auth.sessionExpired) return 'expired'
  try {
    // 学期列表只用于跨学期识别：缓存命中时瞬时返回，慢的时候最多等 1.5 秒。
    // 此前这里是串行 await，学期接口一慢整次刷新就停不下来
    await withTimeout(academic.loadTerms(), TERMS_WAIT_MS)
    await Promise.all([
      academic.loadSchedule(academic.currentTerm, { force: true }),
      academic.loadPortalNotices({ force: true }),
      academic.loadMessages('unread', { force: true })
    ])
    const failed = Boolean(
      errors.value.schedule || errors.value.portalNotices || errors.value.messages
    )
    const offline = isOffline.value || portalNoticesOffline.value || messagesOffline.value
    return failed ? 'failed' : offline ? 'offline' : 'done'
  } catch (error) {
    return 'failed'
  }
}

// 仅在本次真正登录后提示一次；冷启动恢复会话、老用户升级都不打扰
function maybeShowWelcomeTip() {
  if (isWelcomeTipSeen()) return
  if (!auth.consumeJustLoggedIn()) return
  showWelcomeTip.value = true
  markWelcomeTipSeen()
}

onMounted(async () => {
  maybeShowWelcomeTip()
  clockTimer = setInterval(() => {
    now.value = new Date()
  }, 60 * 1000)
  // 消息与通知不依赖学期列表：先发起请求，让 loading 立即接管空态，
  // 避免学期接口慢时首页长时间显示「暂无消息 / 暂无通知」。
  const sideLoads = Promise.all([academic.loadPortalNotices(), academic.loadMessages()])
  await academic.initTerms()
  academic.loadSchedule()
  await sideLoads
})

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer)
  if (drag.active) savedOrder.value = dragStartOrder.slice()
  drag.active = false
  drag.path = ''
  suppressPath = ''
  cleanupPointer()
  if (suppressClickTimer) clearTimeout(suppressClickTimer)
})
</script>

<style scoped>
.pull-refresh {
  position: fixed;
  top: calc(env(safe-area-inset-top) + 10px);
  left: 50%;
  z-index: 60;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 20px;
  background: var(--card);
  box-shadow: var(--shadow);
  color: var(--text-secondary);
  font-size: 13px;
  white-space: nowrap;
  pointer-events: none;
  transition:
    transform 0.22s ease,
    opacity 0.22s ease;
}

.pull-refresh.is-pulling,
.pull-refresh.is-ready {
  transition: none;
}

.pull-refresh.is-below-banner {
  top: calc(env(safe-area-inset-top) + 52px);
}

.pull-refresh.is-refreshing {
  color: var(--brand);
}

.pull-refresh.is-done {
  color: var(--text);
}

.pull-refresh.is-offline {
  color: var(--warning);
}

.pull-refresh.is-expired {
  color: var(--warning);
}

.pull-refresh.is-failed {
  color: var(--danger);
}

.pull-refresh-icon {
  display: inline-flex;
  color: var(--brand);
  transition: transform 0.22s ease;
}

.pull-refresh.is-pulling .pull-refresh-icon,
.pull-refresh.is-ready .pull-refresh-icon {
  transition: none;
}

.pull-refresh.is-offline .pull-refresh-icon {
  color: var(--warning);
}

.pull-refresh.is-expired .pull-refresh-icon {
  color: var(--warning);
}

.pull-refresh.is-failed .pull-refresh-icon {
  color: var(--danger);
}

.pull-refresh-icon.is-spinning {
  animation: pull-refresh-spin 0.9s linear infinite;
  transition: none;
}

@keyframes pull-refresh-spin {
  to {
    transform: rotate(360deg);
  }
}

.header {
  margin-bottom: 16px;
}

.title-line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.avatar {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--brand-soft);
  color: var(--brand);
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}

.link {
  font-size: 13px;
  color: var(--brand);
}

.today-card {
  margin-bottom: 12px;
}

.today-list {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.loading {
  padding: 24px 0;
  text-align: center;
  font-size: 13px;
  color: var(--text-secondary);
}

.course-row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.course-time {
  flex: none;
  width: 88px;
  font-size: 12px;
  color: var(--brand);
  font-variant-numeric: tabular-nums;
  padding-top: 2px;
}

.course-main {
  flex: 1;
}

.course-name {
  font-size: 15px;
  font-weight: 500;
}

.section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.section-head .section-title {
  margin-bottom: 10px;
}

.sort-hint {
  font-size: 11px;
  color: var(--text-tertiary);
}

.grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  touch-action: pan-y;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}

.grid--dragging {
  touch-action: none;
}

.entry--dragging {
  opacity: 0.3;
}

.drag-ghost {
  position: fixed;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 14px 12px;
  border-radius: 16px;
  background: var(--card);
  box-shadow: 0 14px 34px rgba(15, 23, 42, 0.22);
  pointer-events: none;
  opacity: 0.97;
  transform: scale(1.04);
  transform-origin: center;
}

.entry {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 14px 12px;
  text-align: left;
}

.entry-icon {
  margin-bottom: 4px;
}

.entry-label {
  font-size: 14px;
  font-weight: 600;
}

.notice-card {
  margin-top: 16px;
}

.notice-row {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
  text-align: left;
}

.notice-row:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.notice-title {
  font-size: 14px;
  line-height: 1.45;
}

.message-title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.notice-updated {
  margin-top: 2px;
  margin-bottom: 4px;
}

.notice-error {
  margin-top: 8px;
  color: var(--danger);
}

.notice-empty {
  margin-top: 10px;
  color: var(--text-tertiary);
}
</style>
