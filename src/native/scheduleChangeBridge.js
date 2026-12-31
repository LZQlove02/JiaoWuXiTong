import { Capacitor, registerPlugin } from '@capacitor/core'

// 原生侧实现见 android/app/src/main/java/com/lzqlove/jiaowu/change/ScheduleChangeBridge.java
export const ScheduleChange = registerPlugin('ScheduleChange')

export function scheduleChangeAvailable() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

async function call(method, options) {
  if (!scheduleChangeAvailable()) return null
  try {
    return await ScheduleChange[method](options)
  } catch (error) {
    // 变更提醒失败不能影响课表主流程，只记录
    console.warn(`[change] ScheduleChange.${method} 调用失败`, error)
    return null
  }
}

export function applyScheduleChange(options) {
  return call('applySchedule', options)
}

export function getScheduleChangeState(studentId) {
  return call('getState', { studentId })
}

export function markAllChangesRead(studentId) {
  return call('markAllRead', { studentId })
}

export async function setScheduleChangeEnabled(enabled, studentId) {
  if (!scheduleChangeAvailable()) throw new Error('原生提醒设置不可用')
  return ScheduleChange.setEnabled({ enabled, studentId })
}

export function requestChangeNotificationPermission() {
  return call('requestNotificationPermission')
}

// 首次成功对账后调用；原生只在需要时真正弹一次系统权限框
export function maybeRequestChangeNotificationPermission() {
  return call('maybeRequestNotificationPermission')
}

export function openScheduleChangeNotificationSettings() {
  return call('openNotificationSettings')
}

export function getCheckTimes() {
  return call('getCheckTimes')
}

export function getGradeAlertState() {
  return call('getGradeAlertState')
}

export function getPortalAlertState() {
  return call('getPortalAlertState')
}

export async function setPortalAlertEnabled(notices, messages) {
  if (!scheduleChangeAvailable()) {
    throw new Error('原生提醒设置不可用')
  }
  const options = {}
  if (typeof notices === 'boolean') options.notices = notices
  if (typeof messages === 'boolean') options.messages = messages
  return ScheduleChange.setPortalAlertEnabled(options)
}

export async function setGradeAlertEnabled(enabled) {
  if (!scheduleChangeAvailable()) {
    throw new Error('原生提醒设置不可用')
  }
  return ScheduleChange.setGradeAlertEnabled({ enabled })
}

// 时间写入失败需要让设置页给出明确提示，因此这里不吞异常
export async function saveCheckTimes(morning, noon) {
  if (!scheduleChangeAvailable()) {
    throw new Error('原生提醒设置不可用')
  }
  return ScheduleChange.setCheckTimes({ morning, noon })
}

export async function resetCheckTimes() {
  if (!scheduleChangeAvailable()) {
    throw new Error('原生提醒设置不可用')
  }
  return ScheduleChange.resetCheckTimes()
}

// 退出登录：清掉基线与变更历史，避免下一个账号看到上一个人的课表信息
export async function clearScheduleChange() {
  if (!scheduleChangeAvailable()) return true
  const result = await ScheduleChange.clear()
  if (result?.cleared !== true) throw new Error('提醒数据清理失败')
  return true
}

export function addScheduleChangeListener(handler) {
  if (!scheduleChangeAvailable()) return () => {}
  const pending = ScheduleChange.addListener('changed', handler)
  return () => {
    pending.then((listener) => listener.remove()).catch(() => {})
  }
}
