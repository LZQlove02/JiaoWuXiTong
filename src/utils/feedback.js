export const FEEDBACK_EMAIL = '3507924962@qq.com'

export const SUBJECT_LIMIT = 120
export const BODY_LIMIT = 6000

export function buildFeedbackSubject(version = '') {
  const base = '教务助手使用反馈'
  const subject = version ? `${base}（v${version}）` : base
  return subject.slice(0, SUBJECT_LIMIT)
}

/** 用户填写的描述（最多 2000 字）和联系方式（最多 80 字）优先，诊断只占剩余空间。 */
export function buildFeedbackBody({ description = '', diagnostics = '', contact = '' } = {}) {
  const parts = [`【问题描述】\n${String(description).trim() || '（未填写）'}`]
  const trimmedContact = String(contact).trim()
  if (trimmedContact) parts.push(`【联系方式】\n${trimmedContact}`)
  if (diagnostics) parts.push(`【诊断信息】\n${diagnostics}`)
  const text = parts.join('\n\n')
  if (text.length <= BODY_LIMIT) return text
  const marker = '\n…（已截断）'
  // 避免截在表情的代理对中间，导致 Web 端 encodeURIComponent 抛错。
  const kept = text.slice(0, BODY_LIMIT - marker.length).replace(/[\uD800-\uDBFF]$/, '')
  return kept.trimEnd() + marker
}

export function buildFeedbackMailto(subject, body) {
  // mailto 正文按 RFC 2368 用 CRLF 换行，否则部分邮件客户端会把换行折叠成空格
  const normalized = String(body).replace(/\r?\n/g, '\r\n')
  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
    normalized
  )}`
}
