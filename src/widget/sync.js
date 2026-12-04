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
    if (json === lastPayload || json === pendingPayload) return
    pendingPayload = json
    const seq = ++payloadSeq
    const ok = await updateWidget(payload)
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
export function clearWidgetNow(character) {
  if (timer) clearTimeout(timer)
  timer = null
  lastPayload = ''
  pendingPayload = ''
  payloadSeq += 1
  if (!widgetAvailable()) return
  clearWidget(character)
}

// 回到前台时强制写一次。原生侧跨周会把 payload 改写成 stale=true（today/next 清空），
// 而 JS 这边 lastPayload 还是旧值，普通 syncWidget 会因「内容相同」跳过，
// 热启动就会一直停在「打开 App 同步课表」。清掉缓存强制重写即可恢复。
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
  if (timer) clearTimeout(timer)
  timer = null
  lastPayload = ''
  pendingPayload = ''
  lastTheme = null
  pendingTheme = null
  payloadSeq += 1
  themeSeq += 1
}
