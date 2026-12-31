import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from './auth'
import { useGradeAlertStore } from './gradeAlert'
import { usePortalAlertStore } from './portalAlert'
import { sessionVersion } from '../utils/sessionState'
import { useScheduleSettingsStore } from './scheduleSettings'
import {
  addScheduleChangeListener,
  applyScheduleChange,
  getScheduleChangeState,
  markAllChangesRead,
  maybeRequestChangeNotificationPermission,
  openScheduleChangeNotificationSettings,
  requestChangeNotificationPermission,
  resetCheckTimes,
  saveCheckTimes,
  scheduleChangeAvailable,
  setScheduleChangeEnabled,
  getCheckTimes
} from '../native/scheduleChangeBridge'

// 变更状态全部来自原生引擎；Web 端（无插件）保持空态，不影响课表等主流程。
export const useChangesStore = defineStore('changes', () => {
  const auth = useAuthStore()
  // 变更提醒里的节次时间与课表设置保持一致，改完设置重新对账即生效
  const scheduleSettings = useScheduleSettingsStore()
  const entries = ref([])
  const unread = ref(0)
  // 后台检查默认关闭，首次开启前会展示检查范围与数据存放说明
  const enabled = ref(false)
  const notificationsEnabled = ref(true)
  const checkTimes = ref({ morning: '07:10', noon: '12:50' })
  const loaded = ref(false)
  const applying = ref(false)
  const error = ref('')

  let listening = false
  let stopListening = null
  let accountRevision = 0

  // 入队时捕获归属，而非轮到执行时才读取新账号。显式清理也要失效同一会话下的读取。
  function captureAccount() {
    const studentId = String(auth.user?.id || '')
    const version = sessionVersion()
    const revision = accountRevision
    return {
      studentId,
      current: () =>
        version === sessionVersion() &&
        revision === accountRevision &&
        studentId === String(auth.user?.id || '')
    }
  }

  const bannerCount = computed(() => (enabled.value ? unread.value : 0))
  const bannerVisible = computed(() => bannerCount.value > 0)
  const badgeText = computed(() => (enabled.value ? unread.value : 0))
  const latest = computed(
    () =>
      entries.value.find((entry) => !entry.read && !entry.quiet && entry.type !== 'room') || null
  )

  function normalizeEntry(entry) {
    return {
      ...entry,
      quiet: Boolean(entry.quiet),
      read: Boolean(entry.read),
      notified: Boolean(entry.notified)
    }
  }

  function applyState(state) {
    if (!state) return
    error.value = ''
    if (Array.isArray(state.entries)) entries.value = state.entries.map(normalizeEntry)
    if (Number.isFinite(state.unread)) {
      unread.value = state.unread
    } else {
      unread.value = entries.value.filter(
        (entry) => !entry.read && !entry.quiet && entry.type !== 'room'
      ).length
    }
    if (typeof state.enabled === 'boolean') enabled.value = state.enabled
    if (typeof state.notificationsEnabled === 'boolean') {
      notificationsEnabled.value = state.notificationsEnabled
    }
    loaded.value = true
  }

  async function init() {
    error.value = ''
    if (!scheduleChangeAvailable()) {
      loaded.value = true
      return
    }
    const account = captureAccount()
    const state = await getScheduleChangeState(account.studentId)
    if (!account.current()) return
    if (!state) {
      // 原生桥失败：给出错误态，不能伪装成「最近 30 天没有变更」
      error.value = '变更记录加载失败'
      loaded.value = true
      return
    }
    applyState(state)
    const times = await getCheckTimes()
    if (!account.current()) return
    if (times && times.morning && times.noon) {
      checkTimes.value = { morning: times.morning, noon: times.noon }
    }
  }

  async function refresh() {
    if (!scheduleChangeAvailable()) return
    const account = captureAccount()
    const state = await getScheduleChangeState(account.studentId)
    if (account.current() && state) {
      applyState(state)
      error.value = ''
    }
  }

  /**
   * 实时课表到手后交给原生对账。离线快照、缺少学期信息或 Web 端直接跳过。
   * 用串行队列而不是「正在对账就丢弃」：冷启动/切前台两次 loadSchedule 交错时，
   * 后到的课表也必须进原生基线，否则下次对账会把已同步的课误判成新增/停课。
   */
  let applyQueue = Promise.resolve()

  function resetForAccount() {
    accountRevision++
    applyQueue = Promise.resolve()
    entries.value = []
    unread.value = 0
    enabled.value = false
    applying.value = false
    loaded.value = false
    error.value = ''
    useGradeAlertStore().resetForAccount()
    usePortalAlertStore().resetForAccount()
  }

  function applyFromSchedule(schedule) {
    if (!schedule || !schedule.rawPayload) return applyQueue
    if (schedule.offline) return applyQueue
    const term = schedule.term
    if (!term || !term.xnm || !term.xqm || !term.startDate) return applyQueue
    if (!scheduleChangeAvailable()) return applyQueue
    const account = captureAccount()
    if (!account.studentId) return applyQueue
    applyQueue = applyQueue
      .then(() => account.current() && runApply(schedule, account))
      .catch(() => {
        // 单次对账失败不阻断后续队列，下次实时课表到达仍会重试
      })
    return applyQueue
  }

  async function runApply(schedule, account) {
    const term = schedule.term
    applying.value = true
    try {
      const state = await applyScheduleChange({
        raw: schedule.rawPayload,
        studentId: account.studentId,
        term: {
          xnm: String(term.xnm),
          xqm: String(term.xqm),
          startDate: String(term.startDate)
        },
        sectionTimes: scheduleSettings.times
      })
      if (!account.current()) return
      applyState(state)
      if (state) {
        // 首次成功对账后申请一次；是否真正弹框由原生判断（前台 / 未问过 / 未授权）
        maybeRequestChangeNotificationPermission().then((result) => {
          if (account.current() && result?.asked) refresh()
        })
      }
    } finally {
      if (account.current()) applying.value = false
    }
  }

  async function markAllRead() {
    if (!scheduleChangeAvailable()) {
      entries.value = entries.value.map((entry) => ({ ...entry, read: true }))
      unread.value = 0
      return
    }
    const account = captureAccount()
    const state = await markAllChangesRead(account.studentId)
    if (account.current()) applyState(state)
  }

  async function setEnabled(value) {
    const next = Boolean(value)
    if (!scheduleChangeAvailable()) {
      enabled.value = next
      if (!next) unread.value = 0
      return
    }
    const account = captureAccount()
    const state = await setScheduleChangeEnabled(next, account.studentId)
    if (!account.current() || state?.enabled !== next)
      throw new Error('课表变更提醒设置失败，请重试')
    applyState(state)
  }

  async function requestNotificationPermission() {
    if (!scheduleChangeAvailable()) return false
    const result = await requestChangeNotificationPermission()
    if (result && typeof result.granted === 'boolean') {
      notificationsEnabled.value = result.granted
    }
    return notificationsEnabled.value
  }

  function openNotificationSettings() {
    if (!scheduleChangeAvailable()) return
    openScheduleChangeNotificationSettings()
  }

  // 检查时间由课表变更、成绩提醒等后台任务共用；Web 端只保存页面状态
  async function updateCheckTimes(morning, noon) {
    if (!scheduleChangeAvailable()) {
      checkTimes.value = { morning, noon }
      return checkTimes.value
    }
    const result = await saveCheckTimes(morning, noon)
    if (result?.morning !== morning || result?.noon !== noon) {
      throw new Error('检查时间设置失败，请重试')
    }
    checkTimes.value = { morning, noon }
    return checkTimes.value
  }

  async function restoreDefaultCheckTimes() {
    if (!scheduleChangeAvailable()) {
      checkTimes.value = { morning: '07:10', noon: '12:50' }
      return checkTimes.value
    }
    const result = await resetCheckTimes()
    if (result?.morning !== '07:10' || result?.noon !== '12:50') {
      throw new Error('恢复默认失败，请重试')
    }
    checkTimes.value = { morning: result.morning, noon: result.noon }
    return checkTimes.value
  }

  // 后台检查在 App 前台触发时，原生会发 changed 事件；这里刷新一次提醒条
  function listen() {
    if (listening || !scheduleChangeAvailable()) return
    listening = true
    stopListening = addScheduleChangeListener(() => {
      refresh()
    })
  }

  function dispose() {
    if (stopListening) stopListening()
    stopListening = null
    listening = false
  }

  return {
    entries,
    unread,
    enabled,
    notificationsEnabled,
    checkTimes,
    loaded,
    applying,
    error,
    bannerCount,
    bannerVisible,
    badgeText,
    latest,
    resetForAccount,
    init,
    refresh,
    applyFromSchedule,
    markAllRead,
    setEnabled,
    requestNotificationPermission,
    openNotificationSettings,
    updateCheckTimes,
    restoreDefaultCheckTimes,
    listen,
    dispose
  }
})
