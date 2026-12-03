// 登录后的回跳地址。纯函数，便于单测。

/**
 * 只接受站内绝对路径。查询参数重复出现时 Vue Router 给的是数组，
 * 直接交给 router.replace 会抛错并被当成「登录失败」；协议相对地址则可能离开应用。
 */
export function safeRedirect(value) {
  if (typeof value !== 'string') return '/'
  if (!value.startsWith('/')) return '/'
  if (value.startsWith('//') || value.startsWith('/\\')) return '/'
  return value
}
