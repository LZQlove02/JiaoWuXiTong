// 把 store 变化防抖后推给原生桌面组件。
// 写入频率由 DEBOUNCE_MS 控制，组件只读快照，不做后台刷新。
import { buildWidgetPayload } from './payload'
import { clearWidget, setWidgetTheme, updateWidget, widgetAvailable } from '../native/widgetBridge'

const DEBOUNCE_MS = 300

let timer = null
let lastPayload = ''
let pendingPayload = ''
let lastTheme = null
let pendingTheme = null
let payloadSeq = 0
let themeSeq = 0
let payloadWrite = null

// 仅靠序号不能取消已发出的原生写入。清理必须排在旧写入之后、下一账号之前。
function enqueuePayload(write) {
  const run = async () => {
    try {
      return await write()
    } catch {
      return false
    }
  }
  const task = payloadWrite ? payloadWrite.then(run) : run()
  payloadWrite = task
  return task.finally(() => {
    if (payloadWrite === task) payloadWrite = null
  })
}

function debounce(run) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    run()
  }, DEBOUNCE_MS)
}

/**
 * @param {Function|object} getContext 返回 store 快照的函数（推荐），或快照本身
 */
export function syncWidget(getContext) {
  if (!widgetAvailable()) return
  debounce(async () => {
    const context = typeof getContext === 'function' ? getContext() : getContext
    const payload = buildWidgetPayload(context || {})
    const json = JSON.stringify(payload)
    // 同样的数据不重复写盘；缓存只在写入成功后更新，失败时下次同内容还能重试
    if (json === pendingPayload || (!pendingPayload && json === lastPayload)) return
    pendingPayload = json
    const seq = ++payloadSeq
    const ok = await enqueuePayload(() => seq === payloadSeq && updateWidget(payload))
    if (seq !== payloadSeq) return
    pendingPayload = ''
    if (ok) lastPayload = json
  })
}

export async function syncWidgetTheme(theme) {
  if (!widgetAvailable() || !theme) return false
  if (theme === lastTheme || theme === pendingTheme) return true
  pendingTheme = theme
  const seq = ++themeSeq
  const ok = await setWidgetTheme(theme)
  if (seq !== themeSeq) return ok
  pendingTheme = null
  if (ok) lastTheme = theme
  return ok
}

// 退出登录：立刻清空组件内容，不等防抖；保留当前角色，避免徽章回退默认值
export async function clearWidgetNow(character) {
  if (timer) clearTimeout(timer)
  timer = null
  lastPayload = ''
  pendingPayload = ''
  payloadSeq += 1
  if (!widgetAvailable()) return true
  return enqueuePayload(() => clearWidget(character))
}

// 回到前台时强制写一次，恢复跨周后原生提示同步的状态。
export function resyncWidget(getContext) {
  if (!widgetAvailable()) return
  lastPayload = ''
  pendingPayload = ''
  payloadSeq += 1
  syncWidget(getContext)
}

// 回前台同样强制重发主题：上一次桥写失败时 lastTheme 不会更新，普通同步又不会再试
export function resyncWidgetTheme(theme) {
  if (!widgetAvailable() || !theme) return Promise.resolve(false)
  lastTheme = null
  pendingTheme = null
  themeSeq += 1
  return syncWidgetTheme(theme)
}

// 仅供测试或调试使用
export function resetWidgetSync() {
  payloadWrite = null
  if (timer) clearTimeout(timer)
  timer = null
  lastPayload = ''
  pendingPayload = ''
  lastTheme = null
  pendingTheme = null
  payloadSeq += 1
  themeSeq += 1
}
