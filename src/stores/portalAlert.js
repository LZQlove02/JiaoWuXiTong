import { ref } from 'vue'
import { defineStore } from 'pinia'
import { sessionVersion } from '../utils/sessionState'
import {
  getPortalAlertState,
  scheduleChangeAvailable,
  setPortalAlertEnabled
} from '../native/scheduleChangeBridge'

/**
 * 新通知 / 新消息提醒开关。后台检查、ID 基线与通知都在原生侧完成；
 * 这里只负责设置页展示与开关同步。默认关闭，首次开启静默建立基线。
 */
export const usePortalAlertStore = defineStore('portalAlert', () => {
  const noticesEnabled = ref(false)
  const messagesEnabled = ref(false)
  const notificationsEnabled = ref(true)
  const loaded = ref(false)
  let accountRevision = 0

  function resetForAccount() {
    accountRevision++
    noticesEnabled.value = false
    messagesEnabled.value = false
    loaded.value = false
  }

  function applyState(state) {
    if (!state) return
    if (typeof state.noticesEnabled === 'boolean') noticesEnabled.value = state.noticesEnabled
    if (typeof state.messagesEnabled === 'boolean') messagesEnabled.value = state.messagesEnabled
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
    const state = await getPortalAlertState()
    if (version !== sessionVersion() || revision !== accountRevision) return
    if (state) applyState(state)
    else loaded.value = true
  }

  async function setEnabled(kind, value) {
    const next = Boolean(value)
    if (kind !== 'notices' && kind !== 'messages') return
    if (!scheduleChangeAvailable()) {
      if (kind === 'notices') noticesEnabled.value = next
      else messagesEnabled.value = next
      return
    }
    const version = sessionVersion()
    const revision = accountRevision
    const state = await setPortalAlertEnabled(
      kind === 'notices' ? next : null,
      kind === 'messages' ? next : null
    )
    if (
      version !== sessionVersion() ||
      revision !== accountRevision ||
      state?.[`${kind}Enabled`] !== next
    )
      throw new Error('提醒设置失败，请重试')
    applyState(state)
  }

  return {
    noticesEnabled,
    messagesEnabled,
    notificationsEnabled,
    loaded,
    resetForAccount,
    init,
    setEnabled
  }
})
