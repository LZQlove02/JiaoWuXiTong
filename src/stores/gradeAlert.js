import { ref } from 'vue'
import { defineStore } from 'pinia'
import { sessionVersion } from '../utils/sessionState'
import {
  getGradeAlertState,
  scheduleChangeAvailable,
  setGradeAlertEnabled
} from '../native/scheduleChangeBridge'

/**
 * 成绩提醒开关状态。真正的成绩检查、基线比较与通知都在原生后台完成；
 * 这里只负责设置页展示与开关同步。
 */
export const useGradeAlertStore = defineStore('gradeAlert', () => {
  // 后台检查默认关闭，开启前由设置页说明检查范围与数据存放
  const enabled = ref(false)
  const notificationsEnabled = ref(true)
  const loaded = ref(false)
  let accountRevision = 0

  function resetForAccount() {
    accountRevision++
    enabled.value = false
    loaded.value = false
  }

  function applyState(state) {
    if (!state) return
    if (typeof state.enabled === 'boolean') enabled.value = state.enabled
    if (typeof state.notificationsEnabled === 'boolean') {
      notificationsEnabled.value = state.notificationsEnabled
    }
    loaded.value = true
  }

  async function init() {
    if (!scheduleChangeAvailable()) {
      loaded.value = true
      return
    }
    const version = sessionVersion()
    const revision = accountRevision
    const state = await getGradeAlertState()
    if (version !== sessionVersion() || revision !== accountRevision) return
    if (state) applyState(state)
    else loaded.value = true
  }

  async function setEnabled(value) {
    const next = Boolean(value)
    if (!scheduleChangeAvailable()) {
      enabled.value = next
      return
    }
    const version = sessionVersion()
    const revision = accountRevision
    const state = await setGradeAlertEnabled(next)
    if (version !== sessionVersion() || revision !== accountRevision || state?.enabled !== next)
      throw new Error('成绩提醒设置失败，请重试')
    applyState(state)
  }

  return {
    enabled,
    notificationsEnabled,
    loaded,
    resetForAccount,
    init,
    setEnabled
  }
})
