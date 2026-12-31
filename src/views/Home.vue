<template>
  <div
    class="page page--tab"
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

    <header class="row header" :class="{ 'senren-hero': isSenren }">
      <template v-if="isSenren">
        <div class="senren-hero-bg" aria-hidden="true"></div>
        <div class="senren-hero-shade" aria-hidden="true"></div>
        <div class="senren-hero-frame" aria-hidden="true">
          <i class="senren-tick senren-tick--tl"></i>
          <i class="senren-tick senren-tick--tr"></i>
          <i class="senren-tick senren-tick--bl"></i>
          <i class="senren-tick senren-tick--br"></i>
        </div>
        <div class="senren-petals" aria-hidden="true"><i v-for="n in 3" :key="n"></i></div>
        <img
          class="senren-character"
          :src="currentCharacter.src"
          :alt="`${currentCharacter.name}立绘`"
          role="button"
          tabindex="0"
          :aria-label="`与${currentCharacter.name}互动`"
          @click="onSenrenCharacter"
          @keydown.enter.prevent="onSenrenCharacter"
          @keydown.space.prevent="onSenrenCharacter"
        />
      </template>

      <div class="header-main">
        <p
          class="tiny greeting-line"
          :class="{ 'is-interactive': isSenren }"
          :role="isSenren ? 'button' : undefined"
          :tabindex="isSenren ? 0 : undefined"
          @click="onSenrenGreeting"
          @keydown.enter.prevent="onSenrenGreeting"
          @keydown.space.prevent="onSenrenGreeting"
        >
          <span>{{ greetingText }}</span>
          <span v-if="isSenren">，ご主人様</span>
          <span v-else>，{{ auth.user?.name || '同学' }}</span>
        </p>
        <div class="title-line">
          <h1 class="page-title">
            教务助手<span v-if="isSenren" class="senren-title-seal">千</span>
          </h1>
          <span v-if="scheduleCacheLabel" class="pill pill--warning">
            {{ scheduleCacheLabel }}
          </span>
        </div>
        <template v-if="isSenren">
          <p class="tiny term-line">
            <span class="term-label">{{ senrenTermLabel }}</span>
            <span class="term-week">{{ weekNumberLabel }}</span>
          </p>
          <p class="tiny term-date">{{ dateWeekdayLabel }}</p>
        </template>
        <template v-else>
          <p v-if="currentTerm?.label" class="tiny header-term">{{ currentTerm.label }}</p>
          <p class="tiny header-date">{{ weekLabel }}</p>
        </template>
      </div>

      <router-link v-if="!isSenren" to="/profile" class="avatar" aria-label="个人中心">{{
        avatarText
      }}</router-link>

      <span v-if="isSenren" class="senren-ciallo">ご主人様</span>
      <div
        v-if="isSenren"
        class="senren-speech"
        :class="{ show: senrenSpeechVisible }"
        role="status"
        aria-live="polite"
      >
        {{ senrenSpeech }}
      </div>
    </header>

    <div v-if="isSenren" class="senren-festival" aria-hidden="true">
      <span class="senren-divider-line"></span>
      <span class="senren-lantern"><i></i></span>
      <svg class="senren-furin" viewBox="0 0 28 52">
        <path
          d="M8 10a6 6 0 0 1 12 0v8a6 6 0 0 1-12 0z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.3"
        />
        <path d="M14 24v10" fill="none" stroke="currentColor" stroke-width="1.1" />
        <path d="M11 34h6l-1 10h-4z" fill="var(--card)" stroke="currentColor" stroke-width="1.1" />
        <circle cx="14" cy="27" r="1.4" fill="currentColor" />
      </svg>
      <svg class="senren-flower" viewBox="0 0 80 80">
        <g fill="currentColor">
          <circle cx="25" cy="25" r="7" />
          <circle cx="36" cy="22" r="7" />
          <circle cx="25" cy="36" r="7" />
          <circle cx="36" cy="36" r="7" />
          <circle cx="31" cy="29" r="6" />
          <circle cx="58" cy="44" r="6" />
          <circle cx="67" cy="41" r="6" />
          <circle cx="58" cy="54" r="6" />
          <circle cx="67" cy="54" r="6" />
          <circle cx="62" cy="48" r="5" />
        </g>
        <g fill="var(--warning)">
          <circle cx="31" cy="29" r="2.2" />
          <circle cx="62" cy="48" r="2.2" />
        </g>
      </svg>
    </div>

    <section class="card today-card">
      <div class="row">
        <h2 class="card-title">今日课程</h2>
        <router-link to="/schedule" class="link">查看课表</router-link>
      </div>
      <div v-if="scheduleLoading && !schedule" class="loading">
        <SkeletonList :rows="2" label="正在加载今日课程…" />
      </div>
      <div v-else-if="todayCourses.length" class="today-list stagger">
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
        compact
        icon="calendar"
        :title="errors.schedule ? '课表加载失败' : '课表暂无课程'"
        :description="errors.schedule || '课表同步后会显示在这里。'"
        :action-label="errors.schedule ? '重试' : ''"
        @action="retrySchedule"
      />
      <EmptyState
        v-else
        compact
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
      class="grid stagger"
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
        <span class="entry-icon" :style="{ color: entryColor(entry) }">
          <AppIcon :name="isSenren ? entry.senrenIcon : entry.icon" />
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
      <div v-if="messagesLoading && !messages" class="loading">
        <SkeletonList :rows="3" label="正在加载消息…" />
      </div>
      <template v-else>
        <div class="stagger">
          <button
            v-for="msg in latestMessages"
            :key="msg.id"
            class="notice-row"
            @click="openMessage(msg.id)"
          >
            <span class="notice-title message-title">{{ msg.title }}</span>
            <span class="tiny">{{ formatShortTime(msg.time) }}</span>
          </button>
        </div>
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
      <div v-if="portalNoticesLoading && !portalNotices" class="loading">
        <SkeletonList :rows="3" label="正在加载通知…" />
      </div>
      <template v-else>
        <div class="stagger">
          <button
            v-for="notice in latestNotices"
            :key="notice.id"
            class="notice-row"
            @click="go(`/notices/${notice.id}`)"
          >
            <span class="notice-title">{{ notice.title }}</span>
            <span class="tiny">{{ formatListDate(notice.date) }}</span>
          </button>
        </div>
        <p v-if="!latestNotices.length && !noticesError" class="tiny notice-empty">暂无通知</p>
        <p v-if="noticesError" class="tiny notice-error">{{ noticesError }}</p>
      </template>
    </section>

    <Teleport to="body">
      <div v-if="drag.active && dragEntry" class="drag-ghost" :style="ghostStyle">
        <span class="entry-icon" :style="{ color: entryColor(dragEntry) }">
          <AppIcon :name="isSenren ? dragEntry.senrenIcon : dragEntry.icon" />
        </span>
        <span class="entry-label">{{ dragEntry.label }}</span>
        <span class="tiny">{{ dragEntry.desc }}</span>
      </div>
    </Teleport>

    <transition name="modal">
      <WelcomeTip v-if="showWelcomeTip" @close="showWelcomeTip = false" />
    </transition>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useAcademicStore } from '../stores/academic'
import { useScheduleSettingsStore } from '../stores/scheduleSettings'
import { useUiStore } from '../stores/ui'
import { playCharacterVoice, playGreetingVoice } from '../senren/audio'
import { SENREN_LINES } from '../senren/lines'
import { SENREN_CHARACTERS } from '../senren/characters'
import {
  formatDate,
  formatDateTime,
  formatListDate,
  formatShortTime,
  getWeekNumber,
  getWeekday,
  greeting,
  sectionRange,
  sessionsInWeek
} from '../utils/date'
import { mergeEntryOrder, movePath } from '../utils/entryOrder'
import { isWelcomeTipSeen, markWelcomeTipSeen } from '../utils/welcomeTip'
import { usePullRefresh } from '../composables/usePullRefresh'
import { useCacheOfflineLabel } from '../composables/useCacheOfflineLabel'
import AppIcon from '../components/AppIcon.vue'
import EmptyState from '../components/EmptyState.vue'
import ChangeBanner from '../components/ChangeBanner.vue'
import WelcomeTip from '../components/WelcomeTip.vue'
import SkeletonList from '../components/SkeletonList.vue'

const auth = useAuthStore()
const academic = useAcademicStore()
const scheduleSettings = useScheduleSettingsStore()
const ui = useUiStore()
const router = useRouter()
const isSenren = computed(() => ui.effectiveSkin === 'senren')

function entryColor(entry) {
  if (!isSenren.value) return entry.color
  return ui.effectiveTheme === 'dark' ? entry.senrenColorDark : entry.senrenColor
}
const currentCharacter = computed(
  () => SENREN_CHARACTERS.find((item) => item.key === ui.senrenCharacter) || SENREN_CHARACTERS[0]
)
const showWelcomeTip = ref(false)
const senrenSpeech = ref('')
const senrenSpeechVisible = ref(false)
let senrenSpeechTimer = null
let senrenLineIndex = 0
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
const scheduleCacheLabel = computed(() => {
  if (!isOffline.value && !schedule.value?.isSnapshot) return ''
  const source = isOffline.value ? '课表离线缓存' : '本机缓存'
  const at = schedule.value?.fetchedAt
  return at ? `${source} · ${formatDateTime(at)}` : source
})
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

function senrenGreeting(hour) {
  if (hour >= 5 && hour < 11) return '早上好'
  if (hour >= 11 && hour < 14) return '中午好'
  if (hour >= 14 && hour < 18) return '下午好'
  return '晚上好'
}

const greetingText = computed(() =>
  isSenren.value ? senrenGreeting(now.value.getHours()) : greeting(now.value.getHours())
)
// 彩蛋头部空间有限：只保留学年，周次纸签和日期保持完整；完整学期名在课表页展示
const senrenTermLabel = computed(() => {
  const label = currentTerm.value?.label || ''
  return label.match(/\d{4}-\d{4}/)?.[0] || label
})
const weekday = computed(() => getWeekday(now.value))

const ORDER_KEY = 'jiaowu.home.entryOrder.v1'

const baseEntries = [
  {
    path: '/notices',
    label: '通知',
    desc: '教务公告',
    icon: 'notice',
    senrenIcon: 'entry-furin',
    color: 'var(--entry-notice)',
    senrenColor: '#2e4a6b',
    senrenColorDark: '#8fb3d9'
  },
  {
    path: '/messages',
    label: '消息',
    desc: '教务消息',
    icon: 'message',
    senrenIcon: 'entry-letter',
    color: 'var(--entry-message)',
    senrenColor: '#2f6f6b',
    senrenColorDark: '#6fb8b2'
  },
  {
    path: '/courses',
    label: '选课',
    desc: '课程选择',
    icon: 'select',
    senrenIcon: 'entry-book',
    color: 'var(--entry-select)',
    senrenColor: '#b8912f',
    senrenColorDark: '#e5c15a'
  },
  {
    path: '/evaluation',
    label: '评教',
    desc: '教学评价',
    icon: 'evaluate',
    senrenIcon: 'entry-sakura',
    color: 'var(--entry-evaluate)',
    senrenColor: '#7468a8',
    senrenColorDark: '#a99be0'
  },
  {
    path: '/calendar',
    label: '校历',
    desc: '学期安排',
    icon: 'calendar',
    senrenIcon: 'entry-techo',
    color: 'var(--entry-calendar)',
    senrenColor: '#5f7f53',
    senrenColorDark: '#8fb08a'
  },
  {
    path: '/guide',
    label: '办事指南',
    desc: '流程说明',
    icon: 'guide',
    senrenIcon: 'entry-fan',
    color: 'var(--entry-guide)',
    senrenColor: '#7a4b63',
    senrenColorDark: '#c98aa8'
  }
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

// 键盘/读屏替代方案：Alt + 方向键调整快捷入口顺序。
// 列数按实际布局读取（手机 3 列、宽屏 6 列），否则宽屏下上下移动会错位。
function entryColumns() {
  const grid = document.querySelector('.grid')
  const columns = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0
  return columns > 0 ? columns : 3
}

function onEntryKeydown(event, entry) {
  if (!event.altKey) return
  const columns = entryColumns()
  const step = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -columns,
    ArrowDown: columns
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

function nextSenrenLine() {
  const line = SENREN_LINES[senrenLineIndex % SENREN_LINES.length]
  senrenLineIndex += 1
  return line
}

function showSenrenSpeech(line) {
  if (!line) return
  senrenSpeech.value = line
  senrenSpeechVisible.value = true
  if (senrenSpeechTimer) clearTimeout(senrenSpeechTimer)
  senrenSpeechTimer = setTimeout(() => {
    senrenSpeechVisible.value = false
  }, 2400)
}

function onSenrenGreeting() {
  if (!isSenren.value) return
  showSenrenSpeech(nextSenrenLine())
  playGreetingVoice()
}

function onSenrenCharacter() {
  if (!isSenren.value) return
  showSenrenSpeech(nextSenrenLine())
  playCharacterVoice()
}

const week = computed(() => getWeekNumber(currentTerm.value?.startDate, now.value))

const weekLabel = computed(() => {
  const date = formatDate(now.value)
  return `${date} 周${['一', '二', '三', '四', '五', '六', '日'][weekday.value - 1]} · 第 ${week.value} 周`
})
const weekNumberLabel = computed(() => `第 ${week.value} 周`)
const dateWeekdayLabel = computed(
  () =>
    `${formatDate(now.value)} 周${['一', '二', '三', '四', '五', '六', '日'][weekday.value - 1]}`
)

const todayCourses = computed(() => {
  return sessionsInWeek(schedule.value?.sessions, week.value)
    .filter((item) => item.weekday === weekday.value)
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

function retrySchedule() {
  academic.loadSchedule(academic.currentTerm, { force: true })
}

async function refreshCurrentSchedule() {
  await academic.loadTerms({ force: true })
  if (academic.currentTerm) await academic.loadSchedule(academic.currentTerm, { force: true })
}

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
    // 课表必须等实际学期确定，消息和通知不必等。
    await Promise.all([
      refreshCurrentSchedule(),
      academic.loadPortalNotices({ force: true }),
      academic.loadMessages('unread', { force: true })
    ])
    const failed = Boolean(
      errors.value.terms ||
      errors.value.schedule ||
      errors.value.portalNotices ||
      errors.value.messages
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
  if (senrenSpeechTimer) clearTimeout(senrenSpeechTimer)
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
  z-index: var(--z-banner);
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

/* 学期与日期分行排版：避免日期（12 月 5 日）在窄屏被拆成两行。
   两行不再同字号同颜色：学期是「上下文」，日期+周次是「此刻」。 */
/* 系统字体放大到 150% 时不再截断：宁可折两行，也要把「第几周」读完 */
.header-term,
.header-date {
  overflow: hidden;
  white-space: normal;
  overflow-wrap: anywhere;
}

.header-term {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.header-term {
  font-size: var(--font-caption-size);
  line-height: var(--font-caption-line);
  color: var(--text-secondary);
  letter-spacing: 0.01em;
}

.header-date {
  font-size: var(--font-footnote-size);
  line-height: var(--font-footnote-line);
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.greeting-line.is-interactive {
  cursor: pointer;
}

[data-skin='senren'] .senren-hero {
  position: relative;
  align-items: flex-start;
  min-height: 220px;
  margin: 0 -16px 10px;
  padding: 18px 16px 16px;
  overflow: hidden;
  border-bottom: 0;
  border-radius: 0 0 22px 22px;
}

[data-skin='senren'] .senren-hero .term-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 6px;
  margin-top: 4px;
  font-size: 11px;
  line-height: 1.45;
}

/* 学期名不再被「第 N 周」挤成只剩年份：给足基础宽度，必要时换到第二行 */
[data-skin='senren'] .senren-hero .term-label {
  flex: 1 1 96px;
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
}

[data-skin='senren'] .senren-hero .term-week {
  flex: none;
  white-space: nowrap;
}

.term-week {
  padding: 1px 7px;
  border: 1px dashed var(--senren-gold-line);
  border-radius: 4px;
  background: var(--card);
  color: var(--brand);
  font-family: var(--senren-serif);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.5px;
}

.term-date {
  margin-top: 1px;
}

[data-skin='senren'] .senren-hero .tiny {
  color: var(--text-secondary);
}

.senren-hero-bg,
.senren-hero-shade,
.senren-petals {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.senren-hero-bg {
  z-index: 0;
  background-image: url('../assets/senren/shrine.jpg');
  background-size: cover;
  background-position: center 38%;
  /* 素材自带约 22px 白色画框边，放大背景层让白边移出 hero 裁剪区域 */
  transform: scale(1.06);
  transform-origin: center;
}

[data-skin='senren'][data-theme='dark'] .senren-hero-bg {
  background-image: url('../assets/senren/night.jpg');
  background-position: center 45%;
}

.senren-hero-shade {
  z-index: 1;
  background:
    linear-gradient(to bottom, transparent 70%, var(--bg) 100%),
    radial-gradient(
      120% 150% at 0% 42%,
      var(--senren-shade-strong) 0%,
      var(--senren-shade-mid) 34%,
      var(--senren-shade-soft) 58%,
      var(--senren-shade-faint) 78%,
      transparent 100%
    );
}

.senren-hero-frame {
  position: absolute;
  inset: 10px;
  z-index: 1;
  border: 1px solid var(--senren-gold-line);
  border-radius: 16px;
  pointer-events: none;
}

.senren-tick {
  position: absolute;
  width: 11px;
  height: 11px;
  border-color: var(--senren-gold);
  border-style: solid;
}

.senren-tick--tl {
  left: -1px;
  top: -1px;
  border-width: 1px 0 0 1px;
  border-top-left-radius: 4px;
}

.senren-tick--tr {
  right: -1px;
  top: -1px;
  border-width: 1px 1px 0 0;
  border-top-right-radius: 4px;
}

.senren-tick--bl {
  left: -1px;
  bottom: -1px;
  border-width: 0 0 1px 1px;
  border-bottom-left-radius: 4px;
}

.senren-tick--br {
  right: -1px;
  bottom: -1px;
  border-width: 0 1px 1px 0;
  border-bottom-right-radius: 4px;
}

.header-main {
  position: relative;
  z-index: 3;
  max-width: 185px;
}

[data-skin='senren'] .senren-hero .header-main {
  max-width: 195px;
}

.senren-character {
  position: absolute;
  right: 12px;
  bottom: 0;
  z-index: 2;
  width: 146px;
  height: 214px;
  object-fit: cover;
  object-position: top center;
  filter: drop-shadow(0 8px 14px rgba(20, 12, 8, 0.24));
  -webkit-mask-image: linear-gradient(to bottom, #000 70%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 70%, transparent 100%);
  cursor: pointer;
}

[data-skin='senren'][data-theme='dark'] .senren-character {
  filter: drop-shadow(0 0 10px rgba(229, 193, 90, 0.18)) drop-shadow(0 8px 14px rgba(0, 0, 0, 0.45));
}

.senren-ciallo {
  position: absolute;
  left: 68px;
  bottom: 16px;
  z-index: 3;
  padding: 4px 8px;
  border: 1px solid var(--brand);
  border-radius: 999px;
  background: var(--card);
  color: var(--brand);
  font-family: var(--senren-serif);
  font-size: 10px;
  font-weight: 600;
  transform: rotate(-3deg);
  box-shadow: var(--shadow);
}

.senren-speech {
  position: absolute;
  right: 112px;
  bottom: 54px;
  z-index: 4;
  max-width: 132px;
  padding: 6px 9px;
  border: 1px solid var(--senren-gold-line);
  border-radius: 12px;
  background: var(--card);
  color: var(--text);
  font-family: var(--senren-serif);
  font-size: 10px;
  line-height: 1.45;
  box-shadow: var(--shadow);
  opacity: 0;
  transform: translateY(4px) scale(0.96);
  transition:
    opacity 0.18s,
    transform 0.18s;
  pointer-events: none;
}

.senren-speech.show {
  opacity: 1;
  transform: translateY(0) scale(1);
}

.senren-speech::after {
  content: '';
  position: absolute;
  right: -5px;
  bottom: 8px;
  width: 7px;
  height: 7px;
  background: var(--card);
  border-right: 1px solid var(--senren-gold-line);
  border-bottom: 1px solid var(--senren-gold-line);
  transform: rotate(-45deg);
}

.senren-title-seal {
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  margin-left: 6px;
  border-radius: 3px;
  background: linear-gradient(135deg, #c04a38, var(--brand));
  color: #fff8ec;
  font-family: var(--senren-serif);
  font-size: 11px;
  line-height: 1;
  vertical-align: middle;
  box-shadow: 0 2px 0 rgba(0, 0, 0, 0.12);
}

.senren-petals {
  z-index: 2;
  overflow: hidden;
}

.senren-petals i {
  position: absolute;
  display: block;
  width: 7px;
  height: 5px;
  border-radius: 60% 0 60% 0;
  background: var(--senren-hydrangea);
  opacity: 0;
  animation: senren-petal-fall 9s linear infinite;
}

.senren-petals i:nth-child(odd) {
  background: var(--brand);
}

.senren-petals i:nth-child(1) {
  left: 16%;
  top: -8px;
}

.senren-petals i:nth-child(2) {
  left: 44%;
  top: -16px;
  width: 6px;
  height: 4px;
  animation-delay: 2.4s;
  animation-duration: 11s;
}

.senren-petals i:nth-child(3) {
  left: 72%;
  top: -6px;
  width: 8px;
  height: 5px;
  animation-delay: 4.6s;
  animation-duration: 10s;
}

.senren-festival {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 34px;
  margin: 0 4px 6px;
  padding: 0 8px;
}

.senren-divider-line {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent,
    var(--senren-gold-line) 18%,
    var(--senren-gold) 50%,
    var(--senren-gold-line) 82%,
    transparent
  );
}

.senren-divider-line::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 5px;
  height: 5px;
  background: var(--senren-gold);
  transform: translate(-50%, -50%) rotate(45deg);
}

.senren-lantern {
  position: relative;
  z-index: 1;
  width: 16px;
  height: 21px;
  border-top: 2px solid var(--senren-gold);
  border-bottom: 2px solid var(--senren-gold);
  border-radius: 8px / 5px;
  background: var(--brand);
  box-shadow: 0 0 8px var(--brand-soft);
  transform-origin: top center;
  animation: senren-lantern-sway 4.6s ease-in-out infinite;
}

.senren-lantern::before {
  content: '';
  position: absolute;
  left: 50%;
  top: -10px;
  width: 1px;
  height: 10px;
  background: var(--border);
}

.senren-lantern::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: repeating-linear-gradient(0deg, transparent 0 4px, rgba(229, 193, 90, 0.45) 4px 5px);
}

.senren-lantern i {
  position: absolute;
  left: 50%;
  bottom: -5px;
  width: 9px;
  height: 3px;
  border-radius: 2px;
  background: var(--senren-gold);
  transform: translateX(-50%);
}

.senren-furin {
  position: relative;
  z-index: 1;
  width: 22px;
  height: 40px;
  color: var(--senren-indigo);
  transform-origin: top center;
  animation: senren-furin-sway 5.4s ease-in-out infinite;
}

.senren-flower {
  position: relative;
  z-index: 1;
  width: 28px;
  height: 28px;
  color: var(--senren-hydrangea);
  opacity: 0.75;
}

@keyframes senren-petal-fall {
  0% {
    transform: translate3d(0, -12px, 0) rotate(0deg);
    opacity: 0;
  }
  12% {
    opacity: 0.55;
  }
  100% {
    transform: translate3d(18px, 238px, 0) rotate(210deg);
    opacity: 0;
  }
}

@keyframes senren-lantern-sway {
  0%,
  100% {
    transform: rotate(-2deg);
  }
  50% {
    transform: rotate(2deg);
  }
}

@keyframes senren-furin-sway {
  0%,
  100% {
    transform: rotate(-2.5deg);
  }
  50% {
    transform: rotate(2.5deg);
  }
}

@media (max-width: 380px) {
  .senren-character {
    width: 125px;
    height: 205px;
  }

  [data-skin='senren'] .senren-hero .header-main {
    max-width: 185px;
  }

  .senren-ciallo {
    left: 52px;
  }

  .senren-speech {
    right: 96px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .senren-petals {
    display: none;
  }

  .senren-lantern,
  .senren-furin {
    animation: none;
  }
}

.title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.avatar {
  width: 44px;
  height: 44px;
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

/* 今日课程是首页主卡：品牌色细描边 + 标题前 3px 色条，
   让「今天上什么课」在 6 个区块里第一眼被看见，其余卡片回到中性白。 */
.today-card {
  margin-bottom: 14px;
  border-color: var(--brand-200);
  box-shadow:
    0 1px 2px rgba(16, 24, 40, 0.05),
    0 6px 18px var(--brand-soft);
}

.today-card .card-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.today-card .card-title::before {
  content: '';
  flex: none;
  width: 3px;
  height: 14px;
  border-radius: 2px;
  background: var(--brand);
}

[data-theme='dark'] .today-card {
  border-color: var(--brand-ring);
  box-shadow: var(--shadow);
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
  /* 时间不折行、宽度随内容走：大字体下「08:20-11:30」不会断成两截，
     代价是课程名列变窄，可接受（课名本来就会换行） */
  width: auto;
  min-width: 88px;
  padding-right: 10px;
  white-space: nowrap;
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

/* 宽屏（平板、横屏、桌面预览）：六个入口排成一行，避免 3 列被拉成 220px 宽的空块 */
@media (min-width: 600px) {
  .grid {
    grid-template-columns: repeat(6, 1fr);
  }

  .entry {
    padding: 12px 10px;
  }
}

.grid--dragging {
  touch-action: none;
}

.entry--dragging {
  opacity: 0.3;
}

.entry--dragging:active {
  transform: none;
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
  position: relative;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  margin-bottom: 7px;
  border-radius: 9px;
  background: color-mix(in srgb, currentColor 10%, transparent);
}

[data-theme='dark'] .entry-icon {
  background: color-mix(in srgb, currentColor 16%, transparent);
}

[data-skin='senren'] .entry-icon {
  position: relative;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  margin-bottom: 7px;
  border: 1px solid var(--senren-gold-line);
  border-radius: 50%;
  background: rgba(255, 253, 247, 0.55);
}

[data-skin='senren'][data-theme='dark'] .entry-icon {
  background: rgba(255, 255, 255, 0.06);
}

[data-skin='senren'] .entry-icon::after {
  content: '';
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: var(--senren-gold);
  transform: rotate(45deg);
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
  min-height: 44px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
  border-radius: 8px;
  text-align: left;
  transition: background-color var(--dur-fast) var(--ease-standard);
}

.notice-row:active {
  background: var(--card-muted);
}

.notice-row:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.notice-title {
  font-size: var(--font-body-size);
  line-height: 1.45;
  color: var(--text);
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
