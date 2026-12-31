import { Capacitor, registerPlugin } from '@capacitor/core'

// 原生侧实现见 android/app/src/main/java/com/lzqlove/jiaowu/WidgetBridgePlugin.java
export const WidgetBridge = registerPlugin('WidgetBridge')

// 只有 Android 原生层有这个插件；Web / 其它平台一律 no-op
export function widgetAvailable() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

async function call(method, options) {
  if (!widgetAvailable()) return false
  try {
    await WidgetBridge[method](options)
    return true
  } catch (error) {
    // 组件写入失败不能影响 App 主流程，只记录
    console.warn(`[widget] WidgetBridge.${method} 调用失败`, error)
    return false
  }
}

export function updateWidget(payload) {
  return call('update', { payload: JSON.stringify(payload) })
}

export function clearWidget(character) {
  return call('clear', character ? { character } : {})
}

export function setWidgetTheme(theme) {
  return call('setTheme', { theme })
}

export async function listWidgets() {
  if (!widgetAvailable()) return []
  try {
    const result = await WidgetBridge.listWidgets()
    return Array.isArray(result?.widgets) ? result.widgets : []
  } catch (error) {
    console.warn('[widget] listWidgets 调用失败', error)
    return []
  }
}

export async function setWidgetStyle(id, style) {
  if (!widgetAvailable()) throw new Error('桌面组件仅在 App 内可用')
  return WidgetBridge.setWidgetStyle({ id, style })
}

// color 传 '' 表示恢复「自动」（跟随主题）
export async function setWidgetTextColor(id, color) {
  if (!widgetAvailable()) throw new Error('桌面组件仅在 App 内可用')
  return WidgetBridge.setWidgetTextColor({ id, color: color || '' })
}

export async function refreshWidgets() {
  if (!widgetAvailable()) throw new Error('桌面组件仅在 App 内可用')
  return WidgetBridge.refreshWidgets()
}
