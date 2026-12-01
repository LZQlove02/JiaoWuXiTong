// WebView 前端错误的本地摘要：只写应用私有目录，不上传、不联网。
// 与原生崩溃日志共用「诊断信息」出口，但单独存放，避免互相覆盖。
import { formatStamp } from './diagnostics'
import { saveJsError } from '../native/supportBridge'

const MAX_SUMMARY = 1200
const MAX_REPORTS = 20
const THROTTLE_MS = 60 * 1000

let installed = false
let lastSignature = ''
let lastReportedAt = 0
let reportedCount = 0

/** 去掉控制字符与 URL 查询串/片段，避免把可能带 token 的地址写进日志。 */
export function sanitizeJsError(value, limit = MAX_SUMMARY) {
  if (typeof value !== 'string') return ''
  let text = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  // 这里就是要匹配控制字符并从日志中剔除
  // eslint-disable-next-line no-control-regex
  text = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  text = text.replace(/(https?:\/\/[^\s)?#]+)[?#][^\s)]*/g, '$1')
  text = text.trim()
  if (limit > 0 && text.length > limit) text = `${text.slice(0, limit).trimEnd()}…`
  return text
}

/** 用于去重的稳定签名：不包含时间，保证同一错误在节流窗口内可被识别。 */
export function jsErrorSignature({ kind = 'error', message = '', stack = '', source = '' } = {}) {
  return sanitizeJsError(`${kind}|${message}|${stack}|${source}`, 400)
}

/** 生成反馈邮件里可读的纯文本摘要；不包含 Cookie、学号、姓名等字段。 */
export function formatJsError(
  { kind = 'error', message = '', stack = '', source = '' } = {},
  now = new Date()
) {
  const parts = [
    '类型：前端错误',
    `时间：${formatStamp(now)}`,
    `来源：${sanitizeJsError(String(kind), 80) || 'error'}`,
    `消息：${sanitizeJsError(String(message || ''), 300) || '未知'}`
  ]
  const location = sanitizeJsError(String(source || ''), 200)
  if (location) parts.push(`位置：${location}`)
  const trace = sanitizeJsError(String(stack || ''), 800)
  if (trace) parts.push(`堆栈：\n${trace}`)
  return parts.join('\n')
}

/** 同一条错误 60 秒内只报一次；单次会话最多 20 条，避免错误风暴拖慢主线程。 */
export function reportJsError(payload) {
  try {
    const summary = formatJsError(payload)
    // 签名不能包含时间，否则同一错误永远无法命中节流
    const signature = jsErrorSignature(payload || {})
    const now = Date.now()
    if (signature === lastSignature && now - lastReportedAt < THROTTLE_MS) return false
    if (reportedCount >= MAX_REPORTS) return false
    lastSignature = signature
    lastReportedAt = now
    reportedCount += 1
    saveJsError(summary).catch(() => {})
    return true
  } catch (error) {
    // 错误上报本身不能再次抛错
    return false
  }
}

export function installJsErrorHandlers(app) {
  if (installed) return
  installed = true

  if (app?.config && !app.config.errorHandler) {
    app.config.errorHandler = (error, _instance, info) => {
      reportJsError({
        kind: 'vue',
        message: error?.message || String(error || ''),
        stack: error?.stack || '',
        source: info || ''
      })
    }
  }

  window.addEventListener('error', (event) => {
    if (!event?.error && !event?.message) return
    reportJsError({
      kind: 'window',
      message: event.message || event.error?.message || '',
      stack: event.error?.stack || '',
      source: event.filename
        ? `${event.filename}:${event.lineno || 0}:${event.colno || 0}`
        : ''
    })
  })

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason
    reportJsError({
      kind: 'unhandledrejection',
      message: reason?.message || String(reason || ''),
      stack: reason?.stack || ''
    })
  })
}
